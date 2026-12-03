'use strict';
const input = document.getElementById('serverUrl');
chrome.storage.sync.get({ serverUrl: 'http://localhost:3000' }, ({ serverUrl }) => { input.value = serverUrl; });
document.getElementById('save').addEventListener('click', () => {
  chrome.storage.sync.set({ serverUrl: input.value.trim() || 'http://localhost:3000' }, () => {
    const s = document.getElementById('saved');
    s.style.display = 'inline';
    setTimeout(() => { s.style.display = 'none'; }, 2000);
  });
});
