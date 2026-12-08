# Concept of Operations (ConOps)

Status: proposal, 8 Dec 2026. Companion documents: [requirements](requirements.md),
[architecture](architecture.md), [hardware BOM](hardware-bom.md),
[evidence standard](evidence-standard.md), [prior art](prior-art.md),
[safety and regulation](safety-and-regulatory.md), [references](references.md).

## 1. Purpose

**physio** is an offline-first, maker-built personal health lab. A person
measures their own body with cheap, open hardware (Arduino/ESP32-class sensors),
answers validated questionnaires, and hands the results to an LLM that
interprets them **only through cited, empirical evidence**. Its purpose is to
**diagnose, treat and prevent disease and injury, and to improve fitness and
well-being**. The LLM proposes diagnoses with their probabilities, recommends
what to measure next and what to change, and escalates to a clinician when a
red flag appears.

It is built for the person who wants to learn how their body works, to own
their data, and not to be locked into Apple, Garmin or a medical-device vendor.

It is a **self-built, uncertified diagnostic tool** for use by the maker on
themselves; it is not cleared, approved or CE-marked (see
[safety and regulation](safety-and-regulatory.md) for what that means and
what changes if it is ever supplied to others). A diagnosis in physio is a
**ranked differential with probabilities and their evidence**, for example:
"your grip strength is in the lowest age-and-sex tertile; in large cohorts
that is associated with higher all-cause mortality [Leong2015,
CelisMorales2018]. Together with your chair-stand result it raises the
probability of sarcopenia by the EWGSOP2 criteria [CruzJentoft2019]; muscle
mass has not been measured, so this is *probable*, not confirmed. A DXA or
BIA scan would settle it. Here is what is known to improve strength." What
the LLM needs to do this well is set out in [LLM needs](llm-needs.md).

## 2. Why now: what changes when the LLM comes first

Earlier open health hardware (Libelium's e-Health shield [Libelium2012,
BayoMonton2018], BITalino [daSilva2014], HealthyPi [HealthyPi]; reviewed in
[Niezen2016]) solved **acquisition**: cheap sensors, open schematics, a
waveform on a screen. They left **interpretation** to a clinician or to the
user. A waveform with no interpreter is of little use to a layperson, which is
one reason these kits stayed in labs and classrooms.

An LLM can supply the interpreter, but LLMs have known failure modes in
clinical reasoning: they skip guideline steps, are sensitive to the order
information is presented in, and misread numeric results [Hager2024]; and they
fabricate citations [Walters2023]. Conversational diagnostic models can
perform well in controlled studies [Tu2025], which is a reason to design for
the LLM, not a reason to trust it unchecked.

So the design inverts the old kits:

| Old kit | physio |
|---|---|
| Hardware first, software shows a waveform | The *assessment* is the product; hardware exists to feed named, evidence-backed measures |
| Human reads the signal | Deterministic code turns signal into validated numbers; the LLM reads the numbers |
| Interpretation is free text | Interpretation is a **playbook** with cited thresholds; free reasoning is labelled and lower-trust |
| No provenance | Every number carries device, calibration, algorithm version and data quality; every claim carries a citation |

## 3. Users

| User | Needs |
|---|---|
| **Maker-learner** (primary) | Build a sensor, calibrate it, see their own data, understand what it means and how strong the evidence is |
| **Health optimiser** | A baseline, trend tracking, and a short list of the interventions with the best evidence |
| **LLM agent** (Claude or a local model) | Structured, typed, provenance-rich data; deterministic tools it can call; playbooks it must follow; a way to cite |
| **Clinician** (optional, downstream) | An exportable summary with raw data and methods, so they can check rather than trust |
| **Contributor** | Add a sensor driver, an algorithm or a playbook through a PR that CI and the evidence rules check |

## 4. Operational scenarios

### S1. First baseline (about 60 minutes)

1. The user opens the installed app (offline). It shows the **Baseline
   protocol**: questionnaires, anthropometrics, resting vitals, strength,
   balance, and breathing.
2. Questionnaires: WHO-5 [Topp2015], PHQ-9 [Kroenke2001], GAD-7
   [Spitzer2006], PSQI [Buysse1989], plus a medical history and red-flag
   screen. A positive red flag stops the session and shows escalation advice
   (see S6).
3. Anthropometrics typed in: height, weight, waist → waist-to-height ratio
   [Ashwell2012].
4. The user plugs in the ESP32 sensor hub (USB, Web Serial) or pairs it
   (Web Bluetooth). The app reads the hub's **capability manifest** (which
   sensors, firmware version, calibration dates).
5. Resting vitals, seated, 5 minutes: ECG lead I (AD8232) and PPG → resting
   heart rate [Zhang2016] and short-term HRV (RMSSD) [TaskForce1996,
   Shaffer2017]; skin temperature.
6. Grip and finger strength on the load-cell rig: three maximal efforts per
   hand [Roberts2011] → compared to age/sex norms [Leong2015,
   CelisMorales2018]; optional climbing protocols (max hang, critical force
   [Giles2021, Balas2024]).
7. Function: 30-second chair stand [Jones1999], 10-second one-legged stance
   [Araujo2022], sit-to-rise [Brito2014].
8. The deterministic pipeline runs, writes a **Session** with every derived
   measure, its quality score and provenance.
9. The user asks the LLM for an assessment. The LLM calls the tools, applies
   the **Baseline playbook**, and returns a report in which every statement is
   either cited or explicitly marked as reasoning without a citation.

### S2. Daily check-in (3 minutes)

Morning, supine or seated: 1-minute ECG or PPG → RMSSD trend against the
user's own rolling baseline (the athlete-monitoring method of [Plews2013]),
resting HR, temperature, a 2-question mood and sleep check. The playbook
flags sustained deviations from the personal baseline, not single readings.

### S3. Training block (climber)

Weekly critical-force test on the finger rig [Giles2021]; the LLM tracks
max force and critical force, notes the test's measurement error (SEM ≈ 2 kg
in [Balas2024]) and only reports a change larger than that error.

### S4. Intervention trial (n-of-1)

The user picks an intervention from the evidence register, for example
resonance-frequency breathing / HRV biofeedback [Lehrer2020, Zaccaro2018].
The app runs a simple **A-B-A** n-of-1 protocol, with the primary outcome,
the duration and the analysis fixed before it starts, and the deterministic
statistics module reports the effect size with its uncertainty. The LLM may
not claim an effect the statistics do not show.

### S5. Novel pattern

The data fit no playbook (say, an unusual orthostatic heart-rate response on
an active-stand test [Freeman2011]). The LLM may reason freely, but the
output is labelled **"Exploratory, not playbook-backed"**, must list what
evidence it would need, and must suggest the measurement that would resolve
it, or a clinician.

### S6. Red flag

Any of: chest pain with exertion, syncope, a resting HR or SpO₂ outside safe
bounds on repeat measurement, a positive PHQ-9 item 9 (thoughts of self-harm),
an ECG the QRS detector cannot classify with good signal quality. The app
**does not wait for the LLM**: a deterministic rule shows a fixed message with
when and where to seek care. The LLM is told the flag was raised and may not
downplay it.

### S7. Share with a clinician

Export a signed bundle: PDF/HTML summary, raw signals (EDF/CSV), the
algorithm versions and calibration records, and the reference list.

### S8. Offline, no LLM

Everything except the LLM conversation works offline: capture, processing,
playbook thresholds (they are deterministic) and charts. A local model
(llama.cpp-class) can be configured for fully offline interpretation; a cloud
model is used only with per-session consent, and only the derived measures
are sent unless the user chooses otherwise.

## 5. Scope of "holistic"

The brief asks for every paradigm "so long as it works". The rule that
operationalises this is in the [evidence standard](evidence-standard.md):
**a practice is in scope by the strength of its evidence, not its tradition.**

- Interventions from many traditions do have trial evidence and are included,
  for example acupuncture for chronic pain [Vickers2018], tai chi
  [Wang2018], yoga for low back pain [Wieland2022], meditation for anxiety
  and stress [Goyal2014], slow breathing [Zaccaro2018], sauna
  (observational) [Laukkanen2015], Mediterranean diet [Estruch2018].
- Traditional **diagnostic** methods (pulse and tongue diagnosis, Ayurvedic
  prakriti) are not used to assess anyone, because their inter-rater
  agreement is low (mean κ ≈ 0.34 across 21 TCM studies [Jacobson2019];
  similar for Ayurveda [Kurande2013]). A measure that two trained
  practitioners don't agree on cannot feed an assessment.
- Practices whose systematic reviews find no effect beyond placebo
  (homeopathy [NHMRC2015]) or which have no human-health outcome trials
  (biodynamic agriculture as a health intervention; for organic food, see
  [SmithSpangler2012]) are listed as "evaluated, not recommended" with the
  reason, so the user sees that they were considered.
- "Self-healing" is handled as what the evidence supports: natural history,
  regression to the mean, and placebo effects on self-reported outcomes
  [Hrobjartsson2010]. The n-of-1 design (S4) exists so the user can tell
  these apart from a real effect.

## 6. Operating constraints

- Works fully offline after install; no account; data stays on the device.
- Runs on a laptop with Chromium (Chrome, Edge, Brave) as the reference
  browser, because Web Serial and Web Bluetooth are needed (see
  [architecture §2](architecture.md#2-platform-decision)).
- Hardware costs: core kit under about US$100; full kit under about US$300
  (see [BOM](hardware-bom.md)).
- Governed by the agentic-uplift control plane: proof-locked tests and a
  harness agents cannot weaken.

## 7. What success looks like

1. A maker can build the core kit, calibrate it and get a baseline report in
   one afternoon.
2. Every number in a report can be traced back to raw samples, a calibration
   record and an algorithm version; every claim to a reference.
3. The signal-processing algorithms match reference datasets (e.g. QRS
   detection on MIT-BIH [Moody2001]) within declared tolerances, checked in CI.
4. The red-flag rules fire deterministically, with tests for each rule.
5. No report contains a citation that does not resolve.
