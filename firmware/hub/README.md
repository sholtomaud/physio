# Hub firmware (ESP-IDF)

The firmware for the [sensor hub](../../hardware/load-cell-hub/README.md):
an ESP32-S3 with an HX711 load cell, an AD8232 ECG and a MAX30102 PPG,
speaking [protocol v1](../../docs/protocol.md) over its native USB port.
It is plain C on ESP-IDF, built in Espressif's container image pinned by
digest, so everyone who builds a tag gets the same bytes
([ADR 0002](../../docs/adr/0002-firmware-toolchain.md)).

## Layout

| Path                     | What it is                                                         |
| ------------------------ | ------------------------------------------------------------------ |
| `main/protocol.c`        | Frames, CRC and sample blocks. No ESP-IDF calls, so it host-tests. |
| `main/manifest.c`        | The capability manifest, from the build options.                   |
| `main/hx711.c`           | Force, 80 SPS (GPIO 4, 5).                                         |
| `main/ecg.c`             | ECG, 250 Hz on ADC1 (GPIO 1), leads-off (GPIO 6, 7).               |
| `main/max30102.c`        | PPG red and IR, 100 Hz over I²C (GPIO 8, 9).                       |
| `main/main.c`            | USB Serial/JTAG, the `M` command and the sampling loop.            |
| `main/Kconfig.projbuild` | Build options: hub name, isolation, fitted modules.                |
| `partitions.csv`         | Two 1.9 MB app slots, ready for A/B updates (#69).                 |
| `test/host_test.c`       | Checks `protocol.c` against the golden vector.                     |

## Build

From the repository root, with Docker, Podman or Apple's `container`:

```sh
make CONTAINER_BIN=docker firmware        # build/physio-hub.bin and friends
make CONTAINER_BIN=docker firmware-test   # the host test, in the same image
```

`make firmware` prints the SHA-256 of each image. Builds are reproducible:
the same source and image give the same bytes in any folder
(`CONFIG_APP_REPRODUCIBLE_BUILD`), and CI builds twice and compares. Each
pull request that touches the firmware uploads the images as an artifact.

To change the build options (hub name, isolation, which modules are fitted),
run `idf.py menuconfig` in the image and look under **physio hub**:

```sh
docker run --rm -it -v "$PWD/firmware/hub:/project" -w /project \
  espressif/idf:v6.1.1 idf.py menuconfig
```

Read [§2.3 of the build guide](../../hardware/load-cell-hub/README.md#23-isolation)
before turning `HUB_ISOLATED_USB` on: it is a statement about your wiring.

## Install

`make firmware` also collects what to install in `build/release/`: the four
images, `flash_args` and `SHA256SUMS`. CI uploads the same folder as the
`hub-firmware` artifact. Install it from the app's Hub page
([build guide §7](../../hardware/load-cell-hub/README.md#7-install-or-recover-the-firmware)),
or with `esptool` on the computer the hub is plugged into:

```sh
cd firmware/hub/build/release
python -m esptool --chip esp32s3 write-flash @flash_args
```
