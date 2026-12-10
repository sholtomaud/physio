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
- **E10. Diagnostic accuracy is measured, not assumed.** A test used to
  diagnose cites its sensitivity and specificity or likelihood ratios
  [Deeks2004], for the population it was studied in. A measure taken with
  physio's own hardware inherits those numbers only once our sensor and
  algorithm have been compared with a reference and the result recorded;
  until then it can raise a hypothesis but not change a probability.
  When the evidence leaves two candidates within a factor of 3 of each other
  in posterior odds, the output says it cannot separate them and names the
  test that would; a Bayes factor below 3 is "not worth more than a bare
  mention" [Kass1995].
  The pre-test probabilities and accuracies live in `evidence/diagnosis/`,
  one file per presentation (schema `evidence/schemas/diagnosis.schema.json`).
  Every number names its population and cites a verified reference, and CI
  rejects a file that doesn't. The first is low mood: PHQ-9 of 10 or more,
  sensitivity and specificity 88% against a structured interview, in primary
  care patients with a 7% prevalence of major depression [Kroenke2001].

- **E11. Hypotheses are pre-registered.** A hypothesis physio tests is
  stored in `evidence/hypotheses.json` with its prediction, what would
  refute it, its measures, design and analysis plan
  ([generated list](hypotheses.md)). When it moves to *collecting*, the plan
  is sealed in `evidence/plans/<id>.plan.json` under the proof lock, so it
  can't be changed after the data is seen without the `allow-test-change`
  label and an attestation, and a result under a changed plan is marked as
  such. Results stay on the person's device (`private/`, ignored by git).

## 2. The evidence register

The register of measures and interventions, with their citations, certainty
and known gaps, is data: [`evidence/register.json`](../evidence/register.json),
rendered to [evidence-register.md](evidence-register.md). The references it
cites are in [`evidence/references.json`](../evidence/references.json),
rendered to [references.md](references.md).

CI enforces the rules that can be checked by machine (`npm run evidence:check`
and `npm run evidence:check-dois`):

- every key cited in the docs or the register exists, and every reference is
  cited somewhere;
- a measure without a method or interpretation citation must record the gap
  (E2);
- an intervention may cite nothing only if it is *evaluated, not supported*
  and says what was searched (E1, E8);
- every DOI resolves at Crossref with a matching title and year (E9);
- the generated docs match the data.

A PR that changes a grade or adds an entry edits the JSON, cites its source,
and regenerates the docs with `npm run evidence:docs`.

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
