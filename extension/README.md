# Vidio-dwn Chrome Extension

IDM-style video downloader for Chrome (Manifest V3).

## Install

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and choose this `extension/` folder
4. Pin Vidio-dwn to your toolbar

## Use

- **Hover any video** on any page → click the purple **⬇ Vidio-dwn** button
- **Toolbar icon** → popup lists every video on the current tab
- **Right-click a video/link** → *Download video with Vidio-dwn*
- **Paste a link** in the popup → direct files download at once; platform
  links (YouTube, Facebook, Instagram…) open in the web app via your server

## Server

Platform links need the server in `../server/` (Node.js + yt-dlp).
The extension defaults to the live server at `https://vidio-dwn.onrender.com`;
change it in the extension **Options** page if you run your own server.

## Privacy

The extension only reads `<video>` elements on pages you visit to find
downloadable sources. Links are sent only to the server URL *you* configure.
No tracking, no ads.
