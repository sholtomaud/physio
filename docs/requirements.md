# Requirements

"Shall" is mandatory for v1; "should" is desirable. Each requirement names
how it will be verified (T = automated test, I = inspection, D =
demonstration). IDs are stable; retire rather than renumber.

## Platform and offline (PL)

| ID | Requirement | Verify |
|---|---|---|
| PL-1 | The app shall be a Boba PWA, installable, and fully usable offline after first load except for cloud LLM calls. | T (e2e offline reload) |
| PL-2 | Chromium desktop (Chrome/Edge) shall be the reference browser; other browsers shall still open reports and questionnaires. | T |
| PL-3 | All signal processing, scoring, playbooks and red flags shall run with no network. | T |
| PL-4 | The pure core shall run unchanged in a Web Worker and under `node --test`. | T (arch check) |
| PL-5 | Unit tests and the CLI shall run on Node's native TypeScript type stripping with no compile step. | T |

## Devices and acquisition (DV)

| ID | Requirement | Verify |
|---|---|---|
| DV-1 | The app shall connect to a sensor hub over Web Serial and over Web Bluetooth using one protocol. | T (simulator), D |
| DV-2 | On connect, the app shall read and validate the hub's manifest (channels, units, sample rates, firmware, calibration IDs, isolation). | T |
| DV-3 | Dropped, duplicated or corrupted packets shall be detected and recorded as data-quality events, never interpolated silently. | T |
| DV-4 | The app shall read the standard BLE Heart Rate (0x180D, including RR intervals) and Blood Pressure (0x1810) services. | T (mock GATT), D |
| DV-5 | The app should import recordings from files (CSV, EDF+) so data from other open devices can be used. | T |
| DV-6 | ECG/EDA streaming over USB shall be refused unless the manifest declares an isolator, and the build guide shall explain why. | T, I |

## Calibration and measurement (MS)

| ID | Requirement | Verify |
|---|---|---|
| MS-1 | Load cells shall be calibrated with ≥ 2 known masses; calibration shall be rejected if r² < 0.999 or residuals > 0.5% FS. | T |
| MS-2 | Each calibration shall be stored with method, points, fit, date, temperature and expiry; measures shall reference it. | T |
| MS-3 | Every derived measure shall carry value, unit, quality ∈ [0,1], and provenance (algorithm ID, version, code hash, recording IDs, calibration ID). | T |
| MS-4 | QRS detection shall meet sensitivity and PPV floors on the MIT-BIH Arrhythmia Database, set in M2 and only ever raised. | T (CI) |
| MS-5 | HRV shall follow the Task Force standards for segment length and artefact handling. | T, I |
| MS-6 | Critical force shall be computed per the published 4-min all-out protocol. | T |
| MS-7 | Each measure with published reliability shall expose its smallest detectable change; changes below it shall be reported as "no detectable change". | T |
| MS-8 | Measures shall record session context (posture, fasting, caffeine, alcohol, exercise, sleep, illness). | T |

## Evidence (EV)

| ID | Requirement | Verify |
|---|---|---|
| EV-1 | The evidence store (references and register) shall be versioned data in the repo, schema-validated. | T |
| EV-2 | Every playbook rule shall cite ≥ 1 reference key; CI shall fail a playbook with an uncited rule. | T |
| EV-3 | Each finding shall carry a certainty grade and a kind (association, causal, screening). | T |
| EV-4 | CI shall resolve every DOI and check title and year against the stored entry; a mismatch fails the build. | T |
| EV-5 | The register shall record "evaluated, not supported" outcomes with their citations. | I |
| EV-6 | A measure shall not be compared with a norm derived on a different instrument without showing the E5 caveat. | T |

## LLM (LM)

| ID | Requirement | Verify |
|---|---|---|
| LM-1 | The LLM shall obtain every number through tools; tools shall be defined once and served both in-app and over MCP. | T |
| LM-2 | Citation keys in LLM output that are not in the store shall be stripped and the statement marked uncited. | T |
| LM-3 | Numbers in LLM output that claim to be measurements shall be matched to returned measures; unmatched numbers shall be flagged. | T |
| LM-4 | Output not backed by a playbook shall be labelled *Exploratory*. | T |
| LM-5 | Red-flag results shall be computed before the LLM call and shown above the LLM output, verbatim. | T |
| LM-6 | Providers shall include at least Anthropic and one local, offline model server. | T, D |
| LM-7 | By default only derived measures, findings and context shall be sent to a cloud model; every send shall be logged locally with a hash. | T |
| LM-8 | API keys shall be kept for the session, or in the browser's password manager or an encrypted local vault if the user chooses; never in `localStorage`. | T, I |

## Safety (SF)

| ID | Requirement | Verify |
|---|---|---|
| SF-1 | Red-flag rules shall be deterministic, versioned, unit-tested and sealed by proof-lock. | T |
| SF-2 | A notice that physio is a self-built, uncertified diagnostic tool whose diagnoses are evidence-graded hypotheses shall appear on first run, on every page, every report and every export. | T |
| SF-3 | Output shall never advise against seeking care or advise starting, stopping or dosing a prescription treatment; prescription and procedural treatments appear only as options to discuss with a clinician. | T (output lint) |
| SF-4 | Exertion protocols shall be preceded by a pre-participation screen. | T |
| SF-5 | Red-flag message text shall be reviewed by a clinician before release. | I |

## Data and privacy (DP)

| ID | Requirement | Verify |
|---|---|---|
| DP-1 | No backend, account or telemetry. | I, T (no network in e2e) |
| DP-2 | Data shall be stored locally (IndexedDB/OPFS) and exportable as a readable vault folder (JSON + CSV/EDF+). | T |
| DP-3 | Optional encryption at rest with a passphrase-derived key. | T |
| DP-4 | Test fixtures shall use synthetic or public data only. | I |
| DP-5 | A clinician export shall include raw data, algorithm versions, calibrations and references. | T |

## Diagnosis (DX)

| ID | Requirement | Verify |
|---|---|---|
| DX-1 | A diagnosis shall be a ranked differential; each entry carries a pre-test probability with its source, the findings for and against, a post-test probability, a certainty grade and the confirmatory test that would settle it. | T |
| DX-2 | Post-test probabilities shall be computed deterministically from published sensitivity/specificity or likelihood ratios; the LLM shall not produce a probability itself. | T |
| DX-3 | A measure from physio's own hardware shall move a probability only if its accuracy against a reference has been measured and recorded (E10); otherwise it may only raise a hypothesis or a red flag. | T |
| DX-4 | Where the evidence cannot separate the candidates, the output shall say so and name the test that would. | T |
| DX-5 | Every diagnosis shall show its uncertainty and the date and version of the evidence it used. | T |

## Interventions and n-of-1 (NF)

| ID | Requirement | Verify |
|---|---|---|
| NF-1 | An n-of-1 trial shall fix its outcome, phases and analysis before the first phase starts. | T |
| NF-2 | Results shall report effect size with an interval; the LLM may not state an effect the analysis does not show. | T |

## Governance (GV)

| ID | Requirement | Verify |
|---|---|---|
| GV-1 | The repo shall run the agentic-uplift audit in CI from M0. | I |
| GV-2 | Proof-lock shall seal the CI workflow, red-flag rules and tests, the citation checker and the reference-dataset tests. | T (proof gate) |
| GV-3 | `AGENTS.md` shall state the evidence rules E1–E9 for coding agents. | I |
