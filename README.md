# physio

An offline-first, open-hardware personal health lab, designed for LLM-assisted,
evidence-based assessment. Build cheap sensors (load cells, ECG, PPG,
temperature…), measure yourself, and let an LLM interpret the results through
deterministic scripts and playbooks in which every claim cites the empirical
literature.

> **Not a medical device.** physio is for learning and general wellness. It
> does not diagnose, treat or prevent disease. If you are unwell, see a
> clinician.

## Status

Proposal. Start here:

| Doc | What it covers |
|---|---|
| [ConOps](docs/conops.md) | Purpose, users, scenarios, scope of "holistic" |
| [Requirements](docs/requirements.md) | Numbered, testable requirements |
| [Architecture](docs/architecture.md) | Platform choice, layers, LLM contract, data model, privacy, delivery plan |
| [ADR 0001](docs/adr/0001-platform-boba-pwa.md) | Why a Boba PWA rather than SwiftUI |
| [Evidence standard](docs/evidence-standard.md) | Rules E1–E9 and the first evidence register |
| [Hardware BOM](docs/hardware-bom.md) | Core and extended kits, safety, calibration, protocol |
| [Prior art](docs/prior-art.md) | e-Health, BITalino, HealthyPi, OpenBCI, open respiratory devices |
| [Safety and regulation](docs/safety-and-regulatory.md) | Wellness position, red flags, ethics |
| [References](docs/references.md) | Every cited source, with verification status |

## License

To be decided (suggest MIT for software, CERN-OHL-P for hardware).
