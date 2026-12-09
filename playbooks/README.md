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
