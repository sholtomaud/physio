# Architecture proposal

## 1. Summary

**A Boba PWA, with Chromium as the reference browser, and one pure
TypeScript core that runs in the browser, in a Node CLI, and in an MCP server.**
Arduino/ESP32 sensor hubs talk to the app over Web Serial (USB) or Web
Bluetooth. Deterministic code turns signals into measures; versioned
playbooks with cited evidence turn measures into statements; the LLM
orchestrates, explains and handles what the playbooks don't cover, under rules
it cannot bypass. The repo is governed by agentic-uplift.

```
 ┌────────────── sensor hubs (ESP32-S3 / Arduino) ──────────────┐
 │ HX711 load cells · AD8232 ECG · MAX30102 PPG · DS18B20 temp  │
 │ GSR · IMU · (validated BP cuff, BLE) · (pneumotach, later)   │
 │ firmware: capability manifest + framed sample stream          │
 └───────────────┬───────────────────────────┬──────────────────┘
       Web Serial (USB)              Web Bluetooth (BLE GATT)
                 ▼                           ▼
 ┌──────────────────────── PWA (Boba) ──────────────────────────┐
 │ components/  capture UI · protocols · charts · reports · chat│
 │ device/      transports, protocol decoder, manifest checks   │
 │ workers/     runs the core off the main thread               │
 │   ┌────────────── core/ (pure TS, no DOM) ────────────────┐  │
 │   │ dsp · calibration · quality · measures · stats        │  │
 │   │ redflags (deterministic) · playbook engine            │  │
 │   │ evidence store · citation checker · tool definitions  │  │
 │   └───────────────────────────────────────────────────────┘  │
 │ storage/     IndexedDB/OPFS  ⇄  vault folder (File System    │
 │              Access): JSON + CSV/EDF, human-readable         │
 │ assistant/   provider adapters: Claude · local llama.cpp …   │
 └───────────────┬──────────────────────────────────────────────┘
                 │ same core/, same tool definitions
                 ▼
 ┌──────────── scripts/physio.ts (Node, no build) ──────────────┐
 │ `physio verify` · `physio report` · `physio mcp` (stdio)     │
 │ → Claude Desktop / Claude Code reads the vault through tools │
 └──────────────────────────────────────────────────────────────┘
```

## 2. Platform decision

Full reasoning in [ADR 0001](adr/0001-platform-boba-pwa.md). In short:

| Criterion | Boba PWA (Chromium) | SwiftUI macOS | Tauri/Electron desktop |
|---|---|---|---|
| Offline | Yes (service worker, IndexedDB) — Boba ships both | Yes | Yes |
| Arduino over USB | Web Serial: Chrome/Edge since v89; Firefox 151 (2026) [Mozilla](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/); not Safari | IOKit/ORSSerialPort | Native serial |
| BLE sensors | Web Bluetooth: Chromium desktop and Android; not Safari/iOS | CoreBluetooth (excellent) | Native BLE |
| Vendor lock-in | None: macOS, Windows, Linux, ChromeOS, Android | Apple only; iPhone needs signing/registration | Low |
| Same code for CLI, MCP, tests | Yes: Node strips TS types natively | No (Swift ≠ TS tooling) | Mostly |
| agentic-uplift proof gate | Supports TS/JS (also Python, Go, Rust) | **Swift not listed** | TS yes, Rust yes |
| Existing proven pattern | latex-emulator: Boba PWA, offline, IndexedDB, BYO-model assistant incl. local llama.cpp, tool loop | — | — |
| Maker-friendliness | Open a URL, plug in a board | Xcode, Apple ID | Build toolchain |

**Recommendation: Boba PWA.** The decisive factors are Web Serial/Web
Bluetooth (the hardware story works in a browser tab), no Apple dependency
(the user's stated goal), TypeScript everywhere (one implementation of every
algorithm, reused by the MCP server and tested under `node --test`), and
agentic-uplift's proof gate supporting it. The known gap is iOS: an iPhone
can view reports and do questionnaires but cannot talk to the sensors. If that
becomes a must, wrap the same core in a Tauri shell (Rust, also covered by the
proof gate) rather than starting a Swift codebase.

## 3. Layers and boundaries

Boundary rules (enforced by a lint/arch check, as agentic-uplift and
latex-emulator do):

- `src/core/**` (rename of Boba's `core/` to `src/boba/` to free the name, or
  use `src/physio/`): **no DOM, no network, no clock or randomness without
  injection.** Pure functions of their inputs, so the same input always gives
  the same output and Node tests can run them. This is the "deterministic
  scripts" layer.
- `src/device/**`: the only place that touches `navigator.serial` and
  `navigator.bluetooth`.
- `src/assistant/**`: the only place that talks to an LLM provider.
- `src/storage/**`: the only place that touches IndexedDB, OPFS or the file
  system.
- Redflag rules live in `src/core/redflags/` and are **sealed by proof-lock**
  (see §9): an agent cannot weaken a safety rule without a maintainer label.

## 4. Deterministic core ("scripts do the maths")

Each module is a pure function with a published reference and a test against
reference data.

| Module | Does | Reference / validation |
|---|---|---|
| `dsp/filters` | Band-pass, notch (50/60 Hz), baseline wander removal | Standard IIR designs; unit tests with synthetic signals |
| `dsp/qrs` | R-peak detection | Pan–Tompkins [PanTompkins1985]; CI test on MIT-BIH records [Moody2001] via PhysioNet [Goldberger2000] with sensitivity/PPV floors |
| `dsp/match`, `io/wfdb` | Beat-by-beat scoring (150 ms window); reading WFDB headers, format-212 signals and MIT annotations | Sealed with `scripts/mitdb.ts`, `validation/qrs-floors.json` and the `QRS validation` workflow by the proof lock, so the floors can only change with the `allow-harness-change` label |
| `dsp/ppg` | Pulse peaks, perfusion index | [Allen2007]; cross-checked with NeuroKit2 outputs [Makowski2021] as a dev-time oracle |
| `measures/hrv` | RMSSD, SDNN, pNN50, LF and HF power from 5-min segments; artefact and ectopic removal (never interpolation); personal 7-day rolling baseline of ln RMSSD | [TaskForce1996, Shaffer2017]; baseline [Plews2013]; physio's own cleaning thresholds are listed in `src/core/measures/hrv.ts` |
| `checkin` | The daily check-in (ConOps S2): session context (MS-8), a 5-minute strap recording, and today's resting HR and RMSSD described as within, above or below the previous 7 days | Baseline [Plews2013]; no cut-off for meaningful change is claimed (MS-7) |
| `calibration/loadcell` | Two- or multi-point calibration with known masses; linearity, creep and drift checks; temperature note | HX711 datasheet; test masses traceable to a kitchen scale check |
| `measures/force` | Peak force, rate of force development, impulse; critical-force fit from a 4-min all-out test (mean of last 6 contractions) | [Giles2021, Balas2024] |
| `rig/statics` | Strap rig: whole-body centre of mass from support reactions, segment mass from the shift when a segment moves, passive stiffness from torque against angle; first-order error budget | Reaction-board method [Pataky2003] |
| `measures/grip` | Best of 3 per hand, CV, asymmetry; norm lookup | [Roberts2011, Leong2015] |
| `quality/sqi` | Signal-quality index per ECG or PPG recording (clipping, flat line, noise, baseline movement, beat plausibility); every measure carries `quality ∈ [0,1]`, and measures below 0.5 are withheld | The limits are physio's own, tuned on synthetic signals and listed in the file; no source in the evidence store yet. Validation against reference recordings is #42 |
| `stats/sdc` | Smallest detectable change from SEM (E7) | Reliability papers per measure |
| `stats/nof1` | A-B-A analysis, effect size with interval, autocorrelation-aware | [Kravitz2014] |
| `questionnaires/*` | Scoring for WHO-5, PHQ-9, GAD-7, PSQI | Original instruments |
| `redflags/*` | Fixed rules → fixed messages | Each rule cites its source and has tests |
| `safety/isolation` | Refuses electrode channels (ECG, EDA) over USB unless the hub declares a USB isolator, and from any hub declaring no isolation (DV-6) | Patient isolation as in IEC 60601-1 [IEC60601]; build guide §2.3 |

## 5. Playbooks

A playbook maps measures to statements. It
is the LLM's "script" for interpretation (example in
[evidence standard §3](evidence-standard.md#3-how-a-playbook-uses-it)). The
engine is deterministic: given measures and a playbook version, it returns
the same **findings**, each with `{ statement, cite[], certainty, kind:
association|causal|screening, caveats[] }`.

Playbooks are JSON files in [`playbooks/`](../playbooks/README.md), checked
against [`evidence/schemas/playbook.schema.json`](../evidence/schemas/playbook.schema.json)
(JSON rather than YAML, so no parser dependency). A rule's condition is
data, `{ fact, op, value }` or `all`/`any` of those, never an expression
evaluated as code. The engine (`src/core/playbooks/engine.ts`) works out
the facts: the measure's `value` and `quality`, `z` and `percentile`
against the playbook's normative group, `context.<name>`, and
`<measure>.value` for other measures. A finding that compares with a norm
taken on another instrument carries the playbook's E5 caveat automatically
(EV-6). `npm test` fails a playbook whose rules cite a key that is not in
the evidence store (EV-2).

Playbooks planned for v1: `baseline`, `grip-strength`, `resting-hr-hrv`,
`daily-readiness` (personal baseline trends), `climbing-finger-strength`,
`function-tests`, `wellbeing-screen`, `nof1-breathing`.

## 6. The LLM's role and contract

The LLM works in three tiers, always in this order:

1. **Tool use (deterministic).** It never computes a number itself. It calls
   tools: `list_sessions`, `get_measures`, `run_pipeline`, `run_playbook`,
   `get_findings`, `diagnose`, `search_evidence`, `get_reference`,
   `get_protocol`, `plan_nof1`, `check_red_flags`.
2. **Playbook interpretation.** It explains the playbook's findings in plain
   language, can combine findings across playbooks, and keeps each finding's
   citations and certainty.
3. **Exploratory reasoning.** Only when no playbook covers the pattern. The
   output is marked *Exploratory*, carries no certainty grade, names the
   evidence it would need, and proposes a measurement or a referral.

Guards, enforced in code rather than in the prompt:

- **Citation filter:** after generation, every citation key is checked
  against the evidence store; unknown keys are removed and the statement is
  marked uncited (E9).
- **Number filter:** every number in the LLM's text that claims to be a
  measurement must match a measure ID returned by a tool (tolerant to
  rounding); otherwise it is flagged.
- **Red flags first:** the red-flag check runs before the LLM is called; its
  result is injected and shown verbatim, and the LLM's text is shown beneath
  it, never instead of it.
- **Diagnosis rules:** diagnoses are named, ranked and probability-weighted
  by the deterministic engine (`diagnose` tool); a measure from unvalidated
  hardware cannot move a probability; prescription treatments appear only as
  options to discuss with a clinician; nothing advises against seeking care
  (see [safety](safety-and-regulatory.md#4-how-physio-diagnoses-safely-without-certification)).

What the LLM needs from the data, which is why the data model in §7 is shaped
as it is: units, the measurement context (posture, time of day, fasting,
caffeine, exercise in the last 24 h), signal quality, the instrument and its
calibration, the person's own history, and the uncertainty of each value. A
resting HR of 72 without posture, quality and history is close to useless for
reasoning.

### Two ways to run the LLM

- **In the app** (`src/assistant/`): provider adapters following the
  latex-emulator pattern (Anthropic, OpenRouter, Gemini, local llama.cpp
  server), keys kept per session or in the browser's password manager, never
  in `localStorage`. With a local model the whole loop is offline.
- **From Claude Desktop / Claude Code**: `node scripts/physio.ts mcp` serves
  the same tools over MCP (stdio) against the exported vault folder. Boba's
  own CLI already has an `mcp` command to build on.

Data minimisation: by default only derived measures, findings and context go
to a cloud model, never raw waveforms or free-text history; the user can
widen this per session, and every send is logged locally.

## 7. Data model

All records are JSON with a `schemaVersion`, an ID (ULID), and timestamps in
ISO 8601 with offset. Raw signals are stored as columnar binary in OPFS and
exported as CSV and EDF+ for interoperability.

```
Person        id, birthYear, sex, heightCm, handedness, notes(private)
Device        id, kind, firmware, manifest{channels[], fs, units, sensorIds}
Calibration   id, deviceId, channel, method, points[{ref, raw}], fit{gain, offset, r2},
              performedAt, expiresAt, ambientTempC
Session       id, personId, protocolId@version, startedAt,
              context{posture, fasting, caffeineH, alcohol24h, exercise24h, sleepH, illness}
Recording     id, sessionId, deviceId, channel, fs, unit, calibrationId,
              samplesRef, startedAt, durationS, quality
Measure       id, sessionId, key (e.g. hrv.rmssd_ms), value, unit, ci?,
              quality, provenance{algorithm, version, codeHash, recordingIds[], calibrationId}
Response      id, sessionId, instrument (phq9@1), items[], score, subscales
Finding       id, measureIds[], playbook@version, rule, statement, cite[],
              certainty, kind, caveats[]
RedFlag       id, sessionId, rule@version, triggeredBy[], messageId, acknowledgedAt
Assessment    id, sessionId, model, tier(playbook|exploratory), text,
              findingIds[], citations[], strippedCitations[], sentPayloadHash
Reference     key, doi?, pmid?, url?, citation, checkedAt, status
EvidenceEntry id, subject, claim, cite[], design, certainty, population, notes
Intervention  id, name, tradition, evidenceIds[], status
Trial (n-of-1) id, interventionId, design(ABA), outcomeKey, phases[], preregisteredAt, result
```

The vault folder is the unit of backup and sharing: plain files a person can
read, diff and keep in git (privately) if they want.

As built (#25): records are `{ schemaVersion, id, kind, createdAt, data }`
in IndexedDB (`src/storage/records.ts`), and samples are float32 files in
OPFS (IndexedDB where OPFS is missing). Calibrations, screening and
check-ins keep their earlier stores and are exported as records with a ULID
derived from their own time and content, so re-importing them changes
nothing. The **Data** page downloads the vault as a zip, writes it to a
folder with the File System Access API where available, and imports a zip
or a folder; importing adds new records and never overwrites one that
differs. The vault (`src/core/vault/vault.ts`) has a README with the
uncertified-tool notice, `manifest.json`, `records/<kind>/<id>.json`, and
`signals/<id>.csv` and `.edf` (EDF+C, checked with EDFlib). The clinician
export adds a summary of red flags and findings with citations,
`measures.csv` with algorithm versions, calibrations, algorithms and full
references.

Lab results and clinician notes (#43) are records of kind `labresult` and
`clinicalnote`, entered on the **Results** page. A lab result keeps the
value, unit and reference range exactly as the report prints them, with the
date taken and its source; `src/core/labs/labs.ts` converts to SI units for
tools (molecular-weight factors, and the NGSP–IFCC master equation for HbA1c
[NGSP-IFCC]) and flags a value only against the report's own range, never
one physio supplies. Like every record they stay on the device, inside the
optional encryption.

Measures also export as observations for GSSK Studio (#75,
`src/core/export/gssk.ts`): a CSV with model time in the first column (days
from a stated origin, or seconds) and one column per measure, headed by the
measure id so the studio can match it to a node; empty cells for missing days,
never filled in; quality-1 values only unless asked, then with a quality
column per series. A sidecar JSON gives each column's unit, algorithm ids and
versions, recording and calibration ids (MS-3). The check-in page exports
resting heart rate and RMSSD; other pages join as their measures become
records.

## 8. Privacy and security

- Local-first: no backend, no account, no telemetry. Network only for a
  user-chosen LLM provider, and optionally for checking a reference.
- Optional encryption at rest (WebCrypto, AES-GCM with a passphrase-derived
  key) for the IndexedDB store and the vault export. As built (#26): the key
  comes from PBKDF2-SHA-256 with 600,000 iterations and a random salt, is
  not extractable and lives only in the tab's memory, so a reload locks the
  data. Every value in the data stores and every OPFS sample file is sealed
  with its own IV and bound to its store and key; only the key field (and a
  record's kind) stays readable. A key check tells a wrong passphrase before
  anything is touched; reads accept sealed and plain values, so an
  interrupted switch on or off loses nothing. A vault download can be sealed
  with a passphrase too (`.zip.sealed`). A forgotten passphrase cannot be
  recovered.
- Content Security Policy as in Boba; device permissions requested only on a
  user gesture (the browser requires this for Web Serial/Bluetooth anyway).
- An outbound log: what was sent, to which provider, when, with a hash.
- Health data never goes into GitHub issues, test fixtures or logs; fixtures
  use synthetic or public (PhysioNet) data.

## 9. Repository governance with agentic-uplift

- `.github/workflows/uplift.yml`: the audit (Option B in agentic-uplift's
  README) from day one; the Pages cockpit and resolve gate once there is
  code.
- `uplift.config.json` + `proof-lock.json` seal: the CI workflow, the
  red-flag rules and their tests, the citation checker, the playbook schema,
  and the reference-dataset tests (QRS on MIT-BIH and so on). An agent can add
  tests freely; changing or deleting one needs a maintainer's
  `allow-test-change` label.
- `AGENTS.md` carries the evidence rules (E1–E9) so coding agents follow them
  when writing playbooks.

## 10. Repository layout (target)

```
firmware/hub/            ESP32-S3 ESP-IDF firmware: manifest, framing, sensors
hardware/                wiring diagrams, rig drawings (load-cell handle, hangboard)
evidence/                references.json, register.json (data, CI-checked)
playbooks/               *.yaml + schema
template-derived app:
  index.html, public/    manifest, sw.js
  src/boba/              vendored Boba core (router, store, base component)
  src/core/              pure: dsp, calibration, measures, quality, stats,
                         redflags, playbook engine, evidence, tools
  src/device/            Web Serial, Web Bluetooth, protocol decoder
  src/storage/           IndexedDB, OPFS, vault import/export
  src/assistant/         providers, tool loop, citation/number filters
  src/components/        capture, protocols, charts, reports, chat
  src/workers/           core in a worker
scripts/physio.ts        CLI: verify, report, mcp
e2e/                     Playwright, with a simulated serial device
docs/                    this proposal, ADRs
```

## 11. Delivery plan

| Milestone | Scope | Exit check |
|---|---|---|
| M0 | Scaffold from Boba; agentic-uplift audit; evidence store + DOI checker in CI | CI green, all ◐ references resolved or removed |
| M1 | Load-cell hub: firmware, Web Serial, calibration wizard, grip + finger force, critical force | Calibration linearity test; force pipeline unit tests |
| M2 | ECG/PPG: AD8232 + MAX30102, QRS, HRV, quality index, daily check-in | MIT-BIH sensitivity/PPV floors in CI |
| M3 | Playbook engine, baseline + grip + HRV playbooks, red flags, report export | Red-flag rule tests sealed by proof-lock |
| M4 | LLM: in-app assistant + `physio mcp`, citation and number filters | Tests that fabricated citations are stripped |
| M5 | n-of-1 trials, questionnaires, function tests | Simulation tests of the n-of-1 analysis |
| M6 | Optional modules: validated BLE BP cuff, temperature, EDA, IMU balance; spirometry research track | Each module ships with its evidence entries |
