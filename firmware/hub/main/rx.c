#include "rx.h"

void rx_init(rx_t *rx) { rx->n = 0; }

void rx_push(rx_t *rx, const uint8_t *data, size_t len, const rx_handler_t *h) {
  for (size_t i = 0; i < len; i++) {
    uint8_t b = data[i];
    if (rx->n == 0) {
      if (b == SYNC0)
        rx->buf[rx->n++] = b;
      else if (b == 'M' && h->manifest_request)
        h->manifest_request(h->ctx);
      continue;
    }
    if (rx->n == 1 && b != SYNC1) {
      rx->n = b == SYNC0 ? 1 : 0;
      continue;
    }
    rx->buf[rx->n++] = b;
    if (rx->n < 6) continue;
    uint16_t plen = (uint16_t)(rx->buf[4] | (rx->buf[5] << 8));
    if (plen > MAX_PAYLOAD) {
      rx->n = 0;
      continue;
    }
    if (rx->n < (size_t)6 + plen + 2) continue;
    uint16_t crc = (uint16_t)(rx->buf[6 + plen] | (rx->buf[7 + plen] << 8));
    rx->n = 0;
    if (rx->buf[2] != FRAME_VERSION || crc_update(0xFFFF, rx->buf + 2, 4u + plen) != crc)
      continue;  // damaged or another version: dropped, the app resends
    h->frame(h->ctx, rx->buf[3], rx->buf + 6, plen);
  }
}
