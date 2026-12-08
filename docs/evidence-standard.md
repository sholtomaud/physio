# Evidence standard

This is the rule the app, its playbooks, its contributors and its LLM all
follow. It is the answer to "no fuzzy stuff".

## 1. The rules

- **E1. No claim without a citation.** Every threshold, norm, association,
  recommendation and test protocol in a playbook cites at least one entry in
  the evidence store. Free LLM text that cites nothing is labelled
  *Exploratory*.
- **E2. Measures before meaning.** A measure is used only if its **method**
  has published reliability (test-retest ICC, or agreement with a reference
  device) *and* its **interpretation** has published validity (association
  with an outcome, or a validated norm). Both are cited separately.
- **E3. Grade the evidence.** Each claim carries a GRADE-style certainty
  [Guyatt2008]: *high, moderate, low, very low*, plus the study type
  (systematic review/meta-analysis, RCT, cohort, cross-sectional, mechanism,
  expert consensus). Reports show the grade beside the claim.
- **E4. Association is not causation.** Prognostic measures (grip strength,
  fitness, resting HR) are reported as associations from cohort data. The LLM
  may not say a change in the measure *will* change the outcome unless an
  intervention trial shows it.
- **E5. Our sensor is not the study's sensor.** When our hardware differs
  from the instrument a norm was derived on, the report says so and widens
  the uncertainty, or the measure is not compared against that norm until a
  validation study (ours or published) exists. Example: a homemade load-cell
  rig is not a Jamar dynamometer [Roberts2011].
- **E6. Tradition-neutral.** A practice enters by evidence, not by origin.
  The same bar applies to a pharmaceutical claim, a supplement, a yoga
  protocol or an acupuncture protocol.
- **E7. Report change only above measurement error.** A change smaller than
  the measure's smallest detectable change (from its published SEM, or our own
  repeatability data) is reported as "no detectable change".
- **E8. Negative and null findings are shown.** "Evaluated, not supported"
  is a first-class outcome in the register.
- **E9. Citations are machine-checked.** CI resolves every DOI and checks
  the title and year match the stored entry. LLM output may only cite keys
  that exist in the store; any other citation is stripped and flagged. This
  is a direct countermeasure to citation fabrication [Walters2023].

## 2. The evidence register (first cut)

### 2.1 Measures

| Measure | Method (reliability) | Interpretation (validity) | Our hardware | Certainty of interpretation |
|---|---|---|---|---|
| Grip strength | Standardised protocol, 3 trials per hand [Roberts2011] | Lower grip → higher all-cause and CVD mortality, multi-country [Leong2015] and UK Biobank [CelisMorales2018]; sarcopenia cut-offs [CruzJentoft2019]; review [Bohannon2015] | Load cell + HX711 grip handle | Moderate (cohort) |
| Finger max force and critical force (climbers) | 4-min all-out test; ICC 0.96 [Giles2021]; SEM ≈ 2.2 kg [Balas2024] | Performance marker in climbers, not a health outcome | Load cell + HX711 hangboard/pull rig | Low–moderate (performance) |
| Resting heart rate | ECG R-R or PPG | Higher RHR associated with mortality, dose-response [Zhang2016] | AD8232 ECG, MAX30102 PPG | Moderate (cohort meta-analysis) |
| HRV (RMSSD, SDNN, HF) | Standards for recording length and artefacts [TaskForce1996]; norms [Shaffer2017] | Within-person trends for training load [Plews2013]; population thresholds weak | AD8232 ECG (preferred) or PPG | Low for single values; moderate for personal trends |
| Rhythm screen (irregular rhythm) | Single-lead ECG or PPG | PPG smartwatch notification PPV for AF [Perez2019] | AD8232 | Screening only: always escalate, never reassure |
| SpO₂ | Reflectance PPG | Overestimates in darker skin [Sjoding2020]; hobby sensors uncalibrated | MAX30102 | Very low on our hardware: trend and red-flag only, with repeat |
| Blood pressure | Validated cuff per AAMI/ESH/ISO [Stergiou2018] | Guideline thresholds (cite the guideline in force) | **Buy a validated cuff**; do not build one | High (with a validated cuff) |
| Orthostatic response | Active stand, HR/BP at 1–3 min | Consensus definitions [Freeman2011] | ECG + validated cuff | Moderate (consensus) |
| Spirometry (FEV₁, FVC) | ATS/ERS 2019 acceptability and repeatability [Graham2019] | Reference equations per standard | Open pneumotach designs exist [Farre2022]; ours would need validation | Very low until validated: learning only |
| Cardiorespiratory fitness | Treadmill or validated field/step test | Fitness strongly predicts mortality [Kodama2009, Mandsager2018] | HR strap/ECG + protocol | Moderate (cohort) |
| Chair stand (30 s) | [Jones1999] | Lower-body strength in older adults | None (timer) | Moderate |
| One-leg stance 10 s | [Araujo2022] | Inability associated with mortality, ages 51–75 | Optional IMU | Low–moderate (one cohort) |
| Sit-to-rise | [Brito2014] | Associated with mortality | None | Low–moderate (one cohort) |
| Waist-to-height ratio | Tape measure | Cardiometabolic risk screen [Ashwell2012] | None | Moderate |
| Body temperature | Contact sensor (DS18B20/MAX30205) | Population "normal" has drifted [Protsiv2020]: use personal baseline | DS18B20 or MAX30205 | Low (trend use only) |
| Electrodermal activity | Skin conductance [Boucsein2012] | Sympathetic arousal marker; no diagnostic thresholds | GSR module | Very low (learning and biofeedback only) |
| Well-being, depression, anxiety, sleep | WHO-5 [Topp2015], PHQ-9 [Kroenke2001], GAD-7 [Spitzer2006], PSQI [Buysse1989] | Validated screening cut-offs | None (questionnaire) | Moderate–high (screening, not diagnosis) |

### 2.2 Interventions

| Intervention | Tradition | Best evidence | Certainty | Status |
|---|---|---|---|---|
| Aerobic and resistance exercise | Exercise physiology | Fitness and strength associations [Kodama2009, Leong2015] plus trial literature (to add per outcome) | Moderate–high | Recommended (playbook) |
| Mediterranean diet | Nutrition | RCT, CVD events [Estruch2018] | Moderate | Recommended |
| HRV biofeedback / resonance breathing | Psychophysiology | Meta-analysis, small-moderate effects on anxiety, stress, etc. [Lehrer2020] | Low–moderate | Recommended (n-of-1) |
| Slow breathing | Yogic / pranayama roots | Systematic review [Zaccaro2018] | Low | Recommended (n-of-1) |
| Mindfulness meditation | Buddhist roots | Meta-analysis, moderate for anxiety, depression, pain [Goyal2014] | Moderate | Recommended |
| Yoga for chronic low back pain | Indian | Cochrane review [Wieland2022] | Low–moderate | Recommended for that indication |
| Tai chi for fibromyalgia | Chinese | RCT vs aerobic exercise [Wang2018] | Moderate | Recommended for that indication |
| Acupuncture for chronic pain | Chinese | IPD meta-analysis, effect beyond sham but modest [Vickers2018] | Moderate | Refer to a practitioner; not self-administered |
| Sauna bathing | Finnish | Observational cohort [Laukkanen2015] | Low (confounding) | Optional, with contraindications |
| Organic food | Organic movement | No strong evidence of greater nutrition [SmithSpangler2012] | Low | Evaluated, not prioritised |
| Homeopathy | Homeopathic | No reliable evidence of effect for any condition [NHMRC2015] | — | Evaluated, not supported |
| Biodynamic practices | Anthroposophic | No human-health outcome trials found | — | Evaluated, not supported (revisit if evidence appears) |
| TCM pulse/tongue, Ayurvedic prakriti diagnosis | Chinese, Indian | Low inter-rater agreement [Jacobson2019, Kurande2013] | — | Not used for assessment |

The register is data (`evidence/register.json`), not prose; the table above is
its initial content. A PR that changes a grade or adds an entry must cite the
source and pass the DOI check.

## 3. How a playbook uses it

A playbook is a versioned file (see [architecture §5](architecture.md#5-playbooks))
whose every rule names its evidence keys. Example (grip strength):

```yaml
id: grip-strength
version: 1.0.0
measure: grip.max_kg            # derived by scripts/grip.ts
requires:
  quality: ">= 0.8"             # three clean trials, CV < 10%
  instrument_note: E5           # homemade rig ≠ Jamar: show the caveat
norms:
  source: [Leong2015]
  stratify: [sex, age_band, region]
interpretation:
  - when: "percentile < 33"
    say: >-
      Your grip is in the lowest third for your age and sex. In large cohorts,
      lower grip strength is associated with higher all-cause and
      cardiovascular mortality.
    cite: [Leong2015, CelisMorales2018]
    certainty: moderate
    kind: association           # E4: not causal
next_steps:
  - intervention: resistance-training
  - remeasure_after_days: 42
red_flags:
  - when: "asymmetry_pct > 20 and new_since_last"
    action: escalate
    message_id: unilateral-weakness
```
