# Proof Attestation Changelog

Append-only cryptographic proof ledger. Each entry chains its `attestationSha256` to the previous entry so editing or removing historical proof records breaks the chain.

## 2026-12-08T08:11:27Z — `eac0e90` (PASS)

- **Commit:** `eac0e90`
- **Timestamp:** `2026-12-08T08:11:27Z`
- **Proof Lock Root SHA-256:** `ae47d77b7ed2c3fb9a52d646b5d3b3e7106d7c766cf06e88344a9c0a31501f6f`
- **Verdict:** `PASS`
- **Summary:** Initial seal: physio adopts agentic-uplift proof lock (M0, #7)
- **Previous Attestation:** `0000000000000000000000000000000000000000000000000000000000000000`
- **Attestation SHA-256:** `eb0417d376329bfc9bd2bfa24d7f07ce9cc5d515da3f012fbc8468910626204e`

## 2026-12-08T11:46:44Z — `c1c81d5` (PASS)

- **Commit:** `c1c81d5`
- **Timestamp:** `2026-12-08T11:46:44Z`
- **Proof Lock Root SHA-256:** `c010f19daef2bf057f8e8d521c340ae0aedcc32277fbbb603b17c35e0f3c4d9a`
- **Verdict:** `PASS`
- **Summary:** allow-test-change: the notice test now checks for the self-built, uncertified-tool wording instead of 'not a medical device', because physio's purpose is now diagnostic (safety doc §1); the test still requires the notice on the home page and every page (SF-2)
- **Previous Attestation:** `eb0417d376329bfc9bd2bfa24d7f07ce9cc5d515da3f012fbc8468910626204e`
- **Attestation SHA-256:** `538a100d8955596be689e57d1fd39025fb10cb1a9c7fa60832e4754fa9f422c8`

## 2026-12-08T19:31:15Z — `58f92e2` (PASS)

- **Commit:** `58f92e2`
- **Timestamp:** `2026-12-08T19:31:15Z`
- **Proof Lock Root SHA-256:** `f3b2bd85f1003781df120183245d01f2c56fa70e936b100f7e16557347d176b9`
- **Verdict:** `PASS`
- **Summary:** scripts/evidence.ts: Crossref lookups answered 429 or 503 are retried with exponential backoff before being reported (#45). No check is weakened: a DOI that still cannot be fetched fails as before. A new test file, scripts/evidence-retry.test.ts, covers the retry and the give-up path; it failed before the change.
- **Previous Attestation:** `538a100d8955596be689e57d1fd39025fb10cb1a9c7fa60832e4754fa9f422c8`
- **Attestation SHA-256:** `aecf87dc2028c1c2b15bc25ac055dd1d7a786adddcfc4c4db1ee769cb503a65b`

## 2026-12-08T20:48:26Z — `13abb76` (PASS)

- **Commit:** `13abb76`
- **Timestamp:** `2026-12-08T20:48:26Z`
- **Proof Lock Root SHA-256:** `d898dbaf7419be7c6f88c0c224116b22c56feada6153fafbb113c91013ffeef1`
- **Verdict:** `PASS`
- **Summary:** allow-harness-change: seals the QRS validation (#16, MS-4) as harness: scripts/mitdb.ts, validation/qrs-floors.json, src/core/dsp/match.ts, src/core/io/wfdb.ts and the QRS validation workflow, so the MIT-BIH floors (gross Se and PPV 99.5%, per record Se 95% and PPV 98%) can only change with this label. Adds harness only; no existing test or harness file is weakened.
- **Previous Attestation:** `aecf87dc2028c1c2b15bc25ac055dd1d7a786adddcfc4c4db1ee769cb503a65b`
- **Attestation SHA-256:** `8043c757d33bbfe8d9c0a8fe59df2e6008e2b7471ae6b53eebca1cdc6a3a29c7`

## 2026-12-09T13:40:20Z — `8574781` (PASS)

- **Commit:** `8574781`
- **Timestamp:** `2026-12-09T13:40:20Z`
- **Proof Lock Root SHA-256:** `33ffd80bcb385c682edad281430e34dc6a1a6f2ee1c8410472c26beca2eceab6`
- **Verdict:** `PASS`
- **Summary:** e2e/checkin.spec.js opened IndexedDB at a fixed version 3, which fails once the app's schema moves to version 4 (#25 adds the records and samples stores). It now opens the database at its current version; every assertion is unchanged.
- **Previous Attestation:** `8043c757d33bbfe8d9c0a8fe59df2e6008e2b7471ae6b53eebca1cdc6a3a29c7`
- **Attestation SHA-256:** `4e763d59ea69e2bd6264a3329807aceafc605d4cffde7cff1f1a691177269765`

## 2026-12-09T13:55:27Z — `57cfd70` (PASS)

- **Commit:** `57cfd70`
- **Timestamp:** `2026-12-09T13:55:27Z`
- **Proof Lock Root SHA-256:** `afc415fe31fc8481223b2f163295b172507523505e615fb7249e21ac427632c0`
- **Verdict:** `PASS`
- **Summary:** Re-seal after e2e/vault.spec.js (new in this PR) opens IndexedDB at its current version instead of a fixed one; its assertions are unchanged.
- **Previous Attestation:** `4e763d59ea69e2bd6264a3329807aceafc605d4cffde7cff1f1a691177269765`
- **Attestation SHA-256:** `9f130a434d702398018b64f216acb1aec25b5285c5ddee7ccdef4ad5fb7ba1d5`
