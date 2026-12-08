# AGENTS.md

Instructions for AI agents (and people) working in **physio**. This is the
canonical guide; `CLAUDE.md` imports it.

## What this is

An offline-first, maker-built personal health lab: open sensors, a
deterministic processing core, evidence-cited playbooks, and an LLM that
interprets under strict rules. It is a general-wellness and learning tool,
**not a medical device**. Start with [docs/conops.md](docs/conops.md).

The repo is at the proposal stage: the docs in `docs/` are the spec. Code
arrives from milestone M0 in [docs/architecture.md](docs/architecture.md#11-delivery-plan).

## The evidence rules (non-negotiable)

Read [docs/evidence-standard.md](docs/evidence-standard.md). In short:

1. No claim without a citation key from `evidence/` (today:
   [docs/references.md](docs/references.md)).
2. Never invent, guess or "fill in" a reference, DOI, page number or
   threshold. If you cannot find the source, say so and leave the claim out.
3. Grade certainty; association is not causation; show null findings.
4. A practice is in scope by evidence, not by tradition.

## Safety rules

- Never weaken a red-flag rule, its tests, or the disclaimer to get CI green.
- No disease labels, no "abnormal" verdicts on hobby sensors, no medication
  advice, in code, playbooks or prompts.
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
