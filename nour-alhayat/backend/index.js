require('dotenv').config();
const express = require('express');
const cors = require('cors');
const ytstream = require('yt-stream');
const fs = require('fs');
const path = require('path');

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

app.get('/api/stream-url', async (req, res) => {
  const input = validateRequest(req, res); if (!input) return;
  try {
    const stream = await ytstream.stream(input.url, { quality: 'high', type: input.type, download: false });
    res.json({ streamUrl: stream.url, videoUrl: stream.video_url });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'فشل جلب رابط البث' }); }
});

app.get('/api/download', async (req, res) => {
  const input = validateRequest(req, res); if (!input) return;
  let filePath;
  try {
    const stream = await ytstream.stream(input.url, { quality: 'high', type: input.type, highWaterMark: 32 * 1024 * 1024, download: true });
    const extension = input.type === 'audio' ? 'mp3' : 'mp4';
    const filename = `hymn-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
    filePath = path.join(downloadDir, filename);
    const writeStream = fs.createWriteStream(filePath);
    stream.stream.pipe(writeStream);
    writeStream.on('finish', () => res.download(filePath, filename, () => fs.rm(filePath, { force: true }, () => {})));
    writeStream.on('error', () => { if (!res.headersSent) res.status(500).json({ error: 'فشل حفظ الملف على الخادم' }); });
  } catch (error) { if (filePath) fs.rm(filePath, { force: true }, () => {}); res.status(502).json({ error: error instanceof Error ? error.message : 'فشل التنزيل' }); }
});

app.listen(port, () => console.log(`Hymns backend listening on ${port}`));
