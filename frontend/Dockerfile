# syntax=docker/dockerfile:1
# Build context: ./frontend. The nginx config lives in ../deploy and is passed as the
# named build context "deploy" (docker-compose.yml: build.additional_contexts).
# Plain docker:  docker build --build-context deploy=deploy -f frontend/Dockerfile frontend

# ---------- build stage ----------
FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Empty by default: the SPA then calls same-origin /api/v1/... and nginx proxies to the backend.
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# ---------- runtime stage ----------
FROM nginx:1.27-alpine AS runtime

COPY --from=deploy nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/index.html || exit 1

CMD ["nginx", "-g", "daemon off;"]
