/* Vidio-dwn web app — no build step, plain JS.
 * Talks to your own server. When served from a host (e.g. Render) it
 * defaults to that same origin; locally it defaults to localhost:3000.
 * Direct .mp4/.webm links download in-browser even without a server. */
'use strict';

const $ = (id) => document.getElementById(id);
const SITES = ['YouTube', 'Facebook', 'Instagram', 'TikTok', 'X / Twitter', 'Vimeo', 'Dailymotion', 'Twitch', 'Reddit', 'Direct MP4 / WebM'];
const DIRECT_RE = /\.(mp4|webm|mov|mkv|m4v|m4a|mp3|ogv|ogg|wav|flac)([?#]|$)/i;

const serverInput = $('serverUrl'), statusEl = $('serverStatus'), urlInput = $('urlInput');
const resultEl = $('result'), formatsEl = $('formats');
const progressWrap = $('progressWrap'), progressBar = $('progressBar'),
  progressPct = $('progressPct'), progressStats = $('progressStats'), progressTitle = $('progressTitle');

let current = null; // { url, title, formats, direct }
let aborter = null;

$('siteChips').innerHTML = SITES.map((s) => `<span class="chip">${s}</span>`).join('');
serverInput.value = localStorage.getItem('vidio-server') ||
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'http://localhost:3000' : location.origin);
serverInput.addEventListener('change', () => {
  localStorage.setItem('vidio-server', serverInput.value.trim());
  checkServer();
});

const serverBase = () => serverInput.value.trim().replace(/\/+$/, '') || 'http://localhost:3000';
const fmtSize = (b) => !b ? '—' : b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(0) + ' MB' : (b / 1e3).toFixed(0) + ' KB';
const fmtTime = (s) => !s ? '—' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtSpeed = (bps) => bps > 1e6 ? (bps / 1e6).toFixed(1) + ' MB/s' : (bps / 1e3).toFixed(0) + ' KB/s';

async function checkServer() {
  statusEl.className = 'status'; statusEl.title = 'Checking server…';
  try {
    const r = await fetch(`${serverBase()}/api/health`, { signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    statusEl.classList.add(j.ytdlp ? 'ok' : 'bad');
    statusEl.title = j.ytdlp ? 'Server OK — yt-dlp ready' : 'Server OK, but yt-dlp is missing — platform links will not work';
  } catch {
    statusEl.classList.add('bad');
    statusEl.title = 'Server not reachable — direct video files still work, platform links need the server';
  }
}
$('serverCheck').addEventListener('click', checkServer);
checkServer();

$('pasteBtn').addEventListener('click', async () => {
  try { urlInput.value = (await navigator.clipboard.readText()).trim(); urlInput.focus(); }
  catch { urlInput.focus(); alert('Clipboard blocked — paste with Ctrl+V / Cmd+V.'); }
});

$('dlForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = urlInput.value.trim();
  if (!url) return;
  const btn = e.target.querySelector('.primary');
  btn.disabled = true; btn.textContent = 'Fetching…';
  resultEl.classList.add('hidden');
  try {
    if (DIRECT_RE.test(new URL(url).pathname)) {
      current = { url, title: decodeURIComponent(new URL(url).pathname.split('/').pop()) || 'Video', direct: true, formats: [{ formatId: 'direct', label: 'Original file', ext: 'mp4', filesize: 0, hasVideo: true, hasAudio: true }] };
    } else {
      const r = await fetch(`${serverBase()}/api/info`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Server error ${r.status}`);
      current = j;
    }
    showResult();
  } catch (err) {
    alert(err.message || 'Could not fetch that video. Is the server running? Direct .mp4 links work without it.');
  } finally { btn.disabled = false; btn.textContent = 'Fetch video →'; }
});

function showResult() {
  $('thumb').src = current.thumbnail || '';
  $('thumb').style.display = current.thumbnail ? '' : 'none';
  $('vTitle').textContent = current.title;
  $('vSub').textContent = [current.uploader, current.duration ? `Duration ${fmtTime(current.duration)}` : '', current.direct ? 'Direct video file' : ''].filter(Boolean).join(' · ');
  formatsEl.innerHTML = '';
  for (const f of current.formats || []) {
    const b = document.createElement('button');
    b.className = 'format'; b.type = 'button';
    b.innerHTML = `<strong>${f.label || f.height + 'p'}</strong><span>${f.ext.toUpperCase()} · ${fmtSize(f.filesize)}${f.hasVideo && !f.hasAudio ? ' · no sound' : ''}</span>`;
    b.addEventListener('click', () => download(f));
    formatsEl.appendChild(b);
  }
  if (!current.formats?.length) formatsEl.innerHTML = '<p class="muted">No downloadable formats found for this video.</p>';
  resultEl.classList.remove('hidden');
  resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('audioBtn').addEventListener('click', () => { if (current) download({ formatId: 'bestaudio', label: 'MP3 audio' }, true); });
$('clearBtn').addEventListener('click', () => { resultEl.classList.add('hidden'); current = null; urlInput.value = ''; urlInput.focus(); });
$('cancelBtn').addEventListener('click', () => aborter?.abort());

async function download(format, audioOnly = false) {
  if (!current) return;
  aborter = new AbortController();
  progressWrap.classList.remove('hidden');
  progressTitle.textContent = `Downloading: ${current.title} (${format.label})`;
  progressBar.style.width = '0%'; progressPct.textContent = '0%'; progressStats.textContent = 'Starting…';
  const t0 = Date.now();
  try {
    const dlUrl = current.direct
      ? `${serverBase()}/api/direct?url=${encodeURIComponent(current.url)}`
      : `${serverBase()}/api/download?url=${encodeURIComponent(current.url)}&formatId=${encodeURIComponent(format.formatId)}${audioOnly ? '&audio=1' : ''}`;
    const r = await fetch(dlUrl, { signal: aborter.signal });
    if (!r.ok) { let msg = `Download failed (${r.status})`; try { msg = (await r.json()).error || msg; } catch {} throw new Error(msg); }
    const total = Number(r.headers.get('content-length')) || 0;
    const reader = r.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); received += value.length;
      const secs = (Date.now() - t0) / 1000;
      const pct = total ? Math.round(received / total * 100) : 0;
      progressBar.style.width = pct + '%';
      progressPct.textContent = total ? pct + '%' : fmtSize(received);
      progressStats.textContent = `${fmtSize(received)}${total ? ' / ' + fmtSize(total) : ''} · ${fmtSpeed(received / Math.max(secs, 0.1))}${total && secs > 1 ? ' · ETA ' + fmtTime((total - received) / (received / secs)) : ''}`;
    }
    const blob = new Blob(chunks, { type: r.headers.get('content-type') || 'video/mp4' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const cd = r.headers.get('content-disposition') || '';
    const m = cd.match(/filename="([^"]+)"/);
    a.download = m ? m[1] : `${current.title.slice(0, 80)}.${audioOnly ? 'mp3' : 'mp4'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    progressBar.style.width = '100%'; progressPct.textContent = '100%'; progressStats.textContent = 'Done — saved to your Downloads folder';
    addHistory(current.title, format.label, fmtSize(received));
  } catch (err) {
    if (err.name === 'AbortError') { progressStats.textContent = 'Cancelled'; }
    else { progressStats.textContent = err.message || 'Download failed'; alert(err.message || 'Download failed'); }
  }
}

// ---- history (localStorage) ------------------------------------------------
function loadHistory() { try { return JSON.parse(localStorage.getItem('vidio-history') || '[]'); } catch { return []; } }
function renderHistory() {
  const h = loadHistory();
  $('historyEmpty').style.display = h.length ? 'none' : '';
  $('historyList').innerHTML = h.map((x) => `<li><span>${x.title}</span><small>${x.format} · ${x.size} · ${x.when}</small></li>`).join('');
}
function addHistory(title, format, size) {
  const h = loadHistory();
  h.unshift({ title, format, size, when: new Date().toLocaleString() });
  localStorage.setItem('vidio-history', JSON.stringify(h.slice(0, 50)));
  renderHistory();
}
$('clearHistory').addEventListener('click', () => { localStorage.removeItem('vidio-history'); renderHistory(); });
renderHistory();

// Deep link: ?url=... auto-fills (used by the extension)
const q = new URLSearchParams(location.search).get('url');
if (q) { urlInput.value = q; $('dlForm').requestSubmit(); }
