require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const { resolveLastFallback } = require('./last-fallback');

const app = express();
const port = Number(process.env.PORT || 3000);
const downloadDir = path.join(__dirname, 'downloads');
fs.mkdirSync(downloadDir, { recursive: true });
app.use(cors({ origin: process.env.HYMNS_ALLOWED_ORIGIN || '*' }));

function validateRequest(req, res) {
  const url = typeof req.query.url === 'string' ? req.query.url : '';
  const type = req.query.type === 'audio' ? 'audio' : req.query.type === 'video' ? 'video' : null;
  if (!url || !/^https:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]+$/.test(url) && !/^https:\/\/youtu\.be\/[\w-]+$/.test(url)) {
    res.status(400).json({ error: 'رابط YouTube غير صالح' }); return null;
  }
  if (!type) { res.status(400).json({ error: 'type must be video or audio' }); return null; }
  return { url, type };
}

const execFileAsync = promisify(execFile);
const ytdlpRunner = path.join(__dirname, 'yt_dlp_runner.py');
const MEDIA_URL_CACHE_TTL_MS = Number(process.env.MEDIA_URL_CACHE_TTL_MS || 4 * 60 * 1000);
const mediaUrlCache = new Map();
const mediaUrlInFlight = new Map();

function formatFor(type) {
  return type === 'audio'
    ? 'bestaudio[ext=m4a]/bestaudio/best'
    : 'bestvideo[ext=mp4]/bestvideo/best';
}

async function getMediaUrl(input) {
  const cacheKey = `${input.type}:${input.url}`;
  const cached = mediaUrlCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  const existing = mediaUrlInFlight.get(cacheKey);
  if (existing) return existing;
  const resolveRequest = resolveMediaUrl(input, cacheKey);
  mediaUrlInFlight.set(cacheKey, resolveRequest);
  try { return await resolveRequest; } finally { mediaUrlInFlight.delete(cacheKey); }
}

async function resolveMediaUrl(input, cacheKey) {
  const args = [ytdlpRunner, '--get-url', '--format', formatFor(input.type), input.url];
  try {
    const { stdout } = await execFileAsync('python3', args, { maxBuffer: 1024 * 1024, timeout: 25000 });
    const urls = stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^https?:\/\//.test(line));
    if (urls[0]) { mediaUrlCache.set(cacheKey, { url: urls[0], expiresAt: Date.now() + MEDIA_URL_CACHE_TTL_MS }); return urls[0]; }
  } catch (primaryError) {
    console.warn('Primary yt-dlp resolver failed; trying InnerTubeX:', primaryError.message);
  }
  try {
    const response = await fetch(`http://127.0.0.1:4400/resolve?videoId=${encodeURIComponent(new URL(input.url).searchParams.get('v') || '')}&type=${input.type}`, { signal: AbortSignal.timeout(12000) });
    if (response.ok) {
      const fallback = await response.json();
      const fallbackUrl = input.type === 'video' ? fallback.videoUrl : fallback.audioUrl;
      if (fallbackUrl && /^https?:\/\//.test(fallbackUrl)) { mediaUrlCache.set(cacheKey, { url: fallbackUrl, expiresAt: Date.now() + MEDIA_URL_CACHE_TTL_MS }); return fallbackUrl; }
    }
  } catch (fallbackError) {
    console.warn('InnerTubeX fallback failed:', fallbackError.message);
  }
  const last = await resolveLastFallback(input.url, input.type);
  console.warn(`Last media fallback selected: ${last.provider}`);
  mediaUrlCache.set(cacheKey, { url: last.mediaUrl, expiresAt: Date.now() + Math.min(MEDIA_URL_CACHE_TTL_MS, 60 * 1000) });
  return last.mediaUrl;
}

async function proxyStream(req, res) {
  const input = validateRequest(req, res); if (!input) return;
  try {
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

app.get('/health', (_req, res) => res.json({ ok: true, service: 'nour-alhayat-hymns' }));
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

app.get('/api/download', async (req, res) => {
  const input = validateRequest(req, res); if (!input) return;
  let filePath;
  try {
    const extension = input.type === 'audio' ? 'mp3' : 'mp4';
    const filename = `hymn-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
    filePath = path.join(downloadDir, filename);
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
    res.download(filePath, filename, () => fs.rm(filePath, { force: true }, () => {}));
  } catch (error) {
    if (filePath) fs.rm(filePath, { force: true }, () => {});
    res.status(502).json({ error: error instanceof Error ? error.message : 'فشل التنزيل' });
  }
});

app.listen(port, () => console.log(`Hymns backend listening on ${port}`));
