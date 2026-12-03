FROM node:20-alpine
# yt-dlp from pip is always the latest release — the Alpine package lags
# behind, and YouTube regularly breaks old versions.
RUN apk add --no-cache ffmpeg python3 py3-pip
RUN pip install --break-system-packages --no-cache-dir -U yt-dlp
WORKDIR /app
COPY server/package.json ./server/
RUN cd server && npm install --omit=dev
COPY server/ ./server/
COPY web/ ./web/
EXPOSE 3000
CMD ["node", "server/server.js"]
