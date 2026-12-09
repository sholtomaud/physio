# Playbooks

Each file here is one playbook: versioned data that turns one measure into
findings ([architecture §5](../docs/architecture.md#5-playbooks),
[evidence standard §3](../docs/evidence-standard.md#3-how-a-playbook-uses-it)).
The file is named after its `id` and follows
[`playbook.schema.json`](../evidence/schemas/playbook.schema.json).

- Every rule cites at least one key from
  [`evidence/references.json`](../evidence/references.json), with a
  certainty grade and a kind (`association`, `causal`, `screening`).
  `npm test` fails otherwise.
- Norms name the instrument they were derived on and the caveat shown when
  our reading comes from another (E5). Copy normative values from the cited
  source and say where in it they are (`note`); never estimate one.
- Change the `version` whenever a rule, threshold or norm changes, so a past
  finding can be traced to the playbook that produced it.
- Cite only references whose `status` is `verified`, and word every
  statement for its kind: only a `causal` rule may say a measure causes,
  prevents or changes an outcome (E4). `npm test` checks both.
- A rule that compares with a cut-off from the norms' source sets
  `"norm": true`, so it carries the E5 caveat like a percentile rule does.

## Playbooks

| Playbook | Measure | Rules |
| --- | --- | --- |
| [grip-strength](grip-strength.json) | Max grip, kg | Below the EWGSOP2 low-strength cut-offs (27 kg men, 16 kg women) [CruzJentoft2019], and the mortality association [Leong2015, CelisMorales2018]; E5 caveat [Roberts2011] |
| [resting-heart-rate](resting-heart-rate.json) | Resting HR, bpm | Above 80 bpm: the mortality association [Zhang2016] |
| [hrv](hrv.json) | RMSSD | Read as a personal trend, not against norms [Plews2013, Shaffer2017] |

## Sets

[`sets/`](sets/) holds playbooks run together
([`playbook-set.schema.json`](../evidence/schemas/playbook-set.schema.json)).
[`baseline`](sets/baseline.json) is the Baseline of ConOps S1: grip
strength, resting heart rate and HRV. It grows as more measures get
playbooks.
