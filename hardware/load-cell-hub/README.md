# Build guide: load-cell hub, grip handle and finger edge

This guide covers the core kit's force path: an S-type load cell read by an
HX711 at 80 samples per second, an ESP32-S3 running
[`firmware/hub/hub.ino`](../../firmware/hub/hub.ino), and two attachments, a
grip handle and a 20 mm finger edge. Parts and prices are in the
[hardware BOM](../../docs/hardware-bom.md). The protocol the hub speaks is in
[protocol.md](../../docs/protocol.md).

> physio is a self-built, uncertified tool. This rig measures force for
> fitness and rehabilitation tracking. Build it so that a failure cannot hurt
> anyone (§4).

## 1. Parts

| Part                                           | Notes                                                                                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| ESP32-S3 DevKitC-1                             | Native USB. Flash it with "USB CDC On Boot: Enabled".                                                                                          |
| HX711 breakout                                 | Must run at **80 SPS**: see §2.2.                                                                                                              |
| S-type load cell, 100 kg or 200 kg             | With M12 (or matching) eyebolts. Pick a rated capacity above the largest pull you expect, and read the cell's datasheet for its safe overload. |
| ADuM3160 USB isolator breakout                 | Between the computer and the hub, or run the hub from its battery. See §2.3.                                                                   |
| Grip handle                                    | A D-handle in line with the cell, span adjustable.                                                                                             |
| Finger edge                                    | A 20 mm wooden edge on a sling, as in the critical-force papers [Giles2021, Balas2024].                                                        |
| Rated sling, maillons or screw-gate carabiners | Each with a marked working load limit (§4).                                                                                                    |

## 2. Wiring

```mermaid
flowchart LR
  PC[Computer USB] --- ISO[ADuM3160 isolator] --- ESP[ESP32-S3]
  ESP -- 3V3 --> HX[HX711]
  ESP -- GND --> HX
  HX -- DOUT --> G4[GPIO 4]
  G5[GPIO 5] -- SCK --> HX
  HX -- E+ / E− --> LC[S-type load cell]
  LC -- A+ / A− --> HX
```

### 2.1 Pins

| HX711 pin    | Connects to          | Notes                                                                                          |
| ------------ | -------------------- | ---------------------------------------------------------------------------------------------- |
| VCC and VDD  | ESP32 3V3            | The HX711 runs from 2.6 to 5.5 V. Powering it from 3.3 V keeps its logic at the ESP32's level. |
| GND          | ESP32 GND            |                                                                                                |
| DT (DOUT)    | ESP32 **GPIO 4**     | `PIN_DOUT` in the firmware.                                                                    |
| SCK (PD_SCK) | ESP32 **GPIO 5**     | `PIN_SCK` in the firmware.                                                                     |
| E+ / E−      | Load cell excitation | Often red (E+) and black (E−). Check your cell's datasheet: colours vary by maker.             |
| A+ / A−      | Load cell signal     | Often green (A+) and white (A−). If a pull reads as a negative number, swap A+ and A−.         |

### 2.2 80 samples per second

The HX711 samples at 10 SPS when its RATE pin is low and 80 SPS when it is
high. Many breakouts tie RATE to ground through a solder jumper or a 0 Ω
resistor. Cut or lift it and tie RATE to the board's digital supply (DVDD).
Then check the rate: the hub page shows each channel's blocks arriving 10
times a second (8 samples each) at 80 SPS, and only 1.25 times a second at
10 SPS.

### 2.3 Isolation

The hub sends an `isolation` declaration in its manifest (protocol §4),
and the app reads it. Make it true:

- **`isolated-usb`** (the firmware default): the hub is connected through the
  ADuM3160. Choose a breakout with its own isolated DC–DC converter for the
  hub side, or power the hub from its battery so that no wire crosses the
  isolation barrier.
- **`battery`**: the hub runs from its battery and is not plugged into
  anything that connects to mains.
- **`none`**: anything else. A force-only hub can still run like this.
  Electrode channels (ECG) must never run from such a hub; the isolation
  guard that enforces this arrives with
  [#15](https://github.com/sholtomaud/physio/issues/15).

Edit the `MANIFEST` string in the firmware if your build differs.

## 3. Assembly

**Grip handle.** Mount the D-handle on one eyebolt of the cell and a fixed
handle or anchor on the other, so the squeeze pulls the cell along its axis.
Grip posture and the number of trials follow the standardised protocol the
app guides you through [Roberts2011]. This is not a Jamar dynamometer, so
norms published for one carry the E5 caveat in the
[evidence standard](../../docs/evidence-standard.md).

**Finger edge.** Hang the 20 mm edge from the top eyebolt on a short sling,
and anchor the bottom eyebolt to the floor (a strap you stand on, or a
floor anchor). You pull up on the edge with your feet on the ground, so you
never hang from the rig.

Keep the cell in line with the pull. A side load reads low and can damage
the cell.

## 4. Safe working loads

- Every link between your hand and the anchor (sling, maillons or
  carabiners, eyebolts, the anchor itself) carries a marked working load
  limit above the largest force you will apply. Unmarked hardware-store
  hooks and cord are not part of a rig.
- The cell's rated capacity is above your largest pull. Its safe overload
  is in its datasheet; do not plan on using it.
- Stand on the ground for every test. Nothing in this guide is a hanging
  or climbing anchor.
- Inspect the sling and eyebolt threads before each session. Retire a
  sling that is cut, glazed or older than its maker's limit.
- Exertion tests (critical force) are preceded by the pre-participation
  screen ([#27](https://github.com/sholtomaud/physio/issues/27)), and the
  test stops on the red-flag stop criteria in the
  [safety doc](../../docs/safety-and-regulatory.md).

## 5. Calibrate

Calibrate before any measurement and again after anything on the rig
changes (a new sling, moving the cell, a knock). A calibration expires
after 30 days.

1. Connect the hub on the app's **Hub** page.
2. In **Calibrate a load cell**, set the cell's full scale (for example 100
   kg).
3. With nothing on the cell, record 0 kg.
4. Hang at least two known masses across the range you will use, for
   example 10 kg and 20 kg plates you have checked on a scale, and record
   each one. Your calibration is only as accurate as that scale.
5. Press **Fit**. The app rejects the fit if r² is below 0.999 or any
   point is off by more than 0.5% of full scale (requirement MS-1).
6. With the heaviest mass on, run the **60 s hold**. The app rejects
   drift over 0.5% of full scale.
7. Save. The channel now reads in kilograms.

The procedure and its limits are in the
[hardware BOM §4](../../docs/hardware-bom.md#4-calibration-and-verification).

## 6. Photos

Add photos of your build here (`hardware/load-cell-hub/photos/`), with the
RATE jumper and the cell's wire colours visible, so the next builder can
check theirs.
