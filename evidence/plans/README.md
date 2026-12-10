# Sealed analysis plans

When a hypothesis in `../hypotheses.json` moves to `collecting`, copy its
`analysisPlan` (and `nof1` plan, with the start date) here as
`<id>.plan.json`, with `sealedAt` before the first phase starts. These files
are test files under the proof lock: adding one needs no label, changing or
deleting one needs the `allow-test-change` label and an attestation saying
why. `npm run evidence:check` fails while the registry's plan and the sealed
copy differ.
