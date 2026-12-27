# The API and the worker. Both keep nothing in memory that another copy needs,
# so several of each can run side by side.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY stubs ./stubs
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim AS api
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
RUN mkdir artifacts && chown node:node artifacts
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=4s --retries=6 --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health/db').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main"]

FROM grafana/k6:2.4.0 AS k6

FROM api AS worker
USER root
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
RUN npx playwright install --with-deps --only-shell chromium
COPY --from=k6 /usr/bin/k6 /usr/local/bin/k6
USER node
HEALTHCHECK NONE
CMD ["node", "dist/jobs/worker"]

# A host that builds this file without naming a target gets the API.
FROM api
