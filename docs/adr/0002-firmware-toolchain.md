# ADR 0002: Build the hub firmware with ESP-IDF in a pinned container

Date: 2026-12-09 · Status: proposed

## Context

The hub firmware was an Arduino sketch (`firmware/hub/hub.ino`) built in
the Arduino IDE. That cannot give what #67 to #70 need: a build anyone can
repeat byte for byte, two app slots for A/B updates with rollback (#69),
and signed images (#70), all without a cloud service. Candidates:

- **Arduino IDE or arduino-cli.** Board-package versions float, the
  partition table and bootloader options are hidden, and builds embed paths.
- **ESP-IDF in C.** Espressif's own framework, Apache-2.0. It has OTA slots,
  app rollback (`app_update`, `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`),
  Secure Boot V2 signed-app verification, a reproducible-build option
  (`CONFIG_APP_REPRODUCIBLE_BUILD`), and official container images.
- **Arduino as an ESP-IDF component.** Keeps the sketch, but adds a second
  framework and its version skew for a few hundred lines of driver code.
- **Rust (`esp-idf-svc`).** Same features underneath, but a second toolchain
  and language for contributors, and a larger image, for no gain here.

## Decision

Port the firmware to plain C on ESP-IDF v6.1.1, built with `idf.py build`
in `espressif/idf:v6.1.1` pinned by digest (`make firmware`, and CI).
Keep the framing in `main/protocol.c` with no ESP-IDF calls, so the host
compiler tests it against the protocol's golden vector. Build options are
Kconfig (`idf.py menuconfig`), not edits to source. The partition table has
two 1.9 MB app slots from the start, so #69 needs no re-partitioning.

## Consequences

- The same tag builds to the same SHA-256 anywhere; CI builds twice in
  different folders and compares, and keeps the images as an artifact.
- Builders need a container runtime rather than the Arduino IDE; flashing
  needs `esptool` until the app can install firmware itself (#68).
- The image is about 13 GB on disk. CI pulls it once per run.
- Upgrading ESP-IDF is a deliberate change to the digest in one place.
