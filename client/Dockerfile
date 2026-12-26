FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && node precompress.mjs dist

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
HEALTHCHECK --interval=5s --timeout=4s --retries=6 --start-period=5s \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1/api/health/db"]
