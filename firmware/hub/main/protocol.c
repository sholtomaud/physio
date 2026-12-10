#include "protocol.h"
#include <string.h>

uint16_t crc_update(uint16_t crc, const uint8_t *data, size_t len) {
  for (size_t i = 0; i < len; i++) {
    crc ^= (uint16_t)data[i] << 8;
    for (int b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}

void send_frame(write_fn out, uint8_t type, const uint8_t *payload, uint16_t len) {
  uint8_t head[6] = {SYNC0, SYNC1, FRAME_VERSION, type, (uint8_t)(len & 0xFF),
                     (uint8_t)(len >> 8)};
  uint16_t crc = crc_update(0xFFFF, head + 2, 4);
  crc = crc_update(crc, payload, len);
  uint8_t tail[2] = {(uint8_t)(crc & 0xFF), (uint8_t)(crc >> 8)};
  out(head, sizeof head);
  out(payload, len);
  out(tail, sizeof tail);
}

void send_text(write_fn out, uint8_t type, const char *text) {
  send_frame(out, type, (const uint8_t *)text, (uint16_t)strlen(text));
}

static void put_u32(uint8_t *p, uint32_t v) {
  for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i));
}

static void put_u64(uint8_t *p, uint64_t v) {
  for (int i = 0; i < 8; i++) p[i] = (uint8_t)(v >> (8 * i));
}

void block_init(block_t *b, uint8_t channel, uint16_t size) {
  memset(b, 0, sizeof *b);
  b->channel = channel;
  b->size = size > MAX_BLOCK ? MAX_BLOCK : size;
}

void block_reset(block_t *b) { b->filled = 0; }

void block_add(block_t *b, write_fn out, int32_t value, uint64_t at_us) {
  if (b->filled == 0) b->t0 = at_us;
  put_u32(b->payload + 15 + 4 * b->filled, (uint32_t)value);
  if (++b->filled < b->size) return;
  b->payload[0] = b->channel;
  put_u32(b->payload + 1, b->seq);
  put_u64(b->payload + 5, b->t0);
  b->payload[13] = (uint8_t)(b->size & 0xFF);
  b->payload[14] = (uint8_t)(b->size >> 8);
  send_frame(out, TYPE_SAMPLES, b->payload, (uint16_t)(15 + 4 * b->size));
  b->seq++;
  b->filled = 0;
}
