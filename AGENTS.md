# AGENTS.md

Instructions for AI agents (and people) working in **physio**. This is the
canonical guide; `CLAUDE.md` imports it.

## What this is

An offline-first, maker-built personal health lab: open sensors, a
deterministic processing core, evidence-cited playbooks, and an LLM that
interprets under strict rules. Its purpose is to diagnose, treat and prevent
disease and injury and to improve fitness, for the maker using it on
themselves; it is a **self-built, uncertified** diagnostic tool. Start with
[docs/conops.md](docs/conops.md) and
[docs/safety-and-regulatory.md](docs/safety-and-regulatory.md).

The docs in `docs/` are the spec. Work is tracked as GitHub issues in
milestones M0–M6 ([delivery plan](docs/architecture.md#11-delivery-plan)).

## Layout

- `src/boba/`: vendored Boba core (router, store, base component). Fix bugs
  upstream in `sholtomaud/boba` where practical.
- `src/core/`: the pure physio core (DSP, calibration, measures, stats,
  playbooks, evidence). No DOM, network, clock or randomness.
- `src/device/`, `src/storage/`, `src/assistant/`: the only layers allowed to
  touch hardware, storage and LLM providers respectively.
- `src/components/`: light-DOM custom elements, one folder each.
- `scripts/`: Node CLI scripts, run without a build.

`npm run arch` enforces these boundaries.

## Before pushing

Requires Node.js 26+.

```bash
npm ci
npm run typecheck && npm run lint && npm run arch && npm run evidence:check
npm test
npx playwright test
```

## Proof lock

`proof-lock.json` seals the existing tests and the verification harness (the
paths in `uplift.config.json`), and the **Proof Tamper Gate** workflow fails a
pull request that changes them. It is part of
[agentic-uplift](https://github.com/sholtomaud/agentic-uplift).

- Adding a new test never needs a label.
- To change or delete an existing test or a harness file, a maintainer applies
  `allow-test-change` or `allow-harness-change`, and the pull request re-seals
  the lock and records why:

  ```sh
  git clone --depth 1 https://github.com/sholtomaud/agentic-uplift ../agentic-uplift
  node ../agentic-uplift/src/cli.ts proof lock --repo .
  node ../agentic-uplift/src/cli.ts proof attest --repo . --summary "<why the change is safe>"
  node ../agentic-uplift/src/cli.ts proof check --repo . --base origin/main
  ```

- Never re-seal to hide a weakened test. `PROOF_CHANGELOG.md` is append-only.
- Red-flag rules and their tests join the harness when they land (#23).

## The evidence rules (non-negotiable)

Read [docs/evidence-standard.md](docs/evidence-standard.md). In short:

1. No claim without a citation key from
   [`evidence/references.json`](evidence/references.json). Edit the JSON, then
   run `npm run evidence:docs`; never edit `docs/references.md` or
   `docs/evidence-register.md` by hand.
2. Never invent, guess or "fill in" a reference, DOI, page number or
   threshold. If you cannot find the source, say so and leave the claim out.
3. Grade certainty; association is not causation; show null findings.
4. A practice is in scope by evidence, not by tradition.

## Safety rules

- Never weaken a red-flag rule, its tests, or the uncertified-tool notice to
  get CI green.
- Diagnoses are ranked differentials with probabilities computed by code from
  cited accuracy data (DX-1 to DX-3, E10); never let the LLM invent a
  probability, and never let an unvalidated sensor move one.
- Never advise against seeking care, or starting, stopping or dosing a
  prescription treatment; those are options to discuss with a clinician.
- Supplying physio to others (kits, hosted apps, ready-to-use releases) is a
  regulatory decision for the maintainer; see the safety doc §3.
- Never put personal health data in issues, fixtures or logs; use synthetic
  or PhysioNet data.

## Engineering

- Follow Boba conventions (light-DOM custom elements, `.ts` import
  extensions, erasable TypeScript only).
- `src/core/**` is pure: no DOM, network, clock or randomness without
  injection.
- Test first. Never delete, skip or loosen a test to get green.
- agentic-uplift governs this repo; see `.github/workflows/uplift.yml`.
- Conventional Commit titles; one focused change per PR; `Fixes #n` where
  it applies.
