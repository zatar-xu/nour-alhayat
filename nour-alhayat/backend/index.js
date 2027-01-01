require('dotenv').config();
const express = require('express');
// Railway source is rooted at /nour-alhayat/backend for the monorepo deploy.
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const { resolveLastFallback } = require('./last-fallback');
const { createSharedLyricsRequest } = require('./lyricsRuntime');
const { ProviderRegistry, createCachedLyricsProvider, createBraveProvider, createLrclibProvider, createLyricsOvhProvider, createKaralyrProvider, createSyntaxlyProvider, createDuckDuckGoProvider, createCopticSourceProvider } = require('./hymnsearch/providerRegistry');
const { expandQuery } = require('./hymnsearch/queryExpansion');
const { SearchIndex } = require('./hymnsearch/searchIndex');
const { JobQueue } = require('./hymnsearch/jobQueue');
const { AudioWorkerPool } = require('./audioWorkers/pool');
let ytdlClient = null;
let ytdlModulePromise = null;
function fastYtdlUrl(input) {
  ytdlModulePromise ||= import('@distube/ytdl-core');
  return ytdlModulePromise.then(async ({ Ytdl, chooseFormat, Quality }) => {
    ytdlClient ||= new Ytdl({ timeoutMs: 8000 });
    const info = await ytdlClient.getInfo(input.url);
    const filter = input.type === 'audio' ? { hasAudio: true, hasVideo: false } : { hasAudio: true, hasVideo: true };
    const format = chooseFormat(info.formats, { quality: input.type === 'audio' ? Quality.HighestAudio : Quality.Highest, filter });
    return format?.url || null;
  });
}

const app = express();
const port = Number(process.env.PORT || 3000);
const downloadDir = path.join(__dirname, 'downloads');
fs.mkdirSync(downloadDir, { recursive: true });
// Railway containers are ephemeral; when a Volume is attached, keep resolver
// and lyrics metadata there so a restart does not make the first request cold.
const cacheDir = process.env.MEDIA_CACHE_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'cache');
const metadataCacheDir = path.join(cacheDir, 'metadata');
const mediaCacheDir = path.join(cacheDir, 'media');
fs.mkdirSync(metadataCacheDir, { recursive: true });
fs.mkdirSync(mediaCacheDir, { recursive: true });
const hymnSearch = new ProviderRegistry({ metadataCacheDir });
hymnSearch.register(createCachedLyricsProvider(metadataCacheDir));
hymnSearch.register(createBraveProvider(process.env.BRAVE_SEARCH_API_KEY));
hymnSearch.register(createLrclibProvider());
hymnSearch.register(createLyricsOvhProvider());
hymnSearch.register(createKaralyrProvider());
hymnSearch.register(createSyntaxlyProvider());
hymnSearch.register(createDuckDuckGoProvider());
const DEFAULT_COPTIC_SOURCES = [
  'https://alhan.org/search',
  'https://tasbeha.org/hymn_library/',
  'https://www.copticchanter.com/',
  'https://copticheritage.org/',
  'https://copticalhan.com/',
  'https://www.stphilopateerchurch.org/hymns',
  'https://copticorthodox.church/en/coptic-church/coptic-music/',
  'https://copticforall.com/hymn-library/',
  'https://copticslide.com/ar/resources/hymn-library/chants',
  'https://st-takla.org/Multimedia/002-Hymns-index.html',
  'https://sites.google.com/view/copticreference/coptic-english-lyrics/liturgies',
  'https://www.stkyrillostn.org/resources',
  'https://www.saintbishoy.ca/',
  'https://www.saintjohnthebaptistcoptic.com/',
  'https://audio.stmary-ottawa.org/OLD/publications/',
  'https://ukmidcopts.org/kotob/',
  'https://lacopts.org/',
  'https://suscopts.org/',
];
const configuredCopticSources = String(process.env.HYMNSEARCH_COPTIC_SOURCES || DEFAULT_COPTIC_SOURCES.join(',')).split(',').map((value) => value.trim()).filter(Boolean);
const copticProviderIds = [];
for (const source of configuredCopticSources) {
  try { const parsed = new URL(source); const id = `coptic-${parsed.hostname}`; hymnSearch.register(createCopticSourceProvider({ id, baseUrl: source, allowedHost: parsed.hostname })); copticProviderIds.push(id); } catch { console.warn(`Ignoring invalid Coptic source URL: ${source}`); }
}
const hymnIndex = new SearchIndex(path.join(metadataCacheDir, 'hymn-search-index.json'));
const hymnJobs = new JobQueue({ concurrency: Number(process.env.HYMNSEARCH_JOB_CONCURRENCY || 1) });
const audioWorkers = new AudioWorkerPool({ rootDir: mediaCacheDir, concurrency: Number(process.env.AUDIO_WORKER_CONCURRENCY || 1) });
app.use(cors({ origin: process.env.HYMNS_ALLOWED_ORIGIN || '*' }));

async function cleanupDownloadTemps(maxAgeMs = 24 * 60 * 60 * 1000) {
  const cutoff = Date.now() - maxAgeMs;
  try {
    const entries = await fs.promises.readdir(downloadDir, { withFileTypes: true });
    await Promise.all(entries.filter((entry) => entry.isFile() && entry.name.startsWith('hymn-')).map(async (entry) => {
      const file = path.join(downloadDir, entry.name);
      try {
        const info = await fs.promises.stat(file);
        if (info.mtimeMs < cutoff) await fs.promises.rm(file, { force: true });
      } catch { /* another request may have removed it */ }
    }));
  } catch (error) { console.warn('download temp cleanup failed:', error.message); }
}
void cleanupDownloadTemps();

function validateRequest(req, res) {
  const url = typeof req.query.url === 'string' ? req.query.url : '';
  const type = req.query.type === 'audio' ? 'audio' : req.query.type === 'video' ? 'video' : null;
  if (!url || !/^https:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]+$/.test(url) && !/^https:\/\/youtu\.be\/[\w-]+$/.test(url)) {
    res.status(400).json({ error: 'رابط YouTube غير صالح' }); return null;
  }
  if (!type) { res.status(400).json({ error: 'type must be video or audio' }); return null; }
  return { url, type };
}
function videoIdFromUrl(url) { return new URL(url).searchParams.get('v') || url.split('/').pop(); }
function cachedMediaPath(input) { return path.join(mediaCacheDir, `${videoIdFromUrl(input.url)}.${input.type === 'audio' ? 'mp3' : 'mp4'}`); }

const execFileAsync = promisify(execFile);
const ytdlpRunner = path.join(__dirname, 'yt_dlp_runner.py');
const whisperRunner = path.join(__dirname, 'transcribe_whisper.py');
const whisperCache = new Map();
const MEDIA_URL_CACHE_TTL_MS = Number(process.env.MEDIA_URL_CACHE_TTL_MS || 4 * 60 * 1000);
const mediaUrlCache = new Map();
const mediaUrlInFlight = new Map();
const persistentKey = (value) => Buffer.from(value).toString('base64url').replace(/[^a-zA-Z0-9_-]/g, '_');
async function readPersistent(kind, key) {
  try { return JSON.parse(await fs.promises.readFile(path.join(metadataCacheDir, `${kind}-${persistentKey(key)}.json`), 'utf8')); } catch { return null; }
}
async function writePersistent(kind, key, value) {
  const target = path.join(metadataCacheDir, `${kind}-${persistentKey(key)}.json`);
  const temp = `${target}.${process.pid}.tmp`;
  await fs.promises.writeFile(temp, JSON.stringify(value), 'utf8');
  await fs.promises.rename(temp, target);
}
async function removePersistent(kind, key) {
  try { await fs.promises.rm(path.join(metadataCacheDir, `${kind}-${persistentKey(key)}.json`), { force: true }); } catch { /* cache cleanup is best effort */ }
}

function formatFor(type) {
  return type === 'audio'
    ? 'bestaudio[ext=m4a]/bestaudio/best'
    : 'best[ext=mp4]/bestvideo[ext=mp4]/bestvideo/best';
}

async function getMediaUrl(input) {
  const cacheKey = `${input.type}:${input.url}`;
  const cached = mediaUrlCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  const diskCached = await readPersistent('media', cacheKey);
  if (diskCached?.url && diskCached.expiresAt > Date.now()) {
    mediaUrlCache.set(cacheKey, diskCached);
    return diskCached.url;
  }
  const existing = mediaUrlInFlight.get(cacheKey);
  if (existing) return existing;
  const resolveRequest = resolveMediaUrl(input, cacheKey);
  mediaUrlInFlight.set(cacheKey, resolveRequest);
  try { return await resolveRequest; } finally { mediaUrlInFlight.delete(cacheKey); }
}

async function resolveMediaUrl(input, cacheKey) {
  const args = [ytdlpRunner, '--get-url', '--format', formatFor(input.type), input.url];
  const saveResolved = (url, ttl = MEDIA_URL_CACHE_TTL_MS) => {
    const value = { url, expiresAt: Date.now() + ttl };
    mediaUrlCache.set(cacheKey, value);
    void writePersistent('media', cacheKey, value);
    return url;
  };
  // Race independent resolvers. The first usable URL wins; this removes the
  // old serial yt-dlp -> InnerTube delay from the first-play critical path.
  const ytdlp = execFileAsync('python3', args, { maxBuffer: 1024 * 1024, timeout: 25000 })
    .then(({ stdout }) => stdout.split(/\r?\n/).map((line) => line.trim()).find((line) => /^https?:\/\//.test(line)))
    .catch((error) => { console.warn('yt-dlp resolver failed:', error.message); return null; });
  const innerTube = fetch(`http://127.0.0.1:4400/resolve?videoId=${encodeURIComponent(new URL(input.url).searchParams.get('v') || '')}&type=${input.type}`, { signal: AbortSignal.timeout(12000) })
    .then(async (response) => {
      if (!response.ok) return null;
      const fallback = await response.json();
      return input.type === 'video' ? fallback.videoUrl : fallback.audioUrl;
    })
    .catch((error) => { console.warn('InnerTubeX resolver failed:', error.message); return null; });
  const nativeYtdl = fastYtdlUrl(input)
    .catch((error) => { console.warn('native ytdl resolver failed:', error.message); return null; });
  const candidates = [nativeYtdl, ytdlp, innerTube];
  while (candidates.length) {
    const winner = await Promise.race(candidates.map((promise, index) => promise.then((url) => ({ index, url }))));
    candidates.splice(winner.index, 1);
    if (winner.url && /^https?:\/\//.test(winner.url)) return saveResolved(winner.url);
  }
  const last = await resolveLastFallback(input.url, input.type);
  console.warn(`Last media fallback selected: ${last.provider}`);
  return saveResolved(last.mediaUrl, Math.min(MEDIA_URL_CACHE_TTL_MS, 60 * 1000));
}

async function serveCachedMedia(input, req, res) {
  const target = cachedMediaPath(input);
  try {
    const info = await fs.promises.stat(target);
    if (info.size <= 1024) return false;
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Accept-Ranges', 'bytes');
    res.type(input.type === 'audio' ? 'audio/mpeg' : 'video/mp4');
    return await new Promise((resolve) => {
      res.sendFile(target, { acceptRanges: true }, (error) => resolve(!error));
    });
  } catch { return false; }
}

async function proxyStream(req, res) {
  const input = validateRequest(req, res); if (!input) return;
  try {
    if (await serveCachedMedia(input, req, res)) return;
    const mediaUrl = await getMediaUrl(input);
    const upstream = await fetch(mediaUrl, {
      headers: {
        ...(req.headers.range ? { Range: req.headers.range } : {}),
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
      },
    });
    if (!upstream.ok && upstream.status !== 206) {
      throw new Error(`فشل جلب الوسائط: HTTP ${upstream.status}`);
    }
    res.status(upstream.status);
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
    for (const header of ['content-type', 'content-length', 'content-range', 'etag', 'last-modified']) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    if (!upstream.body) throw new Error('مصدر الوسائط أعاد استجابة فارغة');
    const { Readable } = require('stream');
    Readable.fromWeb(upstream.body).on('error', (error) => {
      if (!res.headersSent) res.status(502);
      res.destroy(error);
    }).pipe(res);
  } catch (error) {
    console.error('Hymn stream error:', error);
    if (!res.headersSent) res.status(502).json({ error: error instanceof Error ? error.message : 'فشل جلب رابط البث' });
  }
}

async function proxyMuxedVideo(req, res) {
  const input = validateRequest(req, res); if (!input) return;
  try {
    const [videoUrl, audioUrl] = await Promise.all([
      getMediaUrl({ ...input, type: 'video' }),
      getMediaUrl({ ...input, type: 'audio' }),
    ]);
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error',
      '-i', videoUrl,
      '-i', audioUrl,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-f', 'mp4', 'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let started = false;
    let errorText = '';
    ffmpeg.stderr.on('data', (chunk) => { errorText += chunk.toString().slice(-2000); });
    ffmpeg.stdout.on('data', (chunk) => {
      if (!started) {
        started = true;
        res.status(200);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'none');
      }
      res.write(chunk);
    });
    ffmpeg.on('close', (code) => {
      if (!started && !res.headersSent) res.status(502).json({ error: errorText || 'تعذر دمج الصوت مع الفيديو' });
      else if (!res.writableEnded) res.end();
    });
    req.on('close', () => { if (!ffmpeg.killed) ffmpeg.kill('SIGTERM'); });
  } catch (error) {
    console.error('Muxed video error:', error);
    if (!res.headersSent) res.status(502).json({ error: error instanceof Error ? error.message : 'تعذر تجهيز الفيديو بالصوت' });
  }
}

app.get('/', (_req, res) => res.json({ ok: true, service: 'nour-alhayat-hymns', endpoints: ['/health', '/api/stream', '/api/video-stream', '/api/lyrics'] }));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'nour-alhayat-hymns' }));
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'nour-alhayat-hymns' }));
app.get('/ready', async (_req, res) => {
  const providers = await hymnSearch.health();
  res.json({ ok: true, service: 'nour-alhayat-hymns', cache: { metadata: metadataCacheDir, media: mediaCacheDir }, providers });
});
app.get('/api/v1/providers/health', async (_req, res) => res.json({ providers: await hymnSearch.health() }));
app.get('/api/v1/search', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!query || query.length > 240) return res.status(400).json({ error: 'q must be between 1 and 240 characters' });
  const queries = expandQuery(query);
  const all = [];
  const providerReports = [];
  for (const expanded of queries.slice(0, 4)) {
    const response = await hymnSearch.search(expanded, { limit: Number(req.query.limit || 10) });
    all.push(...response.results);
    providerReports.push(...response.providers);
  }
  const unique = [...new Map(all.map((item) => [item.id, item])).values()].sort((a, b) => b.confidence - a.confidence).slice(0, Math.min(50, Math.max(1, Number(req.query.limit || 10))));
  void hymnIndex.add(unique).catch((error) => console.warn('hymn index update failed:', error.message));
  res.json({ query, expandedQueries: queries, results: unique, providers: providerReports, generatedAt: new Date().toISOString(), version: '1' });
});
app.get('/api/v1/index/search', async (req, res) => res.json({ results: await hymnIndex.search(typeof req.query.q === 'string' ? req.query.q : '', Number(req.query.limit || 20)) }));
app.post('/api/v1/jobs/index', express.json({ limit: '16kb' }), (req, res) => {
  const query = typeof req.body?.q === 'string' ? req.body.q.trim() : '';
  if (!query) return res.status(400).json({ error: 'q is required' });
  const id = hymnJobs.enqueue('search-index', async () => { const result = await hymnSearch.search(query, { limit: 20 }); await hymnIndex.add(result.results); return { count: result.results.length }; });
  return res.status(202).json({ id, status: 'queued' });
});
app.get('/api/v1/jobs', (_req, res) => res.json({ jobs: hymnJobs.list() }));
app.get('/api/v1/jobs/:id', (req, res) => { const job = hymnJobs.get(req.params.id); return job ? res.json(job) : res.status(404).json({ error: 'job not found' }); });
app.post('/api/v1/audio-workers/jobs', express.json({ limit: '32kb' }), (req, res) => {
  const { provider, inputPath, outputPath, modelPath } = req.body || {};
  if (!provider || !inputPath || !outputPath) return res.status(400).json({ error: 'provider, inputPath and outputPath are required' });
  try {
    const id = audioWorkers.enqueue({ provider, inputPath, outputPath, modelPath });
    return res.status(202).json({ id, status: 'queued', provider });
  } catch (error) { return res.status(400).json({ error: error.message }); }
});
app.get('/api/v1/audio-workers/jobs', (_req, res) => res.json({ jobs: audioWorkers.list() }));
app.get('/api/v1/audio-workers/jobs/:id', (req, res) => { const job = audioWorkers.get(req.params.id); return job ? res.json(job) : res.status(404).json({ error: 'audio worker job not found' }); });
app.get('/api/v1/audio-workers/metrics', (_req, res) => res.json({
  process: { cpuUserMicros: process.cpuUsage().user, cpuSystemMicros: process.cpuUsage().system, rssBytes: process.memoryUsage().rss, heapUsedBytes: process.memoryUsage().heapUsed, uptimeSeconds: process.uptime() },
  jobs: audioWorkers.list().slice(0, 20),
  native: 'Use the native mixer performanceMetrics() for callback latency and buffer underruns.',
}));
app.get('/api/v1/audio-workers/models', async (_req, res) => {
  const file = process.env.AUDIO_MODEL_STATUS_FILE || path.join(cacheDir, 'models-status.json');
  try { return res.json(JSON.parse(await fs.promises.readFile(file, 'utf8'))); }
  catch { return res.status(202).json({ complete: false, providers: {}, status: 'warming' }); }
});
app.get('/api/v1/audio-workers/fallback-plan', (_req, res) => res.json({
  providers: [
    { id: 'mossformer2', location: 'device', sampleRate: 48000, quality: 'maximum' },
    { id: 'dpdfnet', location: 'device', sampleRate: 48000, quality: 'balanced' },
    { id: 'gtcrn', location: 'device', sampleRate: 16000, quality: 'fast' },
    { id: 'remote', location: 'railway-or-zerogpu', quality: 'last-resort' },
  ],
  policy: 'device-first',
}));
app.post('/api/v1/audio-workers/smoke', async (_req, res) => {
  if (process.env.AUDIO_WORKER_SMOKE_ENABLED !== 'true') return res.status(404).json({ error: 'worker smoke disabled' });
  const sampleRate = 48000;
  const frames = sampleRate;
  const inputPath = path.join(mediaCacheDir, `worker-smoke-${Date.now()}.wav`);
  const outputDir = path.join(mediaCacheDir, `worker-smoke-out-${Date.now()}`);
  await fs.promises.mkdir(outputDir, { recursive: true });
  const pcm = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i += 1) pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * 6000), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  await fs.promises.writeFile(inputPath, Buffer.concat([header, pcm]));
  const jobs = ['rnnoise', 'deepfilternet', 'demucs', 'dpdfnet'].map((provider) => audioWorkers.enqueue({ provider, inputPath, outputPath: path.join(outputDir, `${provider}.wav`) }));
  const onnxModel = path.join(__dirname, 'audioWorkers', 'models', 'gtcrn_stream.onnx');
  if (fs.existsSync(onnxModel)) jobs.push(audioWorkers.enqueue({ provider: 'onnx', inputPath, outputPath: path.join(outputDir, 'onnx.wav'), modelPath: onnxModel }));
  res.status(202).json({ inputPath, jobs, message: 'smoke jobs queued' });
});
app.get('/api/stream', proxyStream);
app.get('/api/video-stream', proxyMuxedVideo);

app.get('/api/stream-url', async (req, res) => {
  const input = validateRequest(req, res); if (!input) return;
  try {
    const mediaUrl = await getMediaUrl(input);
    res.setHeader('Cache-Control', `public, max-age=${Math.floor(MEDIA_URL_CACHE_TTL_MS / 1000)}`);
    res.json({ streamUrl: mediaUrl, videoUrl: mediaUrl, expiresAt: Date.now() + MEDIA_URL_CACHE_TTL_MS });
  } catch (error) {
    console.error('Hymn stream-url error:', error);
    res.status(502).json({ error: error instanceof Error ? error.message : 'فشل جلب رابط البث' });
  }
});

function parseVtt(text) {
  const lines = [];
  const clean = (value) => value.normalize('NFC').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/[\u064B-\u065F\u0670]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/\s+/g, ' ').trim();
  const toMs = (value) => { const parts = value.replace(',', '.').split(':').map(Number); return Math.round(((parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 : parts[0] * 60) + parts.at(-1)) * 1000); };
  for (const block of text.replace(/^WEBVTT[^\n]*\n/, '').split(/\n\s*\n/)) {
    const match = block.match(/(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s+-->\s+(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})/);
    if (!match) continue;
    const body = block.split(/\n/).slice(1).map(clean).filter(Boolean).join(' ');
    if (!body || lines.at(-1)?.text === body) continue;
    lines.push({ text: body, startMs: toMs(match[1]), endMs: toMs(match[2]) });
  }
  return lines;
}

function parseLrcText(text) {
  const result = [];
  for (const row of String(text || '').split(/\r?\n/)) {
    const match = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!match) continue;
    const startMs = Math.round((Number(match[1]) * 60 + Number(match[2])) * 1000);
    const clean = match[3].normalize('NFC').replace(/[\u064B-\u065F\u0670]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/\s+/g, ' ').trim();
    if (clean) result.push({ text: clean, startMs, endMs: startMs + 5000 });
  }
  return result.map((line, index) => ({ ...line, endMs: result[index + 1]?.startMs || line.endMs }));
}

function plainLyricLines(text) {
  const normalized = String(text || '').normalize('NFC').replace(/\r/g, '').trim();
  const chunks = normalized.split(/\n+/).flatMap((line) => {
    const clean = line.replace(/[\u064B-\u065F\u0670]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    // Keep long provider paragraphs readable instead of returning one giant row.
    const parts = clean.match(/.{1,100}(?:\s+|$)/g) || [clean];
    return parts.map((part) => part.trim()).filter(Boolean);
  });
  return chunks.map((textLine, index) => ({ text: textLine, startMs: index * 5000, endMs: (index + 1) * 5000 }));
}

function lyricCandidate(source, item = {}) {
  const syncedLyrics = item.syncedLyrics || item.synced_lyrics || item.lrc || '';
  const plainLyrics = item.plainLyrics || item.plain_lyrics || item.lyrics || '';
  const lines = parseLrcText(syncedLyrics);
  const plain = String(plainLyrics || lines.map((line) => line.text).join('\n')).trim();
  // Reject navigation/index pages that some configured Coptic sources return
  // with HTTP 200. They are not hymn text even when the query title appears on
  // the page.
  if (/تسجيل\s+الدخول|ابدأ\s+خدمتك|نتيجة\s+صفحة|ابحث\s+في\s+هذا\s+القسم|المكتبة\s+العربية|subscribe|follow\s+us/i.test(plain)) return null;
  if (lines.length < 2 && plain.length < 30) return null;
  return {
    source,
    provider: source,
    synced: lines.length > 0,
    wordSynced: Boolean(item.hasWordSync || item.wordSynced || /<\d{1,2}:\d{2}(?:\.\d+)?/.test(syncedLyrics)),
    instrumental: Boolean(item.instrumental),
    lines: lines.length ? lines : plainLyricLines(plain),
    plainLyrics: plain,
  };
}

function lyricQuality(candidate) {
  if (!candidate) return -1;
  const lineCount = candidate.lines?.length || 0;
  const chars = candidate.plainLyrics?.length || 0;
  return (candidate.wordSynced ? 500 : 0) + (candidate.synced ? 300 : 0) + Math.min(chars, 400) + Math.min(lineCount * 5, 100);
}

async function fetchLrclibLyrics(title, artist) {
  const headers = { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0 (hymn lyrics resolver)' };
  const exact = await fetchTimed(`https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist || '')}`, { headers }, 4500);
  if (exact.ok) {
    const candidate = lyricCandidate('lrclib', await exact.json());
    if (candidate) return candidate;
  }
  const search = await fetchTimed(`https://lrclib.net/api/search?q=${encodeURIComponent(`${title} ${artist || ''}`)}`, { headers }, 4500);
  if (!search.ok) return null;
  const items = await search.json();
  return (Array.isArray(items) ? items.slice(0, 8) : [])
    .map((item) => lyricCandidate('lrclib', item)).filter(Boolean)
    .sort((a, b) => lyricQuality(b) - lyricQuality(a))[0] || null;
}

async function fetchKaralyrLyrics(title, artist) {
  const headers = { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0', 'X-Karalyr-Client': 'nour-alhayat/1.0' };
  const exact = await fetchTimed(`https://karalyr.com/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist || '')}`, { headers }, 4500);
  if (exact.ok) return lyricCandidate('karalyr', await exact.json());
  const search = await fetchTimed(`https://karalyr.com/api/search?q=${encodeURIComponent(`${title} ${artist || ''}`)}`, { headers }, 4500);
  if (!search.ok) return null;
  const body = await search.json();
  const records = Array.isArray(body) ? body : (body.results || body.tracks || []);
  return records.map((item) => lyricCandidate('karalyr', item)).filter(Boolean).sort((a, b) => lyricQuality(b) - lyricQuality(a))[0] || null;
}

async function fetchLyricsOvh(title, artist) {
  if (!artist) return null;
  const response = await fetchTimed(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`, { headers: { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0' } }, 4500);
  if (!response.ok) return null;
  const body = await response.json();
  return lyricCandidate('lyrics.ovh', { lyrics: body.lyrics });
}

async function fetchLyricsSyntaxly(title, artist) {
  const query = `${artist || ''} ${title}`.trim();
  if (!query) return null;
  const response = await fetchTimed(`https://lyrics.syntaxly.xyz/search/${encodeURIComponent(query)}?type=plain`, { headers: { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0' } }, 4500);
  if (!response.ok) return null;
  const body = await response.json();
  return lyricCandidate('lyrics.syntaxly.xyz', body);
}

function htmlToReadableLines(html) {
  return String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>|<\/div>|<\/li>|<\/tr>|<\/h[1-6]>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .split(/\n+/).map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line.length >= 3 && line.length <= 260);
}

function extractArabicContent(html, sourceTitle = '') {
  const source = String(html || '');
  const targetedBlocks = [...source.matchAll(/<[^>]+class=["'][^"']*lyrics-text[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi)].map((match) => match[1]);
  const classBlocks = [...source.matchAll(/<[^>]+class=["'][^"']*?(?:hp-prose-ar|arabictext|lyrics|lyric)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/gi)].map((match) => match[1]);
  const arabicBlocks = [...targetedBlocks, ...classBlocks]
    .map((match) => htmlToReadableLines(match)).flat();
  const lines = arabicBlocks.filter((line) => /[\u0600-\u06ff]/u.test(line));
  const tokens = normalizeForMatch(sourceTitle).split(/\s+/).filter((token) => token.length > 2);
  const plain = lines.join('\n');
  if (tokens.length >= 2 && !tokens.every((token) => normalizeForMatch(plain).includes(token))) return null;
  return lines.length >= 2 && plain.length >= 80 ? lyricCandidate('arabic-web', { lyrics: plain }) : null;
}

async function fetchDirectArabicHymnSources(title, artist) {
  const query = `${artist || ''} ${title}`.trim();
  const headers = { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 NourAlHayat ArabicLyrics/1.0' };
  const endpoints = [
    `https://tasbeha.org/hymn_library/search?q=${encodeURIComponent(query)}`,
    `https://st-takla.org/Coptic-Search-St-Takla.org/site_search.php?q=${encodeURIComponent(query)}&op=and`,
    `https://arabchurch.com/tranemlyrics/`,
  ];
  const results = await Promise.allSettled(endpoints.map(async (searchUrl) => {
    const response = await fetchTimed(searchUrl, { headers }, 3500);
    if (!response.ok) return null;
    const html = await response.text();
    const allLinks = [...html.matchAll(/href=["']([^"']+)["']/gi)].map((match) => {
      try { return new URL(match[1], searchUrl).href; } catch { return null; }
    }).filter((url) => url && /tasbeha\.org\/hymn_library\/view\/|st-takla\.org\/.*(?:Lyrics|lyrics).*\.html|arabchurch\.com\/.*tranem/i.test(url));
    const titleTokens = normalizeForMatch(title).split(/\s+/).filter((token) => token.length > 2);
    const score = (url) => titleTokens.reduce((total, token) => total + (normalizeForMatch(decodeURIComponent(url)).includes(token) ? 1 : 0), 0);
    const links = allLinks.filter((url) => {
      try { return !(/arabchurch\.com/i.test(url) && new URL(url).pathname.replace(/\/$/, '').endsWith('/tranemlyrics')); } catch { return false; }
    }).filter((url) => score(url) > 0).sort((a, b) => score(b) - score(a)).slice(0, 4);
    for (const link of links) {
      const page = await fetchTimed(link, { headers }, 3500);
      if (!page.ok) continue;
      const candidate = extractArabicContent(await page.text(), title);
      if (candidate) { candidate.provider = `arabic-direct:${new URL(link).hostname}`; candidate.source = candidate.provider; return candidate; }
    }
    // Never treat a search/index page as the hymn itself. Only a linked detail
    // page with an Arabic lyric block is accepted.
    return null;
  }));
  return results.map((item) => item.status === 'fulfilled' ? item.value : null).filter(Boolean).sort((a, b) => lyricQuality(b) - lyricQuality(a))[0] || null;
}

async function fetchArabicWebLyrics(title, artist) {
  const query = `${artist || ''} ${title}`.trim();
  const sites = ['st-takla.org', 'tasbeha.org/hymn_library', 'arabchurch.com/tranemlyrics', 'copticchanter.com'];
  const headers = { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 NourAlHayat ArabicLyrics/1.0' };
  const candidates = await Promise.allSettled(sites.map(async (site) => {
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`site:${site} "${query}" كلمات ترنيمة`)}`;
    const search = await fetchTimed(searchUrl, { headers }, 2500);
    if (!search.ok) return null;
    const searchHtml = await search.text();
    const links = [...searchHtml.matchAll(/result__a[^>]+href="([^"]+)"/gi)].map((match) => {
      const raw = match[1].replace(/&amp;/g, '&');
      try { return new URL(raw, 'https://html.duckduckgo.com').searchParams.get('uddg') || raw; } catch { return raw; }
    }).filter((url) => /^https?:\/\//.test(url)).slice(0, 2);
    const titleTokens = normalizeForMatch(title).split(/\s+/).filter((token) => token.length > 2);
    for (const link of links) {
      const page = await fetchTimed(link, { headers }, 2500);
      if (!page.ok) continue;
      const pageHtml = await page.text();
      if (/duckduckgo\.com\/html|site_search\.php|\/search(?:[/?]|$)/i.test(link)) continue;
      const lines = htmlToReadableLines(pageHtml);
      const normalized = normalizeForMatch(lines.join(' '));
      if (titleTokens.length < 2 || !titleTokens.every((token) => normalized.includes(token))) continue;
      const titleIndex = lines.findIndex((line) => titleTokens.every((token) => normalizeForMatch(line).includes(token)));
      const window = lines.slice(Math.max(0, titleIndex), Math.max(0, titleIndex) + 180).filter((line) => /[\u0600-\u06ffⲀ-⳿]/u.test(line));
      const plain = window.join('\n');
      if (window.length >= 8 && plain.length >= 120) return lyricCandidate(`arabic-web:${site}`, { lyrics: plain });
    }
    return null;
  }));
  return candidates.map((item) => item.status === 'fulfilled' ? item.value : null).filter(Boolean).sort((a, b) => lyricQuality(b) - lyricQuality(a))[0] || null;
}

async function resolveCatalogLyrics(title, artist) {
  if (!title) return null;
  const providers = [
    ['lrclib', () => fetchLrclibLyrics(title, artist)],
    ['karalyr', () => fetchKaralyrLyrics(title, artist)],
    ['lyrics.ovh', () => fetchLyricsOvh(title, artist)],
    ['lyrics.syntaxly.xyz', () => fetchLyricsSyntaxly(title, artist)],
    ['arabic-direct', () => fetchDirectArabicHymnSources(title, artist)],
    ['arabic-web', () => fetchArabicWebLyrics(title, artist)],
  ];
  const settled = await Promise.allSettled(providers.map(([, run]) => run()));
  const candidates = settled.flatMap((result, index) => {
    if (result.status === 'fulfilled' && result.value) return [result.value];
    if (result.status === 'rejected') console.warn(`${providers[index][0]} lookup failed:`, result.reason?.message || result.reason);
    return [];
  });
  const bestCatalog = candidates.sort((a, b) => lyricQuality(b) - lyricQuality(a))[0];
  if (bestCatalog) return bestCatalog;
  if (copticProviderIds.length) {
    try {
      const response = await hymnSearch.search(`${artist || ''} ${title}`.trim(), { providers: copticProviderIds, limit: 5, timeoutMs: 6500 });
      const coptic = response.results.map((item) => lyricCandidate(item.source?.provider || 'coptic-source', item.lyrics || {})).filter(Boolean).sort((a, b) => lyricQuality(b) - lyricQuality(a))[0];
      if (coptic) return coptic;
    } catch (error) { console.warn('Coptic source lookup failed:', error.message); }
  }
  return null;
}

async function getYoutubeCaptionTrack(videoId) {
  const { Innertube } = await import('youtubei.js');
  const client = await Innertube.create();
  const info = await client.getInfo(videoId);
  const tracks = info.captions?.caption_tracks || [];
  const track = tracks.sort((a, b) => {
    const rank = (item) => item.language_code?.startsWith('ar') ? 0 : item.language_code?.startsWith('en') ? 1 : 2;
    return rank(a) - rank(b);
  })[0];
  return {
    url: track?.base_url ? `${track.base_url}&fmt=vtt` : null,
    description: info.basic_info?.short_description || info.basic_info?.description || '',
    title: info.basic_info?.title || '',
    artist: info.basic_info?.author || info.basic_info?.channel?.name || '',
  };
}

function extractDescriptionLyrics(description, expectedTitle = '') {
  const raw = String(description || '').replace(/\r/g, '').trim();
  if (raw.length < 40) return null;
  // A description is metadata by default. Accept it only when the uploader
  // explicitly marks a lyrics block; otherwise titles, distribution credits,
  // links, and promotional text must never be shown as hymn lyrics.
  const marker = raw.match(/(?:^|\n)\s*(?:كلمات(?:\s+الترنيمة)?|lyrics)\s*[:：-]?\s*/i);
  if (!marker) return null;
  const body = raw.slice(marker.index + marker[0].length)
    .split(/\n(?:توزيع|توزيع موسيقي|اداء|أداء|الحان|ألحان|غناء|تابعونا|follow us|subscribe)\s*[:：-]?/i)[0]
    .split(/\n_{3,}|\n#/i)[0]
    .replace(/https?:\/\/\S+/g, '')
    .trim();
  const lines = body.split(/\n+/).map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2 && !/^(توزيع|اداء|أداء|الحان|ألحان|غناء|كلمات|lyrics)\s*[:：-]/i.test(line));
  const plain = lines.join('\n');
  const arabicChars = (plain.match(/[\u0600-\u06ff]/gu) || []).length;
  if (lines.length < 3 || plain.length < 50 || arabicChars < 20) return null;
  if (expectedTitle) {
    const titleTokens = normalizeForMatch(expectedTitle).split(/\s+/).filter((token) => token.length > 2);
    // A marked lyrics block does not need to repeat the title, but if it does,
    // do not allow a block that consists only of the title/metadata.
    const lyricTokens = normalizeForMatch(plain).split(/\s+/).filter(Boolean);
    if (titleTokens.length && lyricTokens.length <= titleTokens.length) return null;
  }
  return { source: 'youtube-description-lyrics', synced: false, wordSynced: false, instrumental: false, lines: plainLyricLines(plain), plainLyrics: plain };
}
function normalizeForMatch(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[\u064B-\u065F\u0670]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const CAPTION_TIMEOUT_MS = Number(process.env.LYRICS_CAPTION_TIMEOUT_MS || 20_000);
const WHISPER_TIMEOUT_MS = Number(process.env.LYRICS_WHISPER_TIMEOUT_MS || 120_000);
const NEGATIVE_LYRICS_TTL_MS = 15_000;
const sharedLyricsRequest = createSharedLyricsRequest({ negativeTtlMs: NEGATIVE_LYRICS_TTL_MS }).request;
// Keep the canonical YouTube title/artist discovered by the caption resolver.
// Search results often pass a shortened title, while catalog providers need the
// exact video metadata to find the source lyrics.
const lyricVideoMetadata = new Map();

function isUsableCaptionLyrics(value) {
  const lines = Array.isArray(value?.lines) ? value.lines : [];
  const plain = String(value?.plainLyrics || lines.map((line) => line?.text || '').join('\n')).trim();
  // A caption track containing only the title/credits is metadata, not lyrics.
  // Require multiple lyric lines before accepting or persisting it.
  if (lines.length < 2 || plain.length < 40) return false;
  if (lines.length <= 3 && /(?:قناة|فريق|مديح|ترنيم|توزيع|عيد الميلاد المجيد|channel|team)/iu.test(plain)) return false;
  return true;
}

async function fetchTimed(url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...init, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}

async function resolveCaptionLyrics(videoId, title = '') {
  // Version the lyric cache after tightening source validation; this prevents
  // an earlier catalog-page false positive from surviving a deployment.
  const cachedLyrics = await readPersistent('captions-v3', videoId);
  if (cachedLyrics?.lines?.length && isUsableCaptionLyrics(cachedLyrics)) return cachedLyrics;
  if (cachedLyrics?.lines?.length) await removePersistent('captions-v3', videoId);
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const youtubeSource = await Promise.race([
      getYoutubeCaptionTrack(videoId),
      new Promise((_, reject) => setTimeout(() => reject(new Error('caption track timeout')), CAPTION_TIMEOUT_MS)),
    ]);
    if (youtubeSource?.title || youtubeSource?.artist) {
      lyricVideoMetadata.set(videoId, { title: youtubeSource.title || title, artist: youtubeSource.artist || '' });
    }
    if (youtubeSource?.url) {
      const captionResponse = await fetchTimed(youtubeSource.url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/vtt,*/*' } }, CAPTION_TIMEOUT_MS);
      if (captionResponse.ok) {
        const lines = parseVtt(await captionResponse.text());
        const candidate = { source: 'youtube', synced: true, wordSynced: false, instrumental: false, lines, plainLyrics: lines.map((line) => line.text).join(' ') };
        if (isUsableCaptionLyrics(candidate)) return candidate;
      }
    }
    const descriptionLyrics = extractDescriptionLyrics(youtubeSource?.description, title);
    if (descriptionLyrics) return descriptionLyrics;
  } catch (captionError) { console.warn('youtubei captions failed:', captionError.message); }
  try {
    const { stdout } = await execFileAsync('python3', [ytdlpRunner, '--get-subs-json', url], { maxBuffer: 1024 * 1024, timeout: CAPTION_TIMEOUT_MS });
    const track = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).find((item) => item?.url);
    if (track?.url) {
      const captionResponse = await fetchTimed(track.url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/vtt,*/*' } }, CAPTION_TIMEOUT_MS);
      if (captionResponse.ok) {
        const lines = parseVtt(await captionResponse.text());
        const candidate = { source: 'youtube', synced: true, wordSynced: false, instrumental: false, lines, plainLyrics: lines.map((line) => line.text).join(' ') };
        if (isUsableCaptionLyrics(candidate)) return candidate;
      }
    }
  } catch (subtitleError) { console.warn('yt-dlp captions failed:', subtitleError.message); }
  try {
    const { stdout } = await execFileAsync('python3', [ytdlpRunner, '--get-description', `https://www.youtube.com/watch?v=${videoId}`], { maxBuffer: 512 * 1024, timeout: 10_000 });
    let descriptionPayload;
    try { descriptionPayload = JSON.parse(stdout.trim()); } catch { descriptionPayload = { description: stdout }; }
    const descriptionLyrics = extractDescriptionLyrics(descriptionPayload.description, title || descriptionPayload.title);
    if (descriptionLyrics) return descriptionLyrics;
  } catch (descriptionError) { console.warn('yt-dlp description lookup failed:', descriptionError.message); }
  return null;
}

app.get('/api/lyrics', async (req, res) => {
  const videoId = typeof req.query.videoId === 'string' ? req.query.videoId : '';
  if (!/^[\w-]{11}$/.test(videoId)) return res.status(400).json({ error: 'videoId غير صالح' });
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
  const artist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
  try {
    const result = await sharedLyricsRequest('captions', videoId, async () => {
      const captions = await resolveCaptionLyrics(videoId, title);
      const metadata = lyricVideoMetadata.get(videoId);
      const catalogTitle = metadata?.title || title;
      const catalogArtist = metadata?.artist || artist;
      return captions || await resolveCatalogLyrics(catalogTitle, catalogArtist);
    });
    if (!result) return res.status(404).json({ error: 'لا توجد ترجمة أو كلمات في الفيديو' });
    void writePersistent('captions-v3', videoId, result);
    return res.json(result);
  } catch (error) {
    console.error('Lyrics captions error:', error);
    return res.status(504).json({ error: 'انتهت مهلة استخراج كلمات الفيديو' });
  }
});

async function resolveWhisperLyrics(videoId) {
  const cached = whisperCache.get(videoId) || await readPersistent('whisper', videoId);
  if (cached?.lines?.length) return cached;
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nour-whisper-'));
  const audioPath = path.join(directory, 'audio.mp3');
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    try {
      const proxyUrl = `http://127.0.0.1:${port}/api/stream?url=${encodeURIComponent(videoUrl)}&type=audio`;
      await execFileAsync('ffmpeg', ['-y', '-i', proxyUrl, '-vn', '-codec:a', 'libmp3lame', '-q:a', '5', audioPath], { maxBuffer: 1024 * 1024, timeout: WHISPER_TIMEOUT_MS });
    } catch (streamError) {
      console.warn('Whisper stream conversion failed; trying yt-dlp download:', streamError.message);
      await execFileAsync('python3', [ytdlpRunner, '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '5', '--output', path.join(directory, 'audio.%(ext)s'), videoUrl], { maxBuffer: 1024 * 1024, timeout: WHISPER_TIMEOUT_MS });
    }
    const files = await fs.promises.readdir(directory);
    const audioFile = files.find((file) => /\.(mp3|m4a|wav|webm)$/.test(file));
    if (!audioFile) return null;
    const { stdout } = await execFileAsync('python3', [whisperRunner, path.join(directory, audioFile)], { maxBuffer: 4 * 1024 * 1024, timeout: WHISPER_TIMEOUT_MS });
    const result = JSON.parse(stdout.trim());
    if (!result.lines?.length) return null;
    whisperCache.set(videoId, result);
    void writePersistent('whisper', videoId, result);
    return result;
  } finally { await fs.promises.rm(directory, { recursive: true, force: true }).catch(() => undefined); }
}

function alignSourceLyricsToWhisper(source, transcript) {
  if (!source?.lines?.length || !transcript?.lines?.length) return null;
  const normalizeWord = (value) => normalizeForMatch(value).replace(/[^\p{L}\p{N}]+/gu, '');
  const whisperLines = transcript.lines.filter((line) => Array.isArray(line.words) && line.words.length);
  if (!whisperLines.length) return null;
  const aligned = source.lines.map((sourceLine, lineIndex) => {
    const sourceWords = String(sourceLine.text || '').split(/\s+/).map((text) => ({ text, key: normalizeWord(text) })).filter((word) => word.key);
    if (!sourceWords.length) return null;
    const sourceKey = sourceWords.map((word) => word.key).join(' ');
    let best = whisperLines[lineIndex] || whisperLines[0];
    let bestScore = -1;
    for (const candidate of whisperLines) {
      const candidateKey = candidate.words.map((word) => normalizeWord(word.text)).join(' ');
      const overlap = sourceWords.reduce((count, word) => count + (candidateKey.includes(word.key) ? 1 : 0), 0);
      const score = overlap / Math.max(sourceWords.length, candidate.words.length, 1) + (candidateKey.includes(sourceKey.slice(0, 8)) ? 0.2 : 0);
      if (score > bestScore) { bestScore = score; best = candidate; }
    }
    const startMs = Number(best.startMs) || 0;
    const endMs = Number(best.endMs) > startMs ? Number(best.endMs) : startMs + 1000;
    const audioWords = best.words;
    const words = sourceWords.map((word, index) => {
      const exact = audioWords.find((audioWord) => normalizeWord(audioWord.text) === word.key);
      if (exact) return { text: word.text, startMs: exact.startMs, endMs: exact.endMs };
      const start = Math.round(startMs + ((endMs - startMs) * index / sourceWords.length));
      const end = Math.round(startMs + ((endMs - startMs) * (index + 1) / sourceWords.length));
      return { text: word.text, startMs: start, endMs: Math.max(start + 40, end) };
    });
    return { text: sourceLine.text, startMs, endMs, words };
  }).filter(Boolean);
  if (!aligned.length) return null;
  return { ...source, synced: true, wordSynced: true, alignmentMethod: 'source-text-whisper-anchored', lines: aligned, plainLyrics: source.lines.map((line) => line.text).join('\n') };
}

app.get('/api/lyrics/transcribe', async (req, res) => {
  const videoId = typeof req.query.videoId === 'string' ? req.query.videoId : '';
  if (!/^[\w-]{11}$/.test(videoId)) return res.status(400).json({ error: 'videoId غير صالح' });
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
  const artist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
  const sourceLyrics = typeof req.query.sourceLyrics === 'string' ? req.query.sourceLyrics.trim() : '';
  try {
    // This endpoint is an alignment worker, not a lyric generator. Always
    // resolve authoritative source text first and never return raw Whisper
    // text to the client.
    const source = sourceLyrics
      ? { source: 'source', synced: false, wordSynced: false, instrumental: false, lines: plainLyricLines(sourceLyrics), plainLyrics: sourceLyrics }
      : await resolveCaptionLyrics(videoId, title) || await resolveCatalogLyrics(title, artist);
    if (!source?.lines?.length) return res.status(404).json({ error: 'لا توجد كلمات مصدرية لمزامنتها' });
    const result = await sharedLyricsRequest(`whisper:${videoId}:${normalizeForMatch(title)}:${normalizeForMatch(artist)}`, videoId, () => resolveWhisperLyrics(videoId));
    if (!result) return res.status(404).json({ error: 'لم يعثر Whisper على كلمات واضحة' });
    try {
      const aligned = alignSourceLyricsToWhisper(source, result);
      if (aligned) return res.json(aligned);
    } catch (alignmentError) {
      console.warn('Source lyric alignment failed:', alignmentError.message);
    }
    return res.status(422).json({ error: 'تعذر مزامنة الكلمات المصدرية كلمة بكلمة' });
  } catch (error) {
    console.error('Local Whisper error:', error);
    const timedOut = error?.code === 'ETIMEDOUT' || /timeout/i.test(error?.message || '');
    return res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'انتهت مهلة تحويل الصوت إلى كلمات' : 'تعذر تشغيل Whisper المحلي', detail: String(error?.message || error) });
  }
});

app.post('/api/lyrics/ai', express.json({ limit: '32kb' }), async (req, res) => {
  const key = process.env.OPENAI_API_KEY || '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!key || !title) return res.status(404).json({ error: 'AI lyrics provider is not configured' });
  try {
    const response = await fetchTimed('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: process.env.OPENAI_LYRICS_MODEL || 'gpt-4o-mini', temperature: 0, messages: [{ role: 'system', content: 'Return only lyrics text. Never invent missing lyrics; if you cannot identify the song, return NOT_FOUND.' }, { role: 'user', content: `Find the exact Arabic Christian hymn lyrics for title: ${title}. Artist: ${req.body.artist || 'unknown'}. Candidate text: ${req.body.hints || ''}` }] }) }, Number(process.env.LYRICS_AI_TIMEOUT_MS || 15_000));
    if (!response.ok) return res.status(502).json({ error: `AI provider HTTP ${response.status}` });
    const body = await response.json();
    const text = body.choices?.[0]?.message?.content?.trim();
    if (!text || text === 'NOT_FOUND') return res.status(404).json({ error: 'AI لم يعثر على كلمات مؤكدة' });
    res.json({ source: 'ai', synced: false, wordSynced: false, instrumental: false, lines: [], plainLyrics: text });
  } catch (error) {
    const timedOut = error?.name === 'AbortError' || error?.code === 'ETIMEDOUT' || /timeout/i.test(error?.message || '');
    res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'انتهت مهلة مصدر AI' : 'تعذر الاتصال بمصدر AI' });
  }
});

app.get('/api/download', async (req, res) => {
  const input = validateRequest(req, res); if (!input) return;
  const cachedPath = cachedMediaPath(input);
  const requestedName = `hymn-${videoIdFromUrl(input.url)}.${input.type === 'audio' ? 'mp3' : 'mp4'}`;
  try {
    const cachedInfo = await fs.promises.stat(cachedPath);
    if (cachedInfo.size > 1024) return res.download(cachedPath, requestedName);
  } catch { /* cold cache */ }
  const extension = input.type === 'audio' ? 'mp3' : 'mp4';
  let filePath = path.join(downloadDir, `hymn-${videoIdFromUrl(input.url)}-${process.pid}-${Date.now()}.${extension}`);
  try {
    // Keep a unique temporary file, then atomically publish it to the
    // persistent cache. Readers never observe a partially written media file.
    const args = [ytdlpRunner];
    if (input.type === 'audio') {
      args.push('--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0');
    } else {
      args.push('--format', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best', '--merge-output-format', 'mp4');
    }
    args.push('--output', filePath, input.url);
    try {
      await execFileAsync('python3', args, { maxBuffer: 1024 * 1024, timeout: 300000 });
    } catch (primaryDownloadError) {
      console.warn('yt-dlp conversion failed; using last media fallback:', primaryDownloadError.message);
      const mediaUrl = await getMediaUrl(input);
      const ffmpegArgs = ['-y', '-i', mediaUrl];
      if (input.type === 'audio') ffmpegArgs.push('-vn', '-codec:a', 'libmp3lame', '-q:a', '0');
      else ffmpegArgs.push('-c', 'copy', '-movflags', '+faststart');
      ffmpegArgs.push(filePath);
      await execFileAsync('ffmpeg', ffmpegArgs, { maxBuffer: 1024 * 1024, timeout: 300000 });
    }
    await fs.promises.rename(filePath, cachedPath);
    res.download(cachedPath, requestedName);
  } catch (error) {
    if (filePath) fs.rm(filePath, { force: true }, () => {});
    res.status(502).json({ error: error instanceof Error ? error.message : 'فشل التنزيل' });
  }
});

app.listen(port, () => console.log(`Hymns backend listening on ${port}`));
