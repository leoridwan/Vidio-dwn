/* Vidio-dwn content script — floating ⬇ button on every video, IDM-style. */
'use strict';

const BTN_CLASS = 'vidio-dwn-btn';

function addButton(video) {
  if (video.dataset.vidioDone) return;
  video.dataset.vidioDone = '1';
  const wrap = video.closest('div') || video.parentElement;
  if (!wrap || getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';

  const btn = document.createElement('button');
  btn.className = BTN_CLASS;
  btn.type = 'button';
  btn.textContent = '⬇ Vidio-dwn';
  btn.title = 'Download this video with Vidio-dwn';
  btn.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const src = video.currentSrc || video.src || video.querySelector('source')?.src;
    if (src) chrome.runtime.sendMessage({ type: 'download-direct', url: src });
  });
  wrap.appendChild(btn);
}

function scan() {
  document.querySelectorAll('video').forEach(addButton);
}
scan();
new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
