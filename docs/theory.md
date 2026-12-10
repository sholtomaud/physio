# The body as an energy system: thesis and testable hypotheses

This is physio's working thesis (#73). It gives the models (GSSK Studio) and
the n-of-1 analyses (#33) something definite to build on, and it is written
so that physio's own measurements can **refute** it, hypothesis by
hypothesis.

How to read it, following the [evidence standard](evidence-standard.md):

- A sentence with a citation key states what that source reports, at the
  certainty given beside it [Guyatt2008].
- A sentence marked **Conjecture** is ours. Nothing in the evidence store
  supports it yet; it is here to be tested, not believed.
- An association is reported as an association (E4). Where a hypothesis
  predicts a change, the design that could show it is named.
- Refutation thresholds are not invented here. Each hypothesis says what
  kind of result refutes it; the number is fixed when its analysis plan is
  sealed in the hypothesis registry (#74), before any data is collected.

## 1. The thesis

**Conjecture.** The body can usefully be described as an open energy system:
it takes in energy, keeps storages (stored work capacity above a sustainable
rate, heat, fuel), spends them on work and on its own maintenance, and
refills them with a delay. Health and fitness show up less in any single
reading than in the **sizes of the storages, the sustainable flows, and the
time it takes to recover** after a storage is drawn down.

Three parts of that picture already have published, measurable
counterparts:

1. **A sustainable rate and a finite reserve above it.** For the finger
   flexors, force in an all-out test decays to a plateau, the critical
   force, and the test also gives W′, a finite capacity above it, by
   analogy with critical power [Giles2021]. The test has been checked for
   validity in sport climbers [Balas2024]. Certainty: low–moderate (small
   validation studies in one population).
2. **Recovery after load.** In endurance athletes, the vagally mediated
   heart rate variability measure lnRMSSD tracks training load and
   adaptation, falling with accumulated fatigue [Plews2013]. RMSSD's method
   and interpretation follow [TaskForce1996] and [Shaffer2017]. Certainty:
   low–moderate (observational, mostly elite athletes).
3. **The cost of maintenance.** Resting heart rate is associated with
   all-cause and cardiovascular mortality in the general population
   [Zhang2016], and cardiorespiratory fitness with all-cause mortality
   [Kodama2009]. These are associations from cohort data; they do not show
   that changing either one changes risk (E4). Mean body temperature in the
   United States has fallen over birth cohorts, and the authors propose a
   lower metabolic rate as one explanation [Protsiv2020]. That explanation
   is theirs, and untested here.

**Conjecture.** What ties these together is the claim that one person's
storages, flows and recovery times can be estimated from physio's repeated
measurements, and that a model with those storages (built in GSSK Studio)
predicts that person's next measurement better than their own recent
average does. If it doesn't, the energy-system description adds nothing
over plain trend-watching, and this thesis should say so.

## 2. Hypotheses

Each hypothesis gives its prediction, the measure that tests it, the
design, and what result would refute it. The measures are the register's
ids ([evidence register](evidence-register.md)).

### Testable now

These use measures physio already takes with a consumer chest strap or a
questionnaire.

**H1. Morning RMSSD drops after a hard day and recovers within days.**
- *Prediction:* on mornings after a check-in context of hard exercise in
  the last 24 hours, RMSSD is below the person's own 7-day baseline more
  often than on other mornings, and returns to baseline within a few days
  [Plews2013].
- *Measure:* `hrv` (RMSSD at the morning check-in, quality 1 only).
- *Design:* observational, within person: compare post-exercise mornings
  with the rest over a pre-set number of weeks.
- *Refuted if:* the difference between post-exercise and other mornings is
  smaller than RMSSD's smallest detectable change (E7), over at least the
  pre-registered number of post-exercise mornings.

**H2. Slow breathing practice raises next-morning RMSSD.**
- *Prediction:* during weeks with a daily slow-breathing session, morning
  RMSSD is higher than during weeks without. Slow breathing increases heart
  rate variability within the session [Zaccaro2018], and HRV biofeedback has
  reported effects on several health outcomes [Lehrer2020]; whether the
  effect carries over to the next morning is **conjecture**.
- *Measure:* `hrv` (morning RMSSD).
- *Design:* n-of-1 A-B-A (no practice, practice, no practice), phases of
  equal length fixed in advance [Kravitz2014].
- *Refuted if:* the B phase does not differ from both A phases by more than
  the smallest detectable change, with the pre-registered analysis.

**H3. Resting heart rate falls during an aerobic training block.**
- *Prediction:* **conjecture.** Morning resting heart rate is lower at the
  end of a block of regular aerobic training than before it, and drifts
  back after it. The evidence store has the association of resting heart
  rate with outcomes [Zhang2016], not the effect of training on it, so this
  hypothesis needs its source added (or stays conjecture) before its plan
  is sealed.
- *Measure:* `resting-heart-rate` (morning check-in).
- *Design:* n-of-1 A-B-A.
- *Refuted if:* the B phase is not lower than both A phases by more than
  the smallest detectable change.

**H4. Morning temperature and resting heart rate move together.**
- *Prediction:* **conjecture**, from the energy-system reading of
  [Protsiv2020]: if both reflect the day's metabolic rate, a person's
  morning temperature and resting heart rate are positively correlated from
  day to day, outside illness.
- *Measure:* `body-temperature` (entered at check-in), `resting-heart-rate`.
- *Design:* observational, within person, days marked as illness excluded.
- *Refuted if:* the within-person correlation's pre-registered interval
  includes zero, or excludes it on the negative side.

### Needs hardware

These use physio's own force rig, whose accuracy against a reference is not
yet recorded (E5, DX-3). They can be run, but their numbers can't be
compared with the published ones until the rig is validated.

**H5. Critical force is repeatable and responds to training.**
- *Prediction:* two critical-force tests within a week agree within the
  smallest detectable change [Balas2024]; after a block of finger training,
  critical force rises by more than that.
- *Measure:* `finger-force-climbing` (the 4-minute test [Giles2021]).
- *Design:* test–retest, then n-of-1 A-B.
- *Refuted if:* repeat tests differ by more than the published repeatability
  on our rig (then the rig, not the hypothesis, is the problem), or the
  post-block change is inside the smallest detectable change.

### Needs a model

These need a calibrated model in GSSK Studio (sholtomaud/gssk-studio#44,
#45, #46), fed by physio's export (#75).

**H6. A W′-balance model predicts failure in intermittent finger loading.**
- *Prediction:* **conjecture.** A critical-force and W′ model calibrated to
  one 4-minute test [Giles2021] predicts when force fails in a different
  intermittent protocol, better than the person's average time to failure.
- *Measure:* `finger-force-climbing`; the model's predicted and the observed
  time to failure.
- *Design:* calibrate on one session, predict the next, sealed before the
  second session.
- *Refuted if:* the prediction error is not smaller than the baseline's, by
  the pre-registered margin.

**H7. A storage model predicts tomorrow's RMSSD better than the 7-day mean.**
- *Prediction:* **conjecture.** A model in which training load draws down a
  recovery storage that refills with a fitted time constant predicts the next
  morning's RMSSD better than the 7-day rolling mean physio uses today.
- *Measure:* `hrv` (morning RMSSD), with the check-in's exercise context as
  the input.
- *Design:* rolling one-step-ahead prediction over a pre-set period; model
  comparison as in sholtomaud/gssk-studio#45.
- *Refuted if:* the model's out-of-sample error is not lower than the 7-day
  mean's. This is the test of the thesis itself (§1): if H6 and H7 both fail,
  the energy-system description has not earned its place.

## 3. What this document does not claim

- None of these hypotheses is a diagnosis or a treatment recommendation.
- A supported hypothesis is about one person, in one period, with one
  device; it does not generalise to anyone else.
- Associations above (resting heart rate, fitness, temperature) are from
  cohort studies and say nothing about cause (E4).
