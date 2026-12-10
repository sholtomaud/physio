// SHA-256 (FIPS 180-4), small and portable, so the OTA state machine can
// check an image as it arrives and be host-tested. Not constant-time; it
// only hashes firmware images.
#pragma once
#include <stddef.h>
#include <stdint.h>

typedef struct {
  uint32_t h[8];
  uint64_t bytes;
  uint8_t block[64];
  size_t filled;
} sha256_t;

void sha256_init(sha256_t *s);
void sha256_update(sha256_t *s, const uint8_t *data, size_t len);
void sha256_final(sha256_t *s, uint8_t out[32]);
