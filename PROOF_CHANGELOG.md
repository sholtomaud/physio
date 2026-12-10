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

## 2026-12-09T12:33:32Z — `a443794` (PASS)

- **Commit:** `a443794`
- **Timestamp:** `2026-12-09T12:33:32Z`
- **Proof Lock Root SHA-256:** `b3399e79909850eae32fcb72d5fd9d742ee38f22a015db0d5530e3d049461653`
- **Verdict:** `PASS`
- **Summary:** The hub firmware moved from the Arduino sketch firmware/hub/hub.ino to ESP-IDF sources in firmware/hub/main (#67). scripts/protocol-doc.test.ts, build-guide.test.ts and build-guide-ecg.test.ts now read those sources instead of hub.ino. Every assertion, needle, pin value and the STREAM_ECG guard check is unchanged; only the file they read moved.
- **Previous Attestation:** `8043c757d33bbfe8d9c0a8fe59df2e6008e2b7471ae6b53eebca1cdc6a3a29c7`
- **Attestation SHA-256:** `19e7d41892c78f5a94144a205be4be7b67a11f13d7f89e27c112342a411603a6`

## 2026-12-10T06:37:22Z — `8c9a5b1` (PASS)

- **Commit:** `8c9a5b1`
- **Timestamp:** `2026-12-10T06:37:22Z`
- **Proof Lock Root SHA-256:** `0a1a22705ceb8568d6aed487befb3076a0cce93b75072bdbe9ecba7267079729`
- **Verdict:** `PASS`
- **Summary:** Seal the red-flag rules and their tests (#23, SF-1): adds src/core/safety/red-flags/*.ts to harnessPaths. Re-sealed after merging main, which also brings the firmware and playbook tests added on main into the lock. Only new files are added; no existing test or harness file is weakened.
- **Previous Attestation:** `19e7d41892c78f5a94144a205be4be7b67a11f13d7f89e27c112342a411603a6`
- **Attestation SHA-256:** `9925328602547eb0db00ceae57dd34c3093fc6d41952e26658b4983cf537db8d`

## 2026-12-10T12:00:12Z — `882866d` (PASS)

- **Commit:** `882866d`
- **Timestamp:** `2026-12-10T12:00:12Z`
- **Proof Lock Root SHA-256:** `a52208325a7b7ce3569d49094052ac2aa43506b7ce6e241c98dc3511b5ce3d7a`
- **Verdict:** `PASS`
- **Summary:** Lands #25, #26 and #43 (PRs 84, 85, 88), which merged into stacked branches instead of main. e2e/checkin.spec.js opens IndexedDB at its current version instead of a fixed version 3, because #25 moves the schema to version 4; every assertion is unchanged (approved with allow-test-change on PR 84). New specs (vault, encryption, results) and unit tests join the lock. No existing test or harness file is weakened.
- **Previous Attestation:** `9925328602547eb0db00ceae57dd34c3093fc6d41952e26658b4983cf537db8d`
- **Attestation SHA-256:** `e4bcae341464a73de2e916fc18a9e866d36efdf35666b026d363eb7563e27cd8`
