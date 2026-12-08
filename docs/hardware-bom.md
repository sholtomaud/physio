# Hardware and bill of materials

Prices are indicative 2026 hobby-retail figures in USD; check local suppliers.
Every module lists what it measures, which evidence entry it feeds, and its
known limits. Hardware is chosen for *open, documented, replaceable* parts.

## 0. Electrical safety first

Anything with electrodes on the body (ECG, EDA) must not have a conductive
path to mains. Hobby modules do not meet the patient-leakage limits of
IEC 60601-1 [IEC60601]. Rules for the build guide:

- Electrode modules run from the hub's battery, and the hub connects to the
  computer **over BLE**, or over USB **through a USB isolator** (ADuM3160- or
  ADuM4160-based board, about $15). A laptop on battery with the charger
  unplugged is a sensible extra margin, but the app cannot see it, so it does
  not replace the isolator.
- The firmware refuses to stream ECG/EDA over USB unless it is built for an
  isolator, and the app refuses electrode channels over USB unless the
  manifest declares `isolated-usb`, and from any hub that declares `none`
  (`src/core/safety/isolation.ts`). The declaration is not a guarantee, so
  the build guide says why.
- No stimulation of any kind (TENS, tDCS): out of scope.

## 1. Core kit (about $90–120)

| Item | Part (example) | Price | Measures | Feeds | Limits |
|---|---|---|---|---|---|
| Hub MCU | ESP32-S3 DevKitC-1 (native USB + BLE 5) | $12 | — | — | — |
| USB isolator | ADuM3160 breakout | $15 | — | Safety | Full-speed USB only (fine for this) |
| Load cell | S-type, 100 kg (or 200 kg for big pullers), with eyebolts | $20–35 | Grip, finger pull, row/pull | Grip, finger force, critical force | Must be calibrated (§3) |
| Load-cell ADC | HX711 board **with RATE pin set to 80 SPS** | $3 | — | — | 80 SPS max: fine for peak force; for rate of force development use NAU7802 (up to 320 SPS) or ADS1220 (up to 2000 SPS) |
| Grip handle | 3D-printed or steel D-handle in line with the S-type cell; adjustable span | $5–15 | Grip | [Roberts2011] posture | Not a Jamar: norm comparison carries the E5 caveat |
| Finger edge | 20 mm wooden edge block on a sling, the pull-gauge style of climbing trainers | $10 | Max hang, critical force | [Giles2021, Balas2024] | Protocol follows the papers' grip and edge depth |
| ECG front end | AD8232 single-lead module + 3-lead cable + gel electrodes | $15 | Lead I/II ECG → HR, HRV, rhythm screen | [PanTompkins1985, TaskForce1996] | Single lead; motion artefact; not diagnostic |
| PPG | MAX30102 (red + IR) | $5 | Pulse, PPG HRV, SpO₂ trend | [Allen2007] | SpO₂ uncalibrated and skin-tone biased [Sjoding2020]: trend/red-flag only |
| Temperature | MAX30205 (datasheet ±0.1 °C, 37–39 °C) or DS18B20 probe | $3–10 | Skin/oral temperature trend | [Protsiv2020] | Skin ≠ core temperature |
| Calibration masses | Two or three known masses (e.g. 10/20 kg plates checked on a scale) | $0–30 | — | Calibration | Accuracy is that of your reference scale |
| Misc | Breadboard/perfboard, JST leads, 18650 cell + charger board, enclosure | $15 | | | |

## 2. Extended kit (adds about $120–200)

| Item | Part (example) | Price | Measures | Notes |
|---|---|---|---|---|
| Chest-strap HR | Any strap exposing the standard BLE Heart Rate Service (0x180D) with RR intervals, e.g. Polar H10 | $90 | RR intervals during exercise | Validated against Holter [GilgenAmmann2019]; open BLE profile, no app lock-in |
| BP monitor | A model on the STRIDE BP validated list [STRIDEBP] that exposes the standard BLE Blood Pressure Service (0x1810) | $50–80 | Blood pressure, orthostatic test | **Do not build a cuff**: oscillometric BP needs validation per [Stergiou2018] |
| IMU | BNO085 or ICM-42688 on the hub or a strap | $10–25 | Postural sway, one-leg stance timing, sit-to-stand count | [Araujo2022, Jones1999] for the tests; sway metrics are learning-only |
| EDA | Grove GSR or a constant-voltage EDA circuit, Ag/AgCl electrodes | $10 | Skin conductance (arousal, biofeedback) | [Boucsein2012]; no diagnostic thresholds |
| Respiration | Chest-band stretch sensor, or derive respiration from ECG/PPG | $5–10 | Breathing rate, resonance breathing | For n-of-1 breathing protocols [Lehrer2020] |
| Scale | Any bathroom scale (typed in), or a 4-load-cell platform + HX711 | $0–25 | Weight, standing balance | Platform also gives a crude force-plate |

## 3. Research track (not for assessment until validated)

| Item | Part | Why it is research-only |
|---|---|---|
| Spirometer | Differential pressure sensor (Sensirion SDP-series) + 3D-printed pneumotachograph, following open designs reviewed in [Farre2022] | ATS/ERS 2019 requires accuracy and repeatability checks with a calibration syringe [Graham2019]; a 3 L syringe costs more than the rest of the kit |
| EEG | OpenBCI Ganglion/Cyton [Niezen2016] | Rich data, weak evidence for wellness assessment from consumer-grade EEG |
| Raspberry Pi hub | Pi 4/5 + ProtoCentral HealthyPi [HealthyPi] | An alternative all-in-one hub; same protocol if it speaks it |

## 4. Calibration and verification

Calibration is deterministic code with a recorded result (`Calibration` in
the data model):

- **Load cells:** zero, then two or more known masses across the working
  range; fit gain/offset; require r² ≥ 0.999 and residuals under 0.5% of full
  scale; re-check zero drift after a 60 s hold (creep); expiry 30 days or
  after any mechanical change.
- **ECG/PPG:** no user calibration; a signal-quality index gates every
  measure; the QRS detector is verified against MIT-BIH in CI [Moody2001].
- **Temperature:** two-point check (ice-water slurry 0 °C, and a reference
  clinical thermometer near 37 °C).
- **BP:** none by the user; device validation comes from the STRIDE BP
  listing.

## 5. Firmware protocol (outline)

The full specification is [protocol.md](protocol.md).

- On connect, the hub sends a **manifest**: firmware version, channels
  (`{id, sensor, unit, fs, adcBits}`), calibration IDs, isolation
  declaration.
- Samples stream as framed binary packets: `sync | channel | seq | t0_us |
  n | samples[] | crc16`, so dropped or corrupted packets are detected and
  reported as data-quality events, never silently interpolated.
- The same protocol over USB (Web Serial) and BLE (a custom GATT service
  with a notify characteristic), so the app's decoder is shared.
- A **simulator** implementing the protocol feeds the e2e tests with
  recorded or PhysioNet signals.
