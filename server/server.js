/**
 * Vidio-dwn server — IDM-style video download backend.
 *
 *  POST /api/info      { url }            -> title, thumbnail, formats
 *  GET  /api/download?url&formatId&audio  -> stream the chosen format
 *  GET  /api/direct?url=...              -> proxy a direct media file
 *  GET  /api/health                       -> server + yt-dlp status
 *
 * Requires yt-dlp on PATH for platform links (YouTube, Facebook, ...).
 * Direct .mp4/.webm links work even without yt-dlp.
 * Only download content you have the right to download.
 */
'use strict';

const { spawn, execFile } = require('child_process');
const dns = require('dns').promises;
const express = require('express');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_INFO_BYTES = 8 * 1024 * 1024; // yt-dlp -J output cap
const DOWNLOAD_TIMEOUT_MS = 1000 * 60 * 30;

const app = express();
app.use(express.json({ limit: '64kb' }));
app.use((req, res, next) => { // CORS for the web app / extension
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ---- tiny rate limit: 60 requests / minute / IP -------------------------
const hits = new Map();
app.use((req, res, next) => {
  const now = Date.now();
  const arr = (hits.get(req.ip) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(req.ip, arr);
  if (arr.length > 60) return res.status(429).json({ error: 'Too many requests, try again in a minute.' });
  next();
});

// ---- URL safety: only public http(s), no localhost / private ranges -----
function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip.startsWith('127.') || ip.startsWith('10.') ||
      ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  const m = ip.match(/^172\.(\d+)\./);
  if (m && +m[1] >= 16 && +m[1] <= 31) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')) return true;
  return false;
}

async function assertPublicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw Object.assign(new Error('Not a valid URL.'), { status: 400 }); }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw Object.assign(new Error('Only http(s) links are supported.'), { status: 400 });
  }
  if (isPrivateIp(u.hostname)) {
    throw Object.assign(new Error('That host is not allowed.'), { status: 400 });
  }
  try {
    const { address } = await dns.lookup(u.hostname);
    if (isPrivateIp(address)) throw new Error('private');
  } catch (e) {
    if (e.message === 'private') throw Object.assign(new Error('That host is not allowed.'), { status: 400 });
    // DNS failure: let yt-dlp / fetch report the real error below.
  }
  return u;
}

const DIRECT_RE = /\.(mp4|webm|mov|mkv|m4v|m4a|mp3|ogv|ogg|wav|flac)([?#]|$)/i;
const isDirectMedia = (u) => DIRECT_RE.test(u.pathname);

function safeFilename(name, ext) {
  const base = String(name || 'video').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'video';
  return `${base}.${(ext || 'mp4').replace(/[^a-z0-9]/gi, '') || 'mp4'}`;
}

// ---- yt-dlp --------------------------------------------------------------
let ytdlpPath = null; // resolved lazily, cached
function findYtdlp() {
  return new Promise((resolve) => {
    if (ytdlpPath !== null) return resolve(ytdlpPath);
    execFile(process.platform === 'win32' ? 'where' : 'which', ['yt-dlp'], (err, out) => {
      ytdlpPath = err ? false : String(out).trim().split('\n')[0];
      resolve(ytdlpPath);
    });
  });
}

function runYtdlpJson(url) {
  return new Promise((resolve, reject) => {
    let out = '';
    const child = spawn('yt-dlp', ['-J', '--no-playlist', '--no-warnings', '--no-check-certificates', url], { timeout: 60_000 });
    child.stdout.on('data', (d) => { out += d; if (out.length > MAX_INFO_BYTES) child.kill(); });
    child.stderr.on('data', () => {});
    child.on('error', (e) => reject(Object.assign(new Error('yt-dlp is not installed on the server. Install it, or use a direct video link.'), { status: 503, cause: e })));
    child.on('close', (code) => {
      if (code !== 0 || !out.trim()) return reject(Object.assign(new Error('Could not read that video. It may be private, age-restricted, or the site is not supported.'), { status: 422 }));
      try { resolve(JSON.parse(out)); } catch { reject(Object.assign(new Error('Could not parse video info.'), { status: 422 })); }
    });
  });
}

function pickFormats(info) {
  const seen = new Set();
  const formats = [];
  for (const f of info.formats || []) {
    if (!f.url && !f.fragments) continue;
    const height = f.height || 0;
    const key = `${height}p-${f.ext}-${f.vcodec || ''}-${f.acodec || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    formats.push({
      formatId: String(f.format_id),
      ext: f.ext || 'mp4',
      height,
      width: f.width || 0,
      fps: f.fps || 0,
      filesize: f.filesize || f.filesize_approx || 0,
      vcodec: f.vcodec || 'none',
      acodec: f.acodec || 'none',
      label: height ? `${height}p${f.fps > 30 ? f.fps : ''}` : (f.acodec && f.acodec !== 'none' ? 'Audio' : f.ext),
      hasVideo: !!(f.vcodec && f.vcodec !== 'none'),
      hasAudio: !!(f.acodec && f.acodec !== 'none'),
    });
  }
  // Best combined (video+audio) first, then by height desc, audio last.
  formats.sort((a, b) =>
    ((b.hasVideo && b.hasAudio) - (a.hasVideo && a.hasAudio)) ||
    (b.height - a.height) || (b.filesize - a.filesize));
  return formats.slice(0, 24);
}

// ---- API -----------------------------------------------------------------
app.get('/api/health', async (req, res) => {
  res.json({ ok: true, ytdlp: !!(await findYtdlp()), version: '1.0.0', time: new Date().toISOString() });
});

app.post('/api/info', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim();
    if (!url) return res.status(400).json({ error: 'Paste a video link first.' });
    const u = await assertPublicUrl(url);

    if (isDirectMedia(u)) {
      return res.json({
        title: decodeURIComponent(path.basename(u.pathname)) || 'Video',
        url, direct: true, duration: 0, uploader: new URL(url).hostname,
        thumbnail: '', formats: [{ formatId: 'direct', ext: path.extname(u.pathname).slice(1) || 'mp4', height: 0, width: 0, fps: 0, filesize: 0, label: 'Original file', hasVideo: true, hasAudio: true }],
      });
    }

    if (!(await findYtdlp())) {
      return res.status(503).json({ error: 'yt-dlp is not installed on this server, so platform links (YouTube, Facebook…) cannot be read yet. Install yt-dlp and restart the server — direct .mp4 links still work.' });
    }
    const info = await runYtdlpJson(url);
    res.json({
      title: info.title || 'Video', url,
      duration: info.duration || 0, uploader: info.uploader || info.channel || '',
      thumbnail: info.thumbnail || '', webpage: info.webpage_url || url,
      direct: false, formats: pickFormats(info),
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Something went wrong.' });
  }
});

app.get('/api/download', async (req, res) => {
  try {
    const url = String(req.query.url || '').trim();
    if (!url) return res.status(400).json({ error: 'Missing url.' });
    const u = await assertPublicUrl(url);
    const audioOnly = req.query.audio === '1';
    const formatId = String(req.query.formatId || '').replace(/[^a-zA-Z0-9+_-]/g, '') || 'best';

    if (isDirectMedia(u) || formatId === 'direct') {
      return res.redirect(302, `/api/direct?url=${encodeURIComponent(url)}`);
    }
    if (!(await findYtdlp())) return res.status(503).json({ error: 'yt-dlp is not installed on this server.' });

    // Get a clean title first so the saved file has a good name.
    let title = 'video';
    try { title = (await runYtdlpJson(url)).title || title; } catch { /* keep default */ }

    const args = audioOnly
      ? ['-x', '--audio-format', 'mp3', '--audio-quality', '0', '-o', '-', url]
      : ['-f', `${formatId}+bestaudio/best`, '--merge-output-format', 'mp4', '-o', '-', url];
    const child = spawn('yt-dlp', [...args, '--no-playlist', '--no-warnings', '--no-check-certificates'], { timeout: DOWNLOAD_TIMEOUT_MS });
    const filename = safeFilename(title, audioOnly ? 'mp3' : 'mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`);
    res.setHeader('Content-Type', audioOnly ? 'audio/mpeg' : 'video/mp4');
    req.on('close', () => { if (!res.writableEnded) child.kill('SIGKILL'); });
    child.stdout.pipe(res);
    child.stderr.on('data', () => {});
    child.on('error', () => { if (!res.headersSent) res.status(503).json({ error: 'yt-dlp failed to start.' }); else res.end(); });
  } catch (e) {
    if (!res.headersSent) res.status(e.status || 500).json({ error: e.message || 'Download failed.' });
    else res.end();
  }
});

app.get('/api/direct', async (req, res) => {
  try {
    const url = String(req.query.url || '').trim();
    if (!url) return res.status(400).json({ error: 'Missing url.' });
    await assertPublicUrl(url);
    const upstream = await fetch(url, { headers: req.headers.range ? { Range: req.headers.range } : {}, redirect: 'follow' });
    if (!upstream.ok && upstream.status !== 206) return res.status(502).json({ error: `Upstream returned ${upstream.status}.` });
    const filename = safeFilename(decodeURIComponent(path.basename(new URL(url).pathname)), path.extname(new URL(url).pathname).slice(1) || 'mp4');
    res.status(upstream.status);
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (upstream.body) {
      const reader = upstream.body.getReader();
      req.on('close', () => reader.cancel().catch(() => {}));
      for (;;) { const { done, value } = await reader.read(); if (done) break; if (!res.write(value)) await new Promise((r) => res.once('drain', r)); }
    }
    res.end();
  } catch (e) {
    if (!res.headersSent) res.status(e.status || 500).json({ error: e.message || 'Download failed.' });
    else res.end();
  }
});

// ---- serve the web app ---------------------------------------------------
const webDir = path.join(__dirname, '..', 'web');
if (fs.existsSync(webDir)) app.use(express.static(webDir));
app.get('/', (req, res) => res.sendFile(path.join(webDir, 'index.html')));

app.listen(PORT, HOST, async () => {
  console.log(`Vidio-dwn server running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`yt-dlp: ${await findYtdlp() ? 'found' : 'NOT FOUND — install yt-dlp for YouTube/Facebook/etc.'}`);
});
