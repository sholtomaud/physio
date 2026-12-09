// Build options and the drivers' interface. The options come from
// `idf.py menuconfig` (Kconfig.projbuild); edit them there for your build.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "ota.h"
#include "protocol.h"
#include "sdkconfig.h"

// Isolation (DV-6, hardware/load-cell-hub/README.md §2.3). This firmware
// talks over USB, so the ECG electrodes are wired to the computer unless a
// USB isolator sits between them. Turn HUB_ISOLATED_USB on only when the hub
// is connected through one (ADuM3160 or ADuM4160). Off, the ECG channel is
// left out of the manifest and never sampled, and the app would refuse it.
#ifdef CONFIG_HUB_ISOLATED_USB
#define HUB_ISOLATED_USB 1
#else
#define HUB_ISOLATED_USB 0
#endif
// Fitted front ends. A missing one is left out of the manifest.
#ifdef CONFIG_HUB_HAS_ECG
#define HAS_ECG 1
#else
#define HAS_ECG 0
#endif
#ifdef CONFIG_HUB_HAS_PPG
#define HAS_PPG 1
#else
#define HAS_PPG 0
#endif
#define STREAM_ECG (HAS_ECG && HUB_ISOLATED_USB)

/** The capability manifest (docs/protocol.md §3), built once at start. */
const char *manifest_json(void);

/** Sends one frame's bytes to the host (USB Serial/JTAG). */
void hub_write(const uint8_t *data, size_t len);

/** OTA on the hub (ota_esp.c). */
extern const ota_backend_t ESP_OTA_BACKEND;
bool ota_pending_verify(void);
/** Marks the running image invalid and reboots into the other slot. */
void ota_roll_back(void);
/** The manifest's "ota" object (docs/protocol.md §7). */
void ota_manifest_json(char *out, size_t n);

void hx711_init(void);
/** Self-test: a conversion arrives within `timeout_ms`. */
bool hx711_responds(int timeout_ms);
void hx711_poll(uint64_t now_us);

void ecg_init(void);
void ecg_poll(uint64_t now_us);

bool max30102_init(void);
void max30102_poll(uint64_t now_us);
