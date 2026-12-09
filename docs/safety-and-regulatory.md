# Safety, ethics and regulatory position

*This is a design position, not legal advice. Before physio is given, sold
or published as a working diagnostic tool, get regulatory advice for each
jurisdiction it will reach.*

## 1. Position

physio's purpose is to **diagnose, treat and prevent disease and injury, and
to improve fitness and well-being**, for the person who builds it and uses it
on themselves. That is a medical purpose, and the design says so rather than
hiding behind a wellness label.

Regulation follows from that purpose, so the position has two parts:

1. **Personal use (the default).** A maker builds physio from the open
   designs and uses it on themselves. physio is then a **self-built,
   uncertified diagnostic tool**: not cleared, approved or CE-marked, and it
   says so plainly. Its safety comes from the engineering in this repository
   (evidence grading, measured accuracy, deterministic red flags, sealed
   tests) and from routing anything serious to a clinician, not from a
   regulator's review.
2. **Supply to others** (selling it, handing a built kit or a hosted app to
   other people, or publishing a ready-to-use release whose stated purpose is
   diagnosis). Then physio is very likely a regulated medical device and the
   publisher its manufacturer. This is a separate decision with its own
   obligations (§3), not something to drift into.

## 2. What the rules say

All three regimes define a medical device by its **intended purpose**, and
diagnosis, prevention, monitoring and treatment of disease or injury are
medical purposes, so physio meets the definition. What differs is when the
obligations apply.

- **European Union.** A device is regulated when it is *made available on
  the market*: supplied "in the course of a commercial activity, whether in
  return for payment or free of charge" [EU-MDR]. Under Annex VIII Rule 11,
  software that informs diagnostic or therapeutic decisions is class IIa or
  higher, and software that monitors physiological processes is class IIa
  (IIb for vital parameters whose variation could cause immediate danger)
  [EU-MDR]. Free distribution does not by itself avoid manufacturer status
  [Johner-OSS].
- **Self-built systems in practice.** The closest precedent is open-source
  automated insulin delivery (OpenAPS, AndroidAPS, Loop): people build and
  run uncertified systems on themselves from openly published code. A German
  legal review found building such a system for oneself is not a criminal
  offence, while building systems for *other* patients can be prosecuted
  under medical device law and product liability law [Oliver2019]. The US
  FDA has warned patients against unauthorised DIY systems after an adverse
  event [FDA2019DIY]. We found no regulator statement that explicitly
  permits or prohibits personal, non-commercial use of a self-built
  diagnostic tool; treat that as an open question, not a safe harbour.
- **United States.** FDA's general-wellness policy [FDA2026] covers products
  whose intended use is wellness only and that do not name diseases or
  diagnostic thresholds. physio's intended use is diagnostic, so that policy
  does **not** apply to it. It matters in one case only: a deliberately
  wellness-only build for distribution (§3, option B).
- **Australia.** The TGA regulates software that diagnoses or treats; the
  exclusions for consumer health and wellness software apply only if every
  function meets them [TGA-SaMD], which a diagnostic physio would not.

## 3. If physio is ever supplied to others

The repository is public. Publishing source code and build guides for others
to build and use on themselves is the OpenAPS model; making a ready-to-use
release, a hosted app or a kit available to others is supply. Before any of
the latter, choose one:

| Option | What it means |
|---|---|
| A. Regulated device | Manufacturer obligations: quality system (ISO 13485), risk management (ISO 14971), software life cycle (IEC 62304), clinical evaluation, technical documentation, and conformity assessment or FDA/TGA clearance in each market. |
| B. Wellness-only distribution | A separate build with the diagnostic functions removed, meeting the general-wellness and excluded-software conditions [FDA2026, TGA-SaMD]. |
| C. Source and designs only | No builds, kits or hosted service; the README, the app and every export state that physio is an uncertified, self-built tool and that each builder is responsible for their own use. Get advice on whether this suffices where you are. |

The architecture keeps option A open: provenance on every number, versioned
algorithms, sealed tests and a measured-accuracy record per test are the raw
material of a technical file.

## 4. How physio diagnoses safely without certification

| Goal | physio does |
|---|---|
| Diagnose | Gives a **ranked differential**: named conditions with a pre-test probability from the literature, the evidence for and against from the person's own data, and a post-test probability computed deterministically from published sensitivity, specificity or likelihood ratios [Deeks2004]. Each diagnosis carries its certainty and says which confirmatory test (usually clinical) would settle it. |
| Use our sensors for diagnosis | Only where the accuracy of **our** hardware and algorithm has been measured against a reference (a public dataset, a validated device, or a published validation of the same design). Until then a measure can raise a hypothesis or a red flag but cannot move a probability (E5, E10). |
| Detect danger | Deterministic **red flags** (§5) fire before and independently of the LLM, name the concern, and say how urgently to get care. They are never softened by the LLM. |
| Treat | Recommends evidence-graded treatments. Self-administered ones (exercise, sleep, breathing, diet, load management, rehabilitation protocols) are planned and measured with n-of-1 trials. Treatments that need a prescription or a procedure are presented with their evidence as **options to discuss with a clinician**, never started, stopped or dosed by the app. |
| Prevent | Tracks prognostic markers (fitness, strength, resting HR, waist-to-height ratio) and the interventions with the best evidence for changing them, honest about association versus causation (E4). |
| Fitness and injury | Training-load, recovery and strength-asymmetry tracking with protocol-specific measurement error (e.g. critical force [Balas2024]); injury suspicions are triaged like any other diagnosis, with red flags for urgent ones. |

What stays true however capable the system becomes:

- It never tells someone not to seek care, and never tells them to stop or
  change a prescribed treatment.
- Every diagnosis states its uncertainty; "not enough evidence to say" is a
  valid and frequent answer.
- A clinician can check everything: the export carries raw data, algorithm
  versions, calibrations, accuracy records and references.

## 5. Red flags (initial set, to be reviewed by a clinician)

Each rule is deterministic, versioned, tested and sealed by proof-lock. The
message wording is fixed text, reviewed by a clinician before the rule is
relied on.

| Trigger | Action |
|---|---|
| Questionnaire: chest pain or pressure, fainting, sudden weakness or numbness, severe shortness of breath | Stop the session; advise emergency services |
| PHQ-9 item 9 > 0 (thoughts of self-harm) | Show crisis resources immediately, before anything else [Kroenke2001] |
| Resting HR persistently < 40 or > 120 bpm with good signal quality on repeat | Advise prompt clinical review |
| SpO₂ < 92% on repeat with good signal (knowing the sensor's bias [Sjoding2020]) | Advise clinical review; never use a normal SpO₂ to reassure |
| Irregular rhythm detected on good-quality ECG | Advise prompt clinical review with an ECG; name the possibility (e.g. atrial fibrillation) with its uncertainty, since screening tools give false positives [Perez2019] |
| BP from a validated cuff in a crisis range per the current guideline | Advise urgent care per that guideline |
| New marked one-sided weakness compared with the last session | Advise urgent assessment |
| Exercise test stop criteria (chest pain, dizziness) | Stop the protocol |

The rules live in [`src/core/safety/red-flags/`](../src/core/safety/red-flags/),
one file per rule with its own test, all listed as harness paths in
`uplift.config.json` so proof-lock seals them (#23). `evaluateRedFlags`
returns the flags most urgent first, with crisis resources always first, and
runs before any LLM call (LM-5). "On repeat" means at least two readings,
every one at or above the quality below which the app withholds a measure
(`QUALITY_THRESHOLD`, 0.5) and every one beyond the limit. Every flag carries
`review: 'pending-clinician-review'` until a clinician has reviewed its
message (SF-5).

Not yet implemented, because their thresholds need a source first: the
**blood-pressure crisis** rule (the current guideline's crisis range must be
added to the evidence store and verified) and **new one-sided weakness**
(no cited limit for a "marked" change between sessions yet).

Before any exertion protocol (critical force, fitness test), a
pre-participation screen runs (#27). It has two parts:

- **The PAR-Q+** [Warburton2011, PARQplus2024], completed on the official
  form, with its outcome recorded in the app. Its terms require the entire
  questionnaire with no changes, so physio links to it instead of
  reproducing or adapting it. A clearance lasts at most 12 months and ends if
  health changes; a YES without follow-up clearance blocks exertion tests.
- **A check before each session**, physio's own fixed questions: the
  red-flag symptoms in §5 (stop, with emergency advice), a temporary illness
  (wait until better) and a change in health since the PAR-Q+ (screen
  again). Its wording is to be reviewed by a clinician like the other red
  flags.

## 6. Ethics

- The user owns the data; nothing leaves the device without consent.
- The app shows the strength of evidence, including "no evidence", so it
  does not trade on false certainty.
- Uncertainty and measurement error are shown with every number.
- The LLM may not discourage someone from seeking care, or from continuing
  prescribed treatment.
- Equity: known biases (pulse oximetry and skin tone [Sjoding2020]; norms
  derived from specific populations [Leong2015]) are displayed where they
  apply.
