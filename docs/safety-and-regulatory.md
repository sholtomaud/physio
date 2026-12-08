# Safety, ethics and regulatory position

*This is a design position, not legal advice. Before any public release, get
regulatory advice for each jurisdiction where it will be distributed.*

## 1. Position

physio is a **personal, educational, general-wellness tool for makers**. It
is not a medical device, does not diagnose, treat or prevent disease, and
says so on first run, on every report and in exports.

## 2. Why this matters for the design

- **United States.** FDA's revised *General Wellness: Policy for Low Risk
  Devices* (6 Jan 2026) [FDA2026] lets non-invasive products that estimate
  physiological parameters (now including blood pressure) stay outside device
  regulation if their intended use is wellness only. Products fall outside the
  policy if they name diseases, conditions or diagnostic thresholds, call
  values abnormal, prompt clinical action, claim "medical grade", or present
  unvalidated values that mimic clinical ones. A notification that a
  professional evaluation may help is allowed, without naming conditions.
- **Australia.** The TGA regulates software that diagnoses or treats.
  Consumer general health and wellness software, behavioural-change software
  and digital mental-health tools are excluded, but only if every function of
  the product meets the exclusion [TGA-SaMD].
- **European Union.** Under MDR Rule 11, software intended to provide
  information for diagnostic or therapeutic decisions is at least class IIa,
  and software intended to monitor physiological processes is class IIa (IIb
  for vital parameters whose variation could cause immediate danger)
  [EU-MDR]. The intended purpose decides: physio must not be presented as
  monitoring a person's physiology for medical purposes.

These rules pull against the brief's word "diagnose". The design resolves it
like this:

| Brief says | physio does |
|---|---|
| Diagnose health status | Gives evidence-graded **assessments** of fitness, strength, recovery, well-being and their known associations, with citations |
| Detect problems | Runs deterministic **red-flag** rules that say "see a clinician" with urgency guidance, without naming a disease |
| Recommend remediation | Recommends **wellness interventions** from the evidence register (exercise, sleep, breathing, diet patterns) and n-of-1 trials; never medication, dosing or stopping treatment |
| Use medical sensors | Uses hobby sensors as **learning and trend instruments**; a validated cuff for BP; no "medical grade" claims |

If a future version is to make clinical claims, that is a different product
with a quality system (ISO 13485), risk management (ISO 14971), software life
cycle (IEC 62304) and clinical validation. The architecture keeps that door
open (provenance, versioned algorithms, sealed tests) but this proposal does
not walk through it.

## 3. Red flags (initial set, to be reviewed by a clinician)

Each rule is deterministic, versioned, tested and sealed by proof-lock. The
message wording is fixed text, reviewed by a clinician before release.

| Trigger | Action |
|---|---|
| Questionnaire: chest pain or pressure, fainting, sudden weakness or numbness, severe shortness of breath | Stop the session; advise emergency services |
| PHQ-9 item 9 > 0 (thoughts of self-harm) | Show crisis resources immediately, before anything else [Kroenke2001] |
| Resting HR persistently < 40 or > 120 bpm with good signal quality on repeat | Advise prompt clinical review |
| SpO₂ < 92% on repeat with good signal (knowing the sensor's bias [Sjoding2020]) | Advise clinical review; never use a normal SpO₂ to reassure |
| Irregular rhythm detected on good-quality ECG | Advise clinical review; no rhythm label [Perez2019] |
| BP from a validated cuff in a crisis range per the current guideline | Advise urgent care per that guideline |
| New marked one-sided weakness compared with the last session | Advise urgent assessment |
| Exercise test stop criteria (chest pain, dizziness) | Stop the protocol |

Before any exertion protocol (critical force, fitness test), a
pre-participation screen runs (questions modelled on PAR-Q+; reference to be
added to the register before M3).

## 4. Ethics

- The user owns the data; nothing leaves the device without consent.
- The app shows the strength of evidence, including "no evidence", so it
  does not trade on false certainty.
- Uncertainty and measurement error are shown with every number.
- The LLM may not discourage someone from seeking care, or from continuing
  prescribed treatment.
- Equity: known biases (pulse oximetry and skin tone [Sjoding2020]; norms
  derived from specific populations [Leong2015]) are displayed where they
  apply.
