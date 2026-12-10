# physio

An offline-first, open-hardware personal health lab, designed for LLM-assisted,
evidence-based assessment. Build cheap sensors (load cells, ECG, PPG,
temperature…), measure yourself, and let an LLM interpret the results through
deterministic scripts and playbooks in which every claim cites the empirical
literature.

> **Self-built and uncertified.** physio aims to diagnose, treat and prevent
> disease and injury, for the person who builds it and uses it on themselves.
> It is not cleared, approved or CE-marked, its diagnoses are evidence-graded
> hypotheses, and it does not replace a clinician. If you are unwell, see a
> clinician.

## Status

Milestone M0: the app skeleton (a [Boba](https://github.com/sholtomaud/boba)
PWA) and its checks. Requires Node.js 26+.

```bash
npm install
npm run dev          # app on http://localhost:5173
npm test             # unit tests (node --test, no build)
npm run typecheck && npm run lint && npm run arch && npm run evidence:check
npx playwright test  # end-to-end, dev and production builds
```

### In a container (macOS, Apple's `container` CLI)

No Node on the host needed. With [Apple's container CLI](https://github.com/apple/container) installed:

```bash
make image            # dev image: Node 26 + Chromium
make install verify   # npm ci, then typecheck, lint, arch, evidence and unit tests
make dev              # Vite dev server on http://localhost:5173
make image-app serve  # production build served by nginx on http://localhost:8080
make stop
```

`make help` lists every target. `make CONTAINER_BIN=docker …` uses Docker or
Podman instead.

The design docs:

| Doc | What it covers |
|---|---|
| [ConOps](docs/conops.md) | Purpose, users, scenarios, scope of "holistic" |
| [Requirements](docs/requirements.md) | Numbered, testable requirements |
| [Architecture](docs/architecture.md) | Platform choice, layers, LLM contract, data model, privacy, delivery plan |
| [ADR 0001](docs/adr/0001-platform-boba-pwa.md) | Why a Boba PWA rather than SwiftUI |
| [Evidence standard](docs/evidence-standard.md) | Rules E1–E9 and the first evidence register |
| [Hardware BOM](docs/hardware-bom.md) | Core and extended kits, safety, calibration, protocol |
| [Prior art](docs/prior-art.md) | e-Health, BITalino, HealthyPi, OpenBCI, open respiratory devices |
| [Safety and regulation](docs/safety-and-regulatory.md) | Diagnostic purpose, regulatory position, red flags, ethics |
| [Theory](docs/theory.md) | The body as an energy system: the thesis and the hypotheses that could refute it |
| [What the LLM needs](docs/llm-needs.md) | Inputs, tools, playbooks and evidence the LLM needs to diagnose well, and what is missing |
| [Hypotheses](docs/hypotheses.md) | The hypothesis registry, generated from `evidence/hypotheses.json`, with each pre-registered analysis plan |
| [References](docs/references.md) | Every cited source, with verification status |

## License

To be decided (suggest MIT for software, CERN-OHL-P for hardware).
