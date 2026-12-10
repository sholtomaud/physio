// Host test for main/protocol.c: builds with the host's C compiler and checks
// the CRC check value and the golden vector in docs/protocol.md, which
// src/core/protocol/codec.test.ts checks for the app's encoder.
//
//   cc -std=c11 -Wall -Wextra -Werror -Imain main/protocol.c test/host_test.c -o build-host/host_test
#include <stdio.h>
#include <string.h>
#include "protocol.h"

static uint8_t out[512];
static size_t out_len = 0;
static int failures = 0;

static void capture(const uint8_t *data, size_t len) {
  memcpy(out + out_len, data, len);
  out_len += len;
}

static void expect(int ok, const char *what) {
  printf("%s %s\n", ok ? "ok" : "FAIL", what);
  if (!ok) failures++;
}

int main(void) {
  const uint8_t check[] = "123456789";
  expect(crc_update(0xFFFF, check, 9) == 0x29B1, "CRC-16/CCITT-FALSE check value 0x29B1");

  // Golden vector: channel 2, seq 7, t0 1 000 000 us, samples [1, -1].
  static const uint8_t golden[] = {
      0xa5, 0x5a, 0x01, 0x02, 0x17, 0x00, 0x02, 0x07, 0x00, 0x00, 0x00, 0x40, 0x42, 0x0f, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xd3, 0xf6};
  block_t b;
  block_init(&b, 2, 2);
  b.seq = 7;
  block_add(&b, capture, 1, 1000000);
  expect(out_len == 0, "a block waits until it is full");
  block_add(&b, capture, -1, 1010000);
  expect(out_len == sizeof golden && memcmp(out, golden, sizeof golden) == 0,
         "a full block is the golden vector");
  expect(b.seq == 8 && b.filled == 0, "the block moves to the next seq");

  // A reset drops the partial block; the next block starts at its own time.
  out_len = 0;
  block_add(&b, capture, 5, 2000000);
  block_reset(&b);
  block_add(&b, capture, 6, 3000000);
  block_add(&b, capture, 7, 3010000);
  expect(out_len == sizeof golden,
         "a reset block still sends one frame");
  uint64_t t0 = 0;
  for (int i = 0; i < 8; i++) t0 |= (uint64_t)out[6 + 5 + i] << (8 * i);
  expect(t0 == 3000000, "after a reset, t0_us is the first new sample's time");

  // Status text.
  out_len = 0;
  send_text(capture, TYPE_STATUS, "HX711 not ready");
  expect(out_len == 6 + 15 + 2 && out[3] == 0x03 && out[4] == 15,
         "status frames carry the text");

  // block_init clamps to MAX_BLOCK, so the payload buffer cannot overflow.
  block_init(&b, 0, 1000);
  expect(b.size == MAX_BLOCK, "block size is clamped to MAX_BLOCK");

  printf("%d failure(s)\n", failures);
  return failures != 0;
}
