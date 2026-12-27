# The demo shop as a public website of its own (docs/DEPLOYMENT.md).
FROM node:24-bookworm-slim AS build
WORKDIR /shop
RUN npm install --no-save --no-audit --no-fund typescript@5.9.3 @types/node@24
COPY shop.ts shop-online.ts ./
RUN npx tsc shop-online.ts --outDir dist --module commonjs --target es2023 --types node --skipLibCheck

FROM node:24-bookworm-slim
WORKDIR /shop
ENV PORT=3000
COPY --from=build /shop/dist ./
USER node
CMD ["node", "shop-online"]
