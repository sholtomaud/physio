# physio: local builds and checks in containers, using Apple's `container`
# CLI (https://github.com/apple/container) on macOS. Docker or Podman work
# too: make CONTAINER_BIN=docker <target>.
#
# make help   lists the targets.

IMAGE_DEV          := physio-dev
IMAGE_APP          := physio
CONTAINER_BIN      ?= container
NODE_VERSION       := $(shell cat .node-version)
# Read without Node, which the host may not have.
PLAYWRIGHT_VERSION := $(shell sed -n 's/.*"@playwright\/test": *"[~^]*\([^"]*\)".*/\1/p' package.json)
WORKDIR            := /app
PORT               ?= 8080
AGENTIC_UPLIFT     ?= ../agentic-uplift
# ESP-IDF v6.1.1, pinned by digest so firmware builds are reproducible
# (docs/adr/0002-firmware-toolchain.md). .github/workflows/firmware.yml pins the same.
IDF_IMAGE          := docker.io/espressif/idf@sha256:2b4f966c37eaedc19542b0637a5f850b2eff9478d8e858192aa0073d92c2dc91
RUN_IDF            := $(CONTAINER_BIN) run --rm -v $(CURDIR)/firmware/hub:/project -w /project $(IDF_IMAGE)
# Your firmware signing key (#70), relative to firmware/hub. Never committed.
SIGNING_KEY        ?= keys/signing-key.pem
BUILD_ARGS         := --build-arg NODE_VERSION=$(NODE_VERSION) --build-arg PLAYWRIGHT_VERSION=$(PLAYWRIGHT_VERSION)
RUN_DEV            := $(CONTAINER_BIN) run --rm -v $(CURDIR):$(WORKDIR) $(IMAGE_DEV)
UPLIFT             := $(CONTAINER_BIN) run --rm -v $(CURDIR):$(WORKDIR) -v $(abspath $(AGENTIC_UPLIFT)):/uplift $(IMAGE_DEV) sh -c

.DEFAULT_GOAL := help
.PHONY: help start image image-app install dev verify test e2e build serve stop uplift-clone proof-check proof-lock firmware firmware-key firmware-test clean

help: ## List the targets
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  %-12s %s\n", $$1, $$2}'

# --------------------------------------------------
# Container system and images
# --------------------------------------------------

start: ## Start Apple's container services (no-op for Docker/Podman)
ifeq ($(CONTAINER_BIN),container)
	$(CONTAINER_BIN) system start
endif

image: start ## Build the dev image (Node + Chromium) for the targets below
	$(CONTAINER_BIN) build -f Containerfile --target dev -t $(IMAGE_DEV) $(BUILD_ARGS) .

image-app: start ## Build the app image: the production PWA served by nginx
	$(CONTAINER_BIN) build -f Containerfile --target app -t $(IMAGE_APP) $(BUILD_ARGS) .

# --------------------------------------------------
# Development, in the dev image (repo bind-mounted)
# --------------------------------------------------

install: start ## npm ci inside the dev image
	$(RUN_DEV) npm ci

dev: start ## Vite dev server on http://localhost:5173
	$(CONTAINER_BIN) run --rm -it -p 5173:5173 -v $(CURDIR):$(WORKDIR) --name physio-dev $(IMAGE_DEV) npm run dev -- --host 0.0.0.0

verify: start ## Typecheck, lint, architecture and evidence checks, unit tests
	$(RUN_DEV) sh -c 'npm run typecheck && npm run lint && npm run arch && npm run evidence:check && npm test'

test: start ## Unit tests
	$(RUN_DEV) npm test

e2e: start ## Playwright end-to-end tests (Chromium)
	$(RUN_DEV) npx playwright test --project=chromium --project=production --project=subpath --trace off

build: start ## Production build into dist/
	$(RUN_DEV) npm run build

# --------------------------------------------------
# Hub firmware (ESP-IDF), in Espressif's pinned image
# --------------------------------------------------

firmware-key: start ## Generate your firmware signing key, once, in firmware/hub/keys/ (back it up)
	@test ! -e firmware/hub/$(SIGNING_KEY) || { echo "firmware/hub/$(SIGNING_KEY) exists; not overwriting it."; exit 1; }
	mkdir -p firmware/hub/keys
	$(RUN_IDF) sh -c 'espsecure generate-signing-key --version 2 --scheme rsa3072 $(SIGNING_KEY) >/dev/null && espsecure digest-sbv2-public-key --keyfile $(SIGNING_KEY) --output /tmp/key.digest >/dev/null && echo "Key fingerprint: $$(od -An -tx1 -v /tmp/key.digest | tr -d " \n")"'
	@echo "Back up firmware/hub/$(SIGNING_KEY) now: without it, hubs installed with it take no more updates over the link."

firmware: start ## Build and sign the hub firmware; the files to install are in firmware/hub/build/release/
	@test -e firmware/hub/$(SIGNING_KEY) || { echo "No signing key: run 'make firmware-key' first (firmware/hub/README.md)."; exit 1; }
	$(RUN_IDF) sh -c 'idf.py build >/dev/null && sh release.sh build build/release $(SIGNING_KEY) && cat build/release/SHA256SUMS && echo "Signed by key $$(cat build/release/signing-key.sha256)"'

firmware-test: start ## Host-test the firmware's framing and OTA against the protocol's golden vectors
	$(RUN_IDF) sh test/run.sh

# --------------------------------------------------
# Serve the app image
# --------------------------------------------------

serve: ## Run the app image on http://localhost:8080 (make image-app first)
	$(CONTAINER_BIN) run --rm -d -p $(PORT):80 --name physio $(IMAGE_APP)
	@echo "physio is on http://localhost:$(PORT) (localhost is a secure context, so Web Serial and Web Bluetooth work in Chrome)"

stop: ## Stop the served app
	$(CONTAINER_BIN) stop physio

# --------------------------------------------------
# Proof lock (agentic-uplift), in the dev image
# --------------------------------------------------

uplift-clone: ## Clone agentic-uplift next to this repo (needs only git)
	test -d $(AGENTIC_UPLIFT) || git clone --depth 1 https://github.com/sholtomaud/agentic-uplift $(AGENTIC_UPLIFT)

proof-check: start uplift-clone ## Check the proof lock against origin/main
	$(UPLIFT) 'git config --global --add safe.directory $(WORKDIR) && node /uplift/src/cli.ts proof check --repo . --base origin/main'

proof-lock: start uplift-clone ## Re-seal after an approved change: make proof-lock SUMMARY="why it is safe"
	test -n "$(SUMMARY)" || { echo 'Set SUMMARY="why the change is safe"'; exit 1; }
	$(UPLIFT) 'git config --global --add safe.directory $(WORKDIR) && node /uplift/src/cli.ts proof lock --repo . && node /uplift/src/cli.ts proof attest --repo . --summary "$(SUMMARY)"'

clean: ## Remove build output and node_modules
	rm -rf node_modules dist dist-subpath playwright-report test-results firmware/hub/build firmware/hub/build-host
