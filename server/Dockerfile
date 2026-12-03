FROM node:20-alpine
RUN apk add --no-cache yt-dlp ffmpeg python3
WORKDIR /app
COPY server/package.json ./server/
RUN cd server && npm install --omit=dev
COPY server/ ./server/
COPY web/ ./web/
EXPOSE 3000
CMD ["node", "server/server.js"]
