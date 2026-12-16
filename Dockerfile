# Timișoara, 16–25 decembrie 1989: aplicație statică (Vite + Three.js) servită de nginx.
# 1. build: dependențele și pachetul de producție
FROM node:22-alpine AS build
WORKDIR /src
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app/ ./
RUN npm run build

# 2. servire: nginx fără root, pe portul 8080 din container
FROM nginxinc/nginx-unprivileged:1.27-alpine
LABEL org.opencontainers.image.source="https://github.com/geospatialorg/timisoara89" \
      org.opencontainers.image.description="Timișoara, 16–25 decembrie 1989 — reconstituire memorială" \
      org.opencontainers.image.licenses="MIT"
COPY deploy/nginx-container.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
