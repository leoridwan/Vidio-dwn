'use strict';
const input = document.getElementById('serverUrl');
chrome.storage.sync.get({ serverUrl: 'https://vidio-dwn.onrender.com' }, ({ serverUrl }) => { input.value = serverUrl; });
document.getElementById('save').addEventListener('click', () => {
  chrome.storage.sync.set({ serverUrl: input.value.trim() || 'https://vidio-dwn.onrender.com' }, () => {
    const s = document.getElementById('saved');
    s.style.display = 'inline';
    setTimeout(() => { s.style.display = 'none'; }, 2000);
  });
});
