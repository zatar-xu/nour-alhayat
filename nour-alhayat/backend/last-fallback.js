const { execFile } = require('child_process');
const { promisify } = require('util');
const path = require('path');

const execFileAsync = promisify(execFile);

function validUrl(value) {
  return typeof value === 'string' && /^https?:\/\//.test(value);
}

function pickFormat(formats, type) {
  const candidates = formats.filter((format) => validUrl(format.url));
  if (type === 'audio') {
    return candidates
      .filter((format) => format.mime_type?.startsWith('audio/') || format.mimeType?.startsWith('audio/'))
      .sort((a, b) => (b.bitrate || b.average_bitrate || 0) - (a.bitrate || a.average_bitrate || 0))[0];
  }
  return candidates
    .filter((format) => {
      const mime = format.mime_type || format.mimeType || '';
      return mime.startsWith('video/');
    })
    .sort((a, b) => {
      // Prefer muxed MP4 when available; proxyMuxedVideo adds audio to
      // video-only streams with ffmpeg.
      const muxedA = (a.has_audio || a.hasAudio) ? 1 : 0;
      const muxedB = (b.has_audio || b.hasAudio) ? 1 : 0;
      return muxedB - muxedA || (b.height || 0) - (a.height || 0);
    })[0];
}

async function youtubeJsResolve(url, type) {
  const { Innertube } = await import('youtubei.js');
  const videoId = new URL(url).searchParams.get('v') || url.split('/').pop();
  const client = await Innertube.create();
  const info = await client.getInfo(videoId);
  const formats = [
    ...(info.streaming_data?.formats || []),
    ...(info.streaming_data?.adaptive_formats || []),
  ];
  const format = pickFormat(formats, type);
  if (type === 'video' && !format?.url && info.streaming_data?.hls_manifest_url) return info.streaming_data.hls_manifest_url;
  if (!format?.url) throw new Error('YouTube.js لم يعثر على صيغة تشغيل صالحة');
  return format.url;
}

async function distubeResolve(url, type) {
  const { Ytdl } = require('@distube/ytdl-core');
  const ytdl = new Ytdl();
  const info = await ytdl.getInfo(url);
  const format = pickFormat(info.formats, type);
  if (!format?.url) throw new Error('@distube/ytdl-core لم يعثر على صيغة تشغيل صالحة');
  return format.url;
}

async function pytubefixResolve(url, type) {
  const { stdout } = await execFileAsync('python3', [
    path.join(__dirname, 'pytubefix_fallback.py'), url, type,
  ], { timeout: 15000, maxBuffer: 1024 * 1024 });
  const result = JSON.parse(stdout.trim());
  if (!validUrl(result.url)) throw new Error('pytubefix لم يعثر على صيغة تشغيل صالحة');
  return result.url;
}

async function resolveLastFallback(url, type) {
  const withTimeout = (promise, timeoutMs, name) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${name} timeout`)), timeoutMs)),
  ]);
  const attempts = [
    ['youtube.js', () => withTimeout(youtubeJsResolve(url, type), 10000, 'youtube.js')],
    ['@distube/ytdl-core', () => withTimeout(distubeResolve(url, type), 10000, '@distube/ytdl-core')],
    ['pytubefix', () => withTimeout(pytubefixResolve(url, type), 10000, 'pytubefix')],
  ];
  const results = attempts.map(([name, attempt]) => attempt()
    .then((mediaUrl) => ({ mediaUrl, provider: name }))
    .catch((error) => Promise.reject(`${name}: ${error instanceof Error ? error.message : String(error)}`)));
  try {
    return await Promise.any(results);
  } catch (error) {
    const reasons = error instanceof AggregateError ? error.errors.join(' | ') : String(error);
    throw new Error(`فشل آخر fallback: ${reasons}`);
  }
}

module.exports = { resolveLastFallback };
