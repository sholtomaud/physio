# Evidence register

<!-- Generated from evidence/*.json by `npm run evidence:docs`. Do not edit by hand. -->

The measures and interventions physio considers, with their evidence and
certainty, under the rules in [evidence-standard.md](evidence-standard.md).
Source of truth: [`evidence/register.json`](../evidence/register.json).

## Measures

| Measure | Method (reliability) | Interpretation (validity) | Our hardware | Certainty | Gaps |
|---|---|---|---|---|---|
| Grip strength | Standardised protocol, 3 trials per hand [Roberts2011] | Lower grip → higher all-cause and CVD mortality, multi-country and UK Biobank; sarcopenia cut-offs; review [Leong2015, CelisMorales2018, CruzJentoft2019, Bohannon2015] | Load cell + HX711 grip handle | Moderate (cohort) |  |
| Finger max force and critical force (climbers) | 4-min all-out test; ICC 0.96; SEM ≈ 2.2 kg [Giles2021, Balas2024] | Performance marker in climbers, not a health outcome | Load cell + HX711 hangboard/pull rig | Low–moderate (performance) | Interpretation: validity citation to add (E2). |
| Resting heart rate | ECG R-R or PPG | Higher RHR associated with mortality, dose-response [Zhang2016] | AD8232 ECG, MAX30102 PPG | Moderate (cohort meta-analysis) | Method reliability: no citation yet for our measurement method (E2). |
| HRV (RMSSD, SDNN, HF) | Standards for recording length and artefacts; norms [TaskForce1996, Shaffer2017] | Within-person trends for training load; population thresholds weak [Plews2013] | AD8232 ECG (preferred) or PPG | Low for single values; moderate for personal trends |  |
| Rhythm screen (irregular rhythm) | Single-lead ECG or PPG | PPG smartwatch notification PPV for AF [Perez2019] | AD8232 | Screening only: always escalate, never reassure | Method reliability: no citation yet for our measurement method (E2). |
| SpO₂ | Reflectance PPG | Overestimates in darker skin; hobby sensors uncalibrated [Sjoding2020] | MAX30102 | Very low on our hardware: trend and red-flag only, with repeat | Method reliability: no citation yet for our measurement method (E2). |
| Blood pressure | Validated cuff per AAMI/ESH/ISO [Stergiou2018] | Guideline thresholds (cite the guideline in force) | **Buy a validated cuff**; do not build one | High (with a validated cuff) | Interpretation: validity citation to add (E2). |
| Orthostatic response | Active stand, HR/BP at 1–3 min | Consensus definitions [Freeman2011] | ECG + validated cuff | Moderate (consensus) | Method reliability: no citation yet for our measurement method (E2). |
| Spirometry (FEV₁, FVC) | ATS/ERS 2019 acceptability and repeatability [Graham2019] | Reference equations per standard | Open pneumotach designs exist [Farre2022]; ours would need validation | Very low until validated: learning only | Interpretation: validity citation to add (E2). |
| Cardiorespiratory fitness | Treadmill or validated field/step test | Fitness strongly predicts mortality [Kodama2009, Mandsager2018] | HR strap/ECG + protocol | Moderate (cohort) | Method reliability: no citation yet for our measurement method (E2). |
| Chair stand (30 s) | 30-second chair-stand protocol; test-retest reliability reported [Jones1999] | Lower-body strength in community-dwelling older adults [Jones1999] | None (timer) | Moderate |  |
| One-leg stance 10 s | 10-second unsupported one-legged stance | Inability associated with higher all-cause mortality, ages 51–75 [Araujo2022] | Optional IMU | Low–moderate (one cohort) | Method reliability: no citation yet for our measurement method (E2). |
| Sit-to-rise | Sitting-rising test, scored 0–10 | Lower scores associated with all-cause mortality [Brito2014] | None | Low–moderate (one cohort) | Method reliability: no citation yet for our measurement method (E2). |
| Waist-to-height ratio | Tape measure | Cardiometabolic risk screen [Ashwell2012] | None | Moderate | Method reliability: no citation yet for our measurement method (E2). |
| Body temperature | Contact sensor (DS18B20/MAX30205) | Population "normal" has drifted: use personal baseline [Protsiv2020] | DS18B20 or MAX30205 | Low (trend use only) | Method reliability: no citation yet for our measurement method (E2). |
| Electrodermal activity | Skin conductance [Boucsein2012] | Sympathetic arousal marker; no diagnostic thresholds | GSR module | Very low (learning and biofeedback only) | Interpretation: validity citation to add (E2). |
| Well-being, depression, anxiety, sleep | WHO-5, PHQ-9, GAD-7, PSQI [Topp2015, Kroenke2001, Spitzer2006, Buysse1989] | Validated screening cut-offs | None (questionnaire) | Moderate–high (screening, not diagnosis) | Interpretation: validity citation to add (E2). |

## Interventions

| Intervention | Tradition | Best evidence | Certainty | Status |
|---|---|---|---|---|
| Aerobic and resistance exercise | Exercise physiology | Fitness and strength associations plus trial literature (to add per outcome) [Kodama2009, Leong2015] | Moderate–high | Recommended (playbook) |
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
| Biodynamic practices | Anthroposophic | No human-health outcome trials found No human-health outcome trials found while drafting (Dec 2026); re-search before relying on this. | — | Evaluated, not supported (revisit if evidence appears) |
| TCM pulse/tongue, Ayurvedic prakriti diagnosis | Chinese, Indian | Low inter-rater agreement [Jacobson2019, Kurande2013] | — | Not used for assessment |
