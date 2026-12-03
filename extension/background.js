/* Vidio-dwn background service worker — downloads + context menu. */
'use strict';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'vidio-download-video', title: 'Download video with Vidio-dwn', contexts: ['video', 'link'],
  });
  chrome.contextMenus.create({
    id: 'vidio-download-page', title: 'Download videos on this page with Vidio-dwn', contexts: ['page'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'vidio-download-video' && (info.srcUrl || info.linkUrl)) {
    downloadDirect(info.srcUrl || info.linkUrl);
  } else if (info.menuItemId === 'vidio-download-page' && tab?.id) {
    chrome.action.openPopup();
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'download-direct' && msg.url) downloadDirect(msg.url);
  if (msg.type === 'download-page-url' && msg.url) downloadViaServer(msg.url);
});

async function downloadDirect(url) {
  const name = fileName(url);
  try {
    await chrome.downloads.download({ url, filename: name, saveAs: false });
  } catch (e) {
    // Some sites block direct downloads (blob: / signed URLs) — fall back to the server.
    downloadViaServer(url);
  }
}

async function downloadViaServer(url) {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: 'https://vidio-dwn.onrender.com' });
  chrome.tabs.create({ url: `${String(serverUrl).replace(/\/+$/, '')}/?url=${encodeURIComponent(url)}` });
}

function fileName(u) {
  try {
    const n = decodeURIComponent(new URL(u).pathname.split('/').pop());
    return n && n.includes('.') ? n : 'video.mp4';
  } catch { return 'video.mp4'; }
}
