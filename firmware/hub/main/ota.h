// Firmware updates over the link (docs/protocol.md §7, #69): the hub's side
// of begin, data, end, abort and confirm. The flash work is behind a backend
// (ota_esp.c on the hub, a fake in test/ota_test.c), so this state machine
// is host-tested. The image's SHA-256 is computed as it arrives.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "protocol.h"
#include "sha256.h"

enum {
  TYPE_OTA_BEGIN = 0x10,
  TYPE_OTA_DATA = 0x11,
  TYPE_OTA_END = 0x12,
  TYPE_OTA_ABORT = 0x13,
  TYPE_OTA_CONFIRM = 0x14,
  TYPE_OTA_REPLY = 0x15,
};

enum {
  OTA_OK = 0,
  OTA_BAD_STATE = 1,
  OTA_BAD_OFFSET = 2,
  OTA_TOO_LARGE = 3,
  OTA_FLASH_ERROR = 4,
  OTA_BAD_HASH = 5,
  OTA_BAD_IMAGE = 6,
  OTA_BAD_LENGTH = 7,
  OTA_MALFORMED = 8,
};

#define OTA_CHUNK 1024

typedef struct {
  /** Erases the slot not running for `size` bytes. An OTA_* result. */
  int (*begin)(void *ctx, uint32_t size);
  int (*write)(void *ctx, const uint8_t *data, size_t len);
  /** Validates the image and points otadata at it. */
  int (*finish)(void *ctx);
  void (*abort)(void *ctx);
  /** Marks a pending image valid; OTA_BAD_STATE if none is pending. */
  int (*confirm)(void *ctx);
  /** Restarts into the new image (after the reply has gone out). */
  void (*restart)(void *ctx);
  void *ctx;
} ota_backend_t;

typedef struct {
  const ota_backend_t *be;
  bool active;
  uint32_t size;
  uint32_t held;
  uint8_t sha[32];
  sha256_t hash;
} ota_t;

typedef enum { OTA_NOT_MINE, OTA_HANDLED, OTA_CONFIRMED } ota_outcome_t;

void ota_init(ota_t *o, const ota_backend_t *be);
ota_outcome_t ota_handle(ota_t *o, write_fn out, uint8_t type, const uint8_t *p, uint16_t len);
