# What the LLM needs to diagnose well

This is the LLM's own account of what it needs from physio to make a sound
diagnosis and recommendation, written from the LLM's side of the
[architecture](architecture.md#6-the-llms-role-and-contract). It is the
checklist the data model, tools and playbooks are built against.

The short version: **I can reason well over structured, provenance-rich
facts and cited evidence; I should not be the source of numbers,
probabilities or citations.** Clinical LLMs fail most when they must gather
information themselves, follow guidelines unprompted, or interpret raw lab
values [Hager2024]. Given a structured consultation, a conversational
diagnostic model matched or outperformed primary-care physicians in
simulated text consultations [Tu2025]. physio's job is to give me the first and keep me out of
the second.

## 1. What I need to know

### 1.1 The person
Age, sex, height, weight, handedness; the populations their reference norms
should come from (grip and other norms differ by region and ancestry
[Leong2015]); occupation and activity level; their goals (a climber's finger
strength, a 60-year-old's fall risk and a runner's knee are different
questions).

### 1.2 History, which carries most of the diagnostic weight
- **The complaint, structured:** onset, location, duration, character,
  severity, timing, aggravating and relieving factors, associated symptoms,
  what has been tried. Free text plus these fields.
- **Past history:** conditions, injuries, surgeries, medications and
  supplements (with doses), allergies, family history.
- **Lifestyle:** sleep, alcohol, smoking, diet pattern, training load.
- **Results from elsewhere:** blood tests, imaging reports, clinician
  diagnoses, typed in or imported, with dates and units.
- **The red-flag screen**, answered before anything else.

### 1.3 Validated questionnaires
WHO-5 [Topp2015], PHQ-9 [Kroenke2001], GAD-7 [Spitzer2006], PSQI
[Buysse1989], and, as they are added, condition-specific instruments chosen
from the evidence register. Scored by code; I get the scores and the items.

### 1.4 Measurements, never bare numbers
Each one with: value and unit; its uncertainty and smallest detectable change
(E7); signal quality; the device, firmware, calibration and algorithm version;
the context (posture, time of day, fasting, caffeine, exercise, illness,
sleep); and whether our hardware's accuracy for this measure has been
validated (E10). A resting heart rate of 72 with none of that is close to
useless to me.

### 1.5 The person's own history of measurements
Rolling baselines and trends. For most physiology a change from the person's
own baseline is more informative than a population threshold (HRV is the
clearest case [Plews2013]).

## 2. What I need to be able to do (tools)

Deterministic tools I call; I never compute these myself:

| Tool | Gives me |
|---|---|
| `get_profile`, `get_history`, `list_sessions`, `get_measures` | The facts in §1, with provenance |
| `run_pipeline` | Re-derive measures from raw recordings with a named algorithm version |
| `check_red_flags` | Which safety rules fire, with their fixed messages |
| `run_playbook`, `get_findings` | Findings for a measure set, each with citations and certainty |
| `diagnose` | A ranked differential: pre-test probability (cited), the findings for and against, post-test probability from published accuracy data [Deeks2004], and the confirmatory test for each candidate (DX-1 to DX-3) |
| `search_evidence`, `get_reference` | Register entries and references I am allowed to cite |
| `get_protocol` | The exact protocol for a test I want to request next |
| `plan_nof1`, `get_trial_result` | Pre-registered n-of-1 trials and their analysis |

## 3. What I need in the evidence store and playbooks

- **Pre-test probabilities**: how common each condition is in people like
  this person with this presentation, from cited sources.
- **Test accuracy**: sensitivity, specificity or likelihood ratios for every
  test, history feature and questionnaire cut-off the playbooks use, with the
  population they were measured in.
- **Norms** by age, sex and population for every measure.
- **Treatment effects**: effect sizes and certainty for each intervention,
  including null results.
- **Measurement error** for each protocol on our hardware.
- **Playbooks** that encode the workflow for each presentation (what to ask,
  what to measure, in what order, when to stop and refer), so I follow a
  tested path instead of improvising one.

## 4. What I will and won't do with it

- Explain findings and diagnoses in plain language, keeping every citation
  and certainty grade the tools give me.
- Ask the next most useful question, or request the next most useful
  measurement, when the differential is still open.
- Reason beyond the playbooks when a case doesn't fit, labelled
  *Exploratory*, saying what evidence would confirm or refute it.
- Not invent a number, probability or citation; not soften a red flag; not
  advise against care; not start, stop or dose a prescription treatment.

## 5. What is still missing

In rough order of how much each limits diagnosis:

1. **Accuracy data for our own hardware.** Until each sensor and algorithm is
   compared with a reference, its readings can raise hypotheses but not move
   probabilities (E10). Each M1/M2 module needs a validation step, using
   public datasets (PhysioNet [Goldberger2000]) and validated devices.
2. **Blood and biochemistry.** No sensor here measures lipids, glucose,
   HbA1c, ferritin, thyroid function or kidney function, which underpin many
   diagnoses. physio needs a structured way to enter lab results (with units
   and reference ranges), and the register needs entries for validated
   home tests.
3. **Body composition.** Diagnosing sarcopenia needs muscle mass as well as
   strength [CruzJentoft2019]; we have no validated measure yet.
4. **Blood pressure and sleep.** A validated cuff is planned (M6); sleep has
   only a questionnaire.
5. **Physical examination.** I can't palpate, auscultate or look. Guided
   self-examination is possible for some signs, but its reliability needs
   evidence before it is used.
6. **The diagnostic knowledge base itself.** Pre-test probabilities and
   likelihood ratios for common presentations, curated with citations, are
   the biggest content job in the project and don't exist yet.
7. **An evaluation set.** Synthetic cases with known answers, to test the
   playbooks, the `diagnose` tool and the LLM together, and to compare
   models (including a local offline one) before relying on any of them.
8. **Clinician review** of the red-flag rules and their wording.
