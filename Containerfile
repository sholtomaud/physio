# physio container images, for Apple's `container` CLI (or Docker/Podman).
#
#   dev    Node + Chromium toolchain; the repo is bind-mounted at /app.
#          Used by `make install|dev|verify|test|e2e|proof-*`.
#   app    The built PWA served by nginx (`make image-app && make serve`).
#
# See the Makefile for the commands.

ARG NODE_VERSION=26
ARG PLAYWRIGHT_VERSION=1.65.1

# --------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS dev
ARG PLAYWRIGHT_VERSION
WORKDIR /app
ENV CI=true
ENV NODE_OPTIONS=--max-old-space-size=3072

# git for the proof-lock targets; Playwright's Chromium and its system
# libraries for the end-to-end tests.
RUN apt-get update && \
    apt-get install -y --no-install-recommends git ca-certificates && \
    npx -y playwright@${PLAYWRIGHT_VERSION} install chromium --with-deps && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

CMD ["bash"]

# --------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build

# --------------------------------------------------------------------------
FROM nginx:stable-alpine AS app
COPY container/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
