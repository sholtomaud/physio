// Frames from the app (docs/protocol.md §1, §7): scans for the sync word,
// checks the CRC, and hands complete frames on. A lone 'M' between frames
// asks for the manifest. Damaged frames are dropped unanswered, so the app
// resends. Plain C, host-tested.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "protocol.h"

typedef struct {
  void (*frame)(void *ctx, uint8_t type, const uint8_t *payload, uint16_t len);
  void (*manifest_request)(void *ctx);
  void *ctx;
} rx_handler_t;

typedef struct {
  uint8_t buf[6 + MAX_PAYLOAD + 2];
  size_t n;
} rx_t;

void rx_init(rx_t *rx);
void rx_push(rx_t *rx, const uint8_t *data, size_t len, const rx_handler_t *h);
