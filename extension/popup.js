/* Vidio-dwn popup — lists <video> sources found on the active tab. */
'use strict';

const listEl = document.getElementById('list');
const urlInput = document.getElementById('url');
const DIRECT_RE = /\.(mp4|webm|mov|mkv|m4v|m4a|mp3)([?#]|$)/i;

function fileName(u) {
  try { return decodeURIComponent(new URL(u).pathname.split('/').pop()) || 'video.mp4'; }
  catch { return 'video.mp4'; }
}

function render(videos) {
  if (!videos?.length) {
    listEl.innerHTML = '<p class="muted">No direct video found on this page. Try playing the video first, then reopen this popup — or paste a link below.</p>';
    return;
  }
  listEl.innerHTML = '';
  const seen = new Set();
  for (const v of videos) {
    if (!v.src || seen.has(v.src)) continue;
    seen.add(v.src);
    const div = document.createElement('div');
    div.className = 'video';
    div.innerHTML = `<b>${fileName(v.src)}</b><small>${v.width || ''}${v.width ? '×' : ''}${v.height || ''} · ${new URL(v.src).hostname}</small><br>`;
    const btn = document.createElement('button');
    btn.className = 'dl'; btn.textContent = '⬇ Download';
    btn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'download-direct', url: v.src }));
    div.appendChild(btn);
    listEl.appendChild(div);
  }
}

chrome.tabs.query({ active: true, currentWindow: true }, async ([tab]) => {
  if (!tab?.id) return render([]);
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => [...document.querySelectorAll('video')].map((v) => ({
        src: v.currentSrc || v.src || v.querySelector('source')?.src || '',
        width: v.videoWidth, height: v.videoHeight,
      })).filter((v) => v.src),
    });
    render(result);
  } catch { render([]); }
});

document.getElementById('fetch').addEventListener('click', async () => {
  const url = urlInput.value.trim();
  if (!url) return;
  if (DIRECT_RE.test(url)) { chrome.runtime.sendMessage({ type: 'download-direct', url }); return; }
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: 'https://vidio-dwn.onrender.com' });
  chrome.tabs.create({ url: `${serverUrl.replace(/\/+$/, '')}/?url=${encodeURIComponent(url)}` });
});

document.getElementById('openWeb').addEventListener('click', async () => {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: 'https://vidio-dwn.onrender.com' });
  chrome.tabs.create({ url: serverUrl.replace(/\/+$/, '') });
});
document.getElementById('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());
