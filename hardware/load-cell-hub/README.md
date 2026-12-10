# Build guide: sensor hub (load cell, ECG, PPG), grip handle and finger edge

This guide covers the core kit's force path: an S-type load cell read by an
HX711 at 80 samples per second, an ESP32-S3 running the
[hub firmware](../../firmware/hub/README.md), and two attachments, a
grip handle and a 20 mm finger edge. §2.3 and §2.4 add the AD8232 ECG and
MAX30102 PPG front ends, and the isolation they need. Parts and prices are in the
[hardware BOM](../../docs/hardware-bom.md). The protocol the hub speaks is in
[protocol.md](../../docs/protocol.md).

> physio is a self-built, uncertified tool. This rig measures force for
> fitness and rehabilitation tracking. Build it so that a failure cannot hurt
> anyone (§4).

## 1. Parts

| Part                                           | Notes                                                                                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| ESP32-S3 DevKitC-1                             | 4 MB flash or more. Data goes out on the native USB port; see the [firmware guide](../../firmware/hub/README.md) to build and flash it.        |
| HX711 breakout                                 | Must run at **80 SPS**: see §2.2.                                                                                                              |
| S-type load cell, 100 kg or 200 kg             | With M12 (or matching) eyebolts. Pick a rated capacity above the largest pull you expect, and read the cell's datasheet for its safe overload. |
| ADuM3160 USB isolator breakout                 | Between the computer and the hub. Required for ECG over USB. See §2.3.                                                                         |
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
and the app enforces it (requirement DV-6). It matters for the electrode
channels (ECG, and EDA later), not for the load cell or the optical PPG.

**Why.** Gel electrodes make a low-resistance contact with the skin, and
the AD8232's inputs and ground are the hub's ground. A USB cable joins the
hub's ground to the computer's, and a computer on its charger has a path to
mains through the charger. A fault or ordinary leakage there can then flow
through the body between electrodes. Medical ECGs keep the patient side
isolated from mains to the leakage limits of IEC 60601-1 [IEC60601]; hobby
modules are not built or tested to it, so this kit breaks the path instead.

The firmware's `HUB_ISOLATED_USB` option (`idf.py menuconfig`, "physio hub") sets the declaration:

- **`isolated-usb`** (`HUB_ISOLATED_USB` on, the default): the hub is
  connected through an ADuM3160 or ADuM4160 USB isolator. Choose a breakout
  with its own isolated DC–DC converter for the hub side, or power the hub
  from its battery, so that no wire crosses the isolation barrier. This is
  the only way the app accepts ECG over USB.
- **`battery`**: the hub runs from its battery with no wired connection. A
  battery hub on a plain USB cable is still wired to the computer, so the
  app refuses its ECG over USB. It is for Bluetooth, which arrives with
  [#19](https://github.com/sholtomaud/physio/issues/19).
- **`none`** (`HUB_ISOLATED_USB` off): anything else. The firmware then leaves
  the ECG channel out of the manifest and never samples it, and the app
  refuses electrode channels from such a hub on any connection. Force and
  PPG still stream.

The declaration is only as true as your wiring: the app cannot measure
isolation. Running the laptop from its battery with the charger unplugged
removes the mains path too, and is a sensible extra margin, but the app
cannot see it, so it is not a substitute for the isolator.

### 2.4 ECG and PPG

| Module pin       | Connects to          | Notes                                                                                 |
| ---------------- | -------------------- | ------------------------------------------------------------------------------------- |
| AD8232 3.3V, GND | ESP32 3V3, GND       | Isolated side only (§2.3).                                                            |
| AD8232 OUTPUT    | ESP32 **GPIO 1**     | `PIN_ECG`, ADC1. Sampled at 250 Hz, 12 bits.                                          |
| AD8232 LO+, LO−  | ESP32 **GPIO 6, 7**  | Leads-off detection. While an electrode is off the hub sends a status and no samples. |
| AD8232 SDN       | not connected        |                                                                                       |
| MAX30102 VIN     | ESP32 3V3            | Use a module with 3.3 V I²C pull-ups.                                                 |
| MAX30102 SDA/SCL | ESP32 **GPIO 8 / 9** | `PIN_SDA` / `PIN_SCL`. Red and IR at 100 Hz, 18 bits, as channels 2 and 3.            |

Turn off `HUB_HAS_ECG` or `HUB_HAS_PPG` in `idf.py menuconfig` if a module is not fitted;
its channels then leave the manifest. The hub page lists every channel and
marks any the isolation guard refuses.

The ECG is a single lead from a hobby module: it is for heart rate and
heart-rate variability, not for diagnosing rhythms. PPG oxygen saturation
from the MAX30102 is uncalibrated and biased by skin tone [Sjoding2020], so
physio uses it as a trend only (hardware BOM §1).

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

## 7. Install or recover the firmware

The app installs the [hub firmware](../../firmware/hub/README.md) over USB,
with no Arduino IDE or command-line tools. This needs Web Serial: desktop
Chrome or Edge. Firefox has Web Serial from version 151, but the installer
has only been tested in Chromium; Safari cannot do it.

1. Get the firmware folder: run `make firmware-key` once, then
   `make firmware` (`firmware/hub/build/release/`). The CI artifact
   `hub-firmware-test-key` is signed with a throwaway key that is destroyed
   after each run, so a hub installed from it can only be updated again over
   USB: use it for testing, not for a hub you keep.
2. Plug the hub into the computer (through the USB isolator if it has one,
   §2.3) and open the app's **Hub** page.
3. Under **Install firmware**, choose every file in the folder. The app
   checks each image against `SHA256SUMS`, checks that the app image is
   physio-hub for the ESP32-S3, and shows the version and the key that
   signed it. Anything that does not match is refused before a byte is
   written.
4. Press **Install firmware** and pick the hub's port. The app resets the
   chip into its ROM bootloader, writes the bootloader, partition table, OTA
   data and app, reads back each image's MD5 from flash, and restarts the
   hub.
5. Press **Connect a hub**. The Firmware row says whether the hub reports
   the version that was installed.

**Recovery.** If the hub will not start or the app cannot reach its
bootloader, hold **BOOT**, press and release **RESET**, release **BOOT**,
and install again. The ROM download mode is in the chip's mask ROM, so no
firmware, however broken, can stop it. The Hub page repeats these steps.

Installing works offline once the Hub page has been opened online: the app
keeps the installer for later.

**Later updates** go over the hub's own connection instead, into its other
app slot, and roll back by themselves if the new firmware fails its checks:
see [Update over the link](../../firmware/hub/README.md#update-over-the-link-ab).
Use the install above for a first install, or when a hub cannot be reached.
Over the link, a hub takes only firmware signed with the key it was
installed with; installing over USB is also how you move a hub to a new key
([Signing](../../firmware/hub/README.md#signing)).
