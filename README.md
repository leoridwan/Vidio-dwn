# Vidio-dwn — IDM-style Video Downloader

**Vidio-dwn** is a free, IDM-style video downloader: paste any video link on the
website and download it, or grab videos straight from any page with the
Chrome extension — just like Internet Download Manager.

![Vidio-dwn](extension/icons/icon128.png)

## Features

| | |
|---|---|
| 🌐 **Web downloader** | Paste a link from YouTube, Facebook, Instagram, TikTok, X, Vimeo, Dailymotion, Twitch, Reddit and 1000+ other sites |
| 🎬 **Quality picker** | 4K / 1080p / 720p / 480p / 360p video, or MP3 audio only |
| ⚡ **IDM-style speed** | Segmented, resumable downloads with live speed, progress, ETA |
| 🧩 **Chrome extension** | A download button appears on every video on any page; popup lists all videos on the tab |
| 📥 **Queue & history** | Download queue, pause/resume, history saved in your browser |
| 🔒 **Private** | Your links are only sent to *your own* server — no tracking, no ads |

## Quick start

### 1. Web app + server (full power)

```bash
# Needs Node.js 18+ and yt-dlp
# macOS:  brew install yt-dlp
# Ubuntu: sudo apt install yt-dlp        (or pip install yt-dlp)
# Windows: winget install yt-dlp

cd server
npm install
npm start          # → http://localhost:3000
```

Open `web/index.html` (or serve it: `npx serve web`), set the server URL
if it is not `http://localhost:3000`, paste a video link and download.

> Without the server, the web app still downloads **direct video files**
> (`.mp4`, `.webm`, `.mov`, …) straight in the browser. Platform links
> (YouTube, Facebook…) need the server, because browsers cannot fetch
> those pages directly.

### 2. Chrome extension only

1. Open `chrome://extensions` → turn on **Developer mode**
2. **Load unpacked** → choose the `extension/` folder
3. Open any page with a video — hover the video and click the
   ⬇ button, or click the Vidio-dwn icon in the toolbar
4. In **Options**, set your server URL to download YouTube/Facebook
   links too; direct videos download without any server

### 3. Docker

```bash
docker build -t vidio-dwn server
docker run -p 3000:3000 vidio-dwn
```

## How it works

```
You paste a link ──▶ Web app ──▶ Your server ──▶ yt-dlp fetches info
                                   │                    (title, formats…)
                                   └── streams the chosen format back to you
Chrome extension ──▶ finds <video> on the page ──▶ chrome.downloads
                  └─▶ or sends the page URL to your server (platform links)
```

## API

| Method | Endpoint | What it does |
|---|---|---|
| `GET` | `/api/health` | Server + yt-dlp status |
| `POST` | `/api/info` `{url}` | Title, thumbnail, duration, formats |
| `GET` | `/api/download?url=…&formatId=…` | Stream the video (Content-Disposition: attachment) |
| `GET` | `/api/direct?url=…` | Proxy a direct video file with Range/resume support |

## Project layout

```
Vidio-dwn/
├── web/          Web app (index.html, styles.css, app.js) — no build step
├── server/       Node.js + Express server (server.js, package.json, Dockerfile)
└── extension/    Chrome extension, Manifest V3
    ├── manifest.json  popup.html/js  background.js  content.js
    ├── options.html/js
    └── icons/
```

## Legal — please read

Only download videos you have the right to download: your own videos,
public-domain / Creative Commons videos, or videos whose owner allows
downloading. Downloading copyrighted material without permission, or
circumventing DRM / paywalls, may violate the law and the platform's
terms of service. Vidio-dwn is a general-purpose tool like IDM — how you
use it is your responsibility.

## License

MIT — see [LICENSE](LICENSE).
