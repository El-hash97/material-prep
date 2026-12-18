# MatPrep sebagai container (VPS uji bersama CASPER, lihat server.mjs). Netlify/Vercel tidak memakai file ini.
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
# bukan npm ci: lockfile dibuat npm di Windows tanpa @emnapi (binding wasm rolldown), npm ci di Linux menolaknya
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /app /app
# DB_LOKAL_DIR=/data/pglite: pasang volume di /data supaya data uji tetap ada setelah deploy ulang
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
CMD ["node", "server.mjs"]
