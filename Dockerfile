# NOT BUILT on the development machine (no Docker available). Staging use only.
FROM node:24-slim AS base
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
COPY fixtures ./fixtures
COPY corpus ./corpus
RUN useradd --system --uid 10001 chainwatch && mkdir -p /data && chown chainwatch /data
USER chainwatch
ENV CW_DB_PATH=/data/chainwatch.db CW_HOST=0.0.0.0 CW_PORT=4480
EXPOSE 4480
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4480/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.ts"]
