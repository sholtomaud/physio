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
BUILD_ARGS         := --build-arg NODE_VERSION=$(NODE_VERSION) --build-arg PLAYWRIGHT_VERSION=$(PLAYWRIGHT_VERSION)
RUN_DEV            := $(CONTAINER_BIN) run --rm -v $(CURDIR):$(WORKDIR) $(IMAGE_DEV)
UPLIFT             := $(CONTAINER_BIN) run --rm -v $(CURDIR):$(WORKDIR) -v $(abspath $(AGENTIC_UPLIFT)):/uplift $(IMAGE_DEV) sh -c

.DEFAULT_GOAL := help
.PHONY: help start image image-app install dev verify test e2e build serve stop uplift-clone proof-check proof-lock firmware firmware-test clean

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

firmware: start ## Build the hub firmware into firmware/hub/build/ and print its SHA-256
	$(RUN_IDF) sh -c 'idf.py build >/dev/null && sha256sum build/bootloader/bootloader.bin build/partition_table/partition-table.bin build/ota_data_initial.bin build/physio-hub.bin'

firmware-test: start ## Host-test the firmware's framing against the protocol's golden vector
	$(RUN_IDF) sh -c 'mkdir -p build-host && cc -std=c11 -Wall -Wextra -Werror -Imain main/protocol.c test/host_test.c -o build-host/host_test && build-host/host_test'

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
