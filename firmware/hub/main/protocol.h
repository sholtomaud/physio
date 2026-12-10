// The hub protocol v1 (docs/protocol.md): frames, CRC and sample blocks.
// Plain C with no ESP-IDF dependency, so test/host_test.c builds it with the
// host compiler. Must match src/core/protocol/codec.ts.
#pragma once
#include <stddef.h>
#include <stdint.h>

// scripts/protocol-doc.test.ts checks these constants; check the bytes
// against the golden vector in docs/protocol.md after any change.
enum {
  SYNC0 = 0xA5,
  SYNC1 = 0x5A,
  FRAME_VERSION = 1,
  TYPE_MANIFEST = 0x01,
  TYPE_SAMPLES = 0x02,
  TYPE_STATUS = 0x03,
};
#define MAX_PAYLOAD 4096

/** Where encoded bytes go: USB, BLE, or a buffer in the host test. */
typedef void (*write_fn)(const uint8_t *data, size_t len);

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF; check("123456789") = 0x29B1. */
uint16_t crc_update(uint16_t crc, const uint8_t *data, size_t len);

void send_frame(write_fn out, uint8_t type, const uint8_t *payload, uint16_t len);
void send_text(write_fn out, uint8_t type, const char *text);

#define MAX_BLOCK 25

/** One channel's block of samples: fills, then goes out as a samples frame. */
typedef struct {
  uint8_t channel;
  uint16_t size;
  uint32_t seq;
  uint64_t t0;
  uint16_t filled;
  uint8_t payload[15 + 4 * MAX_BLOCK];
} block_t;

void block_init(block_t *b, uint8_t channel, uint16_t size);
/** Drops a partial block; the gap shows in the next block's t0_us. */
void block_reset(block_t *b);
void block_add(block_t *b, write_fn out, int32_t value, uint64_t at_us);
