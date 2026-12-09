# Hypotheses

<!-- Generated from evidence/hypotheses.json by `npm run evidence:docs`. Do not edit by hand. -->

The registry behind [the thesis](theory.md). Each analysis plan is fixed
before data is collected: when a hypothesis moves to *collecting*, its plan
is sealed in `evidence/plans/` under the proof lock. Results stay on the
person's device; only the status is recorded here.

## H1. Morning RMSSD drops after a hard day and recovers within days

Status: **planned** · testable now · design: observational

On mornings after hard exercise, RMSSD is below the person's own 7-day baseline more often than on other mornings, and returns to baseline within a few days.

- **Prediction:** Post-exercise mornings have lower ln RMSSD relative to the 7-day baseline than other mornings.
- **Refuted if:** The difference between post-exercise and other mornings is smaller than RMSSD's smallest detectable change, over at least the pre-registered number of post-exercise mornings.
- **Measures:** `hrv` (primary: `hrv`)
- **Analysis:** Difference in mean ln RMSSD minus 7-day baseline, post-exercise mornings against the rest, with an AR(1)-adjusted interval; effect size: difference in ln RMSSD; interval: 95% t interval; minimum data: 10 post-exercise mornings and 20 other mornings, quality 1
- **Sources:** [Plews2013], [TaskForce1996]

## H2. Slow breathing practice raises next-morning RMSSD

Status: **planned** · testable now · design: n-of-1 · **Conjecture**

During weeks with a daily slow-breathing session, morning RMSSD is higher than during weeks without.

- **Prediction:** Morning RMSSD in the B phase exceeds both A phases.
- **Refuted if:** The B phase does not differ from the A phases by more than the smallest detectable change, with the pre-registered analysis.
- **Measures:** `hrv` (primary: `hrv`)
- **Analysis:** B − A by least squares with AR(1) errors (src/core/nof1/analyse.ts); effect size: mean difference B − A in RMSSD, ms; interval: 95% t interval; minimum data: 7 mornings with a quality-1 value per phase label
- **Sources:** [Zaccaro2018], [Lehrer2020], [Kravitz2014]

## H3. Resting heart rate falls during an aerobic training block

Status: **planned** · testable now · design: n-of-1 · **Conjecture**

Morning resting heart rate is lower at the end of a block of regular aerobic training than before it, and drifts back after it.

- **Prediction:** Morning resting heart rate in the B phase is below both A phases.
- **Refuted if:** The B phase is not lower than both A phases by more than the smallest detectable change.
- **Measures:** `resting-heart-rate` (primary: `resting-heart-rate`)
- **Analysis:** B − A by least squares with AR(1) errors (src/core/nof1/analyse.ts); effect size: mean difference B − A in resting heart rate, bpm; interval: 95% t interval; minimum data: 7 mornings with a quality-1 value per phase label
- **Sources:** [Kravitz2014]

## H4. Morning temperature and resting heart rate move together

Status: **planned** · testable now · design: observational · **Conjecture**

Outside illness, a person's morning temperature and resting heart rate are positively correlated from day to day.

- **Prediction:** A positive within-person correlation between morning temperature and resting heart rate.
- **Refuted if:** The correlation's pre-registered interval includes zero, or lies below it.
- **Measures:** `body-temperature`, `resting-heart-rate` (primary: `resting-heart-rate`)
- **Analysis:** Within-person correlation of morning temperature and resting heart rate, days marked as illness excluded, interval adjusted for autocorrelation; effect size: Pearson r; interval: 95% interval; minimum data: 30 mornings with both values
- **Sources:** [Protsiv2020]

## H5. Critical force is repeatable and responds to training

Status: **planned** · needs hardware · design: test-retest

Two critical-force tests within a week agree within the smallest detectable change, and a block of finger training raises critical force by more than that.

- **Prediction:** Test-retest difference inside the published repeatability; post-block rise above the smallest detectable change.
- **Refuted if:** Repeat tests differ by more than the published repeatability on our rig, or the post-block change is inside the smallest detectable change.
- **Measures:** `finger-force-climbing` (primary: `finger-force-climbing`)
- **Analysis:** Test-retest difference, then post-block minus pre-block critical force; effect size: difference in critical force, N; interval: against the published smallest detectable change; minimum data: two baseline tests within 7 days and one after the block
- **Sources:** [Giles2021], [Balas2024]

## H6. A W′-balance model predicts failure in intermittent finger loading

Status: **planned** · needs model · design: model-comparison · **Conjecture**

A critical-force and W′ model calibrated to one 4-minute test predicts when force fails in a different intermittent protocol better than the person's average time to failure.

- **Prediction:** Lower prediction error for time to failure than the baseline of the person's average.
- **Refuted if:** The prediction error is not smaller than the baseline's by the pre-registered margin.
- **Measures:** `finger-force-climbing` (primary: `finger-force-climbing`)
- **Analysis:** Absolute error of predicted against observed time to failure, model against baseline, prediction sealed before the second session; effect size: difference in absolute error, s; interval: 95% interval over repeated sessions; minimum data: 5 calibrate-then-predict session pairs
- **Sources:** [Giles2021]

## H7. A storage model predicts tomorrow's RMSSD better than the 7-day mean

Status: **planned** · needs model · design: model-comparison · **Conjecture**

A model in which training load draws down a recovery storage that refills with a fitted time constant predicts the next morning's RMSSD better than the 7-day rolling mean.

- **Prediction:** Lower out-of-sample one-step-ahead error than the 7-day mean.
- **Refuted if:** The model's out-of-sample error is not lower than the 7-day mean's.
- **Measures:** `hrv` (primary: `hrv`)
- **Analysis:** Rolling one-step-ahead prediction; mean squared error of the model against the 7-day mean; effect size: ratio of mean squared errors; interval: 95% interval by block bootstrap over weeks; minimum data: 60 mornings after a 28-day calibration period
- **Sources:** [Plews2013]
