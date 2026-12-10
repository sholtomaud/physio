// Host tests for main/sha256.c, main/rx.c and main/ota.c against
// docs/protocol.md §7: the golden vectors, the flow and its failures. A fake
// backend stands in for ESP-IDF's OTA API.
//
//   make firmware-test (from the repository root)
#include <stdio.h>
#include <string.h>
#include "ota.h"
#include "rx.h"

static int failures = 0;
static void expect(int ok, const char *what) {
  printf("%s %s\n", ok ? "ok" : "FAIL", what);
  if (!ok) failures++;
}

static uint8_t out[8192];
static size_t out_len = 0;
static void capture(const uint8_t *d, size_t n) {
  memcpy(out + out_len, d, n);
  out_len += n;
}

static void hex(const uint8_t *d, size_t n, char *s) {
  for (size_t i = 0; i < n; i++) sprintf(s + 2 * i, "%02x", d[i]);
}

// Fake backend: a slot of 64 KB.
static struct {
  uint8_t slot[65536];
  size_t written;
  int begun, finished, aborted, restarted, pending, confirmed;
  int fail_write, finish_result;
} fake;
static int f_begin(void *c, uint32_t size) {
  (void)c;
  if (size > sizeof fake.slot) return OTA_TOO_LARGE;
  fake.begun++;
  fake.written = 0;
  return OTA_OK;
}
static int f_write(void *c, const uint8_t *d, size_t n) {
  (void)c;
  if (fake.fail_write) return OTA_FLASH_ERROR;
  memcpy(fake.slot + fake.written, d, n);
  fake.written += n;
  return OTA_OK;
}
static int f_finish(void *c) {
  (void)c;
  fake.finished++;
  return fake.finish_result;
}
static void f_abort(void *c) {
  (void)c;
  fake.aborted++;
}
static int f_confirm(void *c) {
  (void)c;
  if (!fake.pending) return OTA_BAD_STATE;
  fake.pending = 0;
  fake.confirmed++;
  return OTA_OK;
}
static void f_restart(void *c) {
  (void)c;
  fake.restarted++;
}
static const ota_backend_t backend = {f_begin, f_write, f_finish, f_abort, f_confirm, f_restart, NULL};

// rx hands frames to the OTA machine, as main.c does.
static ota_t ota;
static int manifest_requests = 0;
static int frames_seen = 0;
static void on_frame(void *c, uint8_t type, const uint8_t *p, uint16_t len) {
  (void)c;
  frames_seen++;
  ota_handle(&ota, capture, type, p, len);
}
static void on_m(void *c) {
  (void)c;
  manifest_requests++;
}
static const rx_handler_t handler = {on_frame, on_m, NULL};
static rx_t rx;

static void feed_frame(uint8_t type, const uint8_t *p, uint16_t len) {
  // Encode with send_frame into a buffer, then push it through rx.
  size_t before = out_len;
  send_frame(capture, type, p, len);
  uint8_t frame[6 + MAX_PAYLOAD + 2];
  size_t n = out_len - before;
  memcpy(frame, out + before, n);
  out_len = before;
  rx_push(&rx, frame, n, &handler);
}

static int last_reply(uint8_t *request, uint8_t *result, uint32_t *next) {
  // The most recent reply frame in `out` (fixed length: 14 bytes).
  if (out_len < 14) return 0;
  const uint8_t *f = out + out_len - 14;
  if (f[0] != SYNC0 || f[3] != TYPE_OTA_REPLY) return 0;
  *request = f[6];
  *result = f[7];
  *next = (uint32_t)f[8] | ((uint32_t)f[9] << 8) | ((uint32_t)f[10] << 16) | ((uint32_t)f[11] << 24);
  return 1;
}

static void sha_of(const uint8_t *d, size_t n, uint8_t sha[32]) {
  sha256_t s;
  sha256_init(&s);
  sha256_update(&s, d, n);
  sha256_final(&s, sha);
}

static uint8_t begin_payload[36];
static void begin(const uint8_t *image, uint32_t size) {
  begin_payload[0] = (uint8_t)size;
  begin_payload[1] = (uint8_t)(size >> 8);
  begin_payload[2] = (uint8_t)(size >> 16);
  begin_payload[3] = (uint8_t)(size >> 24);
  sha_of(image, size, begin_payload + 4);
  feed_frame(TYPE_OTA_BEGIN, begin_payload, 36);
}

static void data(uint32_t offset, const uint8_t *d, uint16_t n) {
  uint8_t p[4 + OTA_CHUNK];
  p[0] = (uint8_t)offset;
  p[1] = (uint8_t)(offset >> 8);
  p[2] = (uint8_t)(offset >> 16);
  p[3] = (uint8_t)(offset >> 24);
  memcpy(p + 4, d, n);
  feed_frame(TYPE_OTA_DATA, p, (uint16_t)(4 + n));
}

int main(void) {
  char s[200];
  uint8_t sha[32];

  // SHA-256 (FIPS 180-4 examples).
  sha_of((const uint8_t *)"abc", 3, sha);
  hex(sha, 32, s);
  expect(strcmp(s, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad") == 0,
         "SHA-256 of \"abc\"");
  sha_of((const uint8_t *)"", 0, sha);
  hex(sha, 32, s);
  expect(strcmp(s, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855") == 0,
         "SHA-256 of the empty string");
  static const char two_blocks[] = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
  sha_of((const uint8_t *)two_blocks, strlen(two_blocks), sha);
  hex(sha, 32, s);
  expect(strcmp(s, "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1") == 0,
         "SHA-256 across two blocks");

  // Golden vectors (docs/protocol.md §7).
  rx_init(&rx);
  ota_init(&ota, &backend);
  static const uint8_t image4[4] = {0xde, 0xad, 0xbe, 0xef};
  static const uint8_t golden_begin[] = {
      0xa5, 0x5a, 0x01, 0x10, 0x24, 0x00, 0x04, 0x00, 0x00, 0x00, 0x5f, 0x78, 0xc3, 0x32, 0x74,
      0xe4, 0x3f, 0xa9, 0xde, 0x56, 0x59, 0x26, 0x5c, 0x1d, 0x91, 0x7e, 0x25, 0xc0, 0x37, 0x22,
      0xdc, 0xb0, 0xb8, 0xd2, 0x7d, 0xb8, 0xd5, 0xfe, 0xaa, 0x81, 0x39, 0x53, 0xb5, 0x31};
  static const uint8_t golden_reply[] = {0xa5, 0x5a, 0x01, 0x15, 0x06, 0x00, 0x11,
                                         0x00, 0x04, 0x00, 0x00, 0x00, 0x50, 0xbf};
  rx_push(&rx, golden_begin, sizeof golden_begin, &handler);
  expect(ota.active && ota.size == 4 && fake.begun == 1, "the golden begin starts an update of 4 bytes");
  out_len = 0;
  data(0, image4, 4);
  expect(out_len == sizeof golden_reply && memcmp(out, golden_reply, sizeof golden_reply) == 0,
         "the reply to the first data frame is the golden vector");

  // End: SHA-256 checks out, the backend finishes and the hub restarts.
  fake.finish_result = OTA_OK;
  feed_frame(TYPE_OTA_END, NULL, 0);
  uint8_t rq, rs;
  uint32_t next;
  expect(last_reply(&rq, &rs, &next) && rq == TYPE_OTA_END && rs == OTA_OK && next == 4,
         "end answers ok with the length");
  expect(fake.finished == 1 && fake.restarted == 1 && memcmp(fake.slot, image4, 4) == 0,
         "end finishes the slot and restarts");

  // A longer image in chunks, with a resend at the wrong offset.
  static uint8_t img[3000];
  for (size_t i = 0; i < sizeof img; i++) img[i] = (uint8_t)(i * 7);
  begin(img, sizeof img);
  data(0, img, OTA_CHUNK);
  data(0, img, OTA_CHUNK);  // a duplicate: the hub already holds it
  expect(last_reply(&rq, &rs, &next) && rs == OTA_BAD_OFFSET && next == OTA_CHUNK,
         "data at the wrong offset is answered bad-offset with where to resume");
  data(OTA_CHUNK, img + OTA_CHUNK, OTA_CHUNK);
  feed_frame(TYPE_OTA_END, NULL, 0);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_BAD_LENGTH && next == 2 * OTA_CHUNK,
         "end before every byte arrived is bad-length");
  data(2 * OTA_CHUNK, img + 2 * OTA_CHUNK, sizeof img - 2 * OTA_CHUNK);
  int restarts = fake.restarted;
  feed_frame(TYPE_OTA_END, NULL, 0);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_OK && fake.restarted == restarts + 1 &&
             memcmp(fake.slot, img, sizeof img) == 0,
         "a chunked image is written in order and accepted");

  // A wrong hash never switches slots.
  begin(img, sizeof img);
  begin_payload[4] ^= 1;  // the app claims another hash
  feed_frame(TYPE_OTA_BEGIN, begin_payload, 36);
  for (uint32_t at = 0; at < sizeof img; at += OTA_CHUNK)
    data(at, img + at, (uint16_t)(sizeof img - at < OTA_CHUNK ? sizeof img - at : OTA_CHUNK));
  int finished = fake.finished;
  feed_frame(TYPE_OTA_END, NULL, 0);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_BAD_HASH && fake.finished == finished,
         "a SHA-256 mismatch is refused and nothing switches");

  // The backend rejecting the image (ESP-IDF validation) is reported.
  begin(img, sizeof img);
  for (uint32_t at = 0; at < sizeof img; at += OTA_CHUNK)
    data(at, img + at, (uint16_t)(sizeof img - at < OTA_CHUNK ? sizeof img - at : OTA_CHUNK));
  fake.finish_result = OTA_BAD_IMAGE;
  restarts = fake.restarted;
  feed_frame(TYPE_OTA_END, NULL, 0);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_BAD_IMAGE && fake.restarted == restarts,
         "an image ESP-IDF rejects is reported and the hub does not restart");
  fake.finish_result = OTA_OK;

  // Errors and states.
  feed_frame(TYPE_OTA_DATA, (const uint8_t *)"\0\0\0\0x", 5);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_BAD_STATE, "data before begin is bad-state");
  static uint8_t huge[36] = {0x00, 0x00, 0x10, 0x00};  // 1 MB > the fake slot
  feed_frame(TYPE_OTA_BEGIN, huge, 36);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_TOO_LARGE, "an image over the slot is too-large");
  feed_frame(TYPE_OTA_BEGIN, huge, 3);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_MALFORMED, "a short begin is malformed");
  begin(img, sizeof img);
  fake.fail_write = 1;
  data(0, img, 10);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_FLASH_ERROR && !ota.active,
         "a flash error ends the update");
  fake.fail_write = 0;
  begin(img, sizeof img);
  int aborts = fake.aborted;
  feed_frame(TYPE_OTA_ABORT, NULL, 0);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_OK && fake.aborted == aborts + 1 && !ota.active,
         "abort drops a partial update");

  // Confirm.
  feed_frame(TYPE_OTA_CONFIRM, NULL, 0);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_BAD_STATE, "confirm with nothing pending is bad-state");
  fake.pending = 1;
  size_t before = out_len;
  send_frame(capture, TYPE_OTA_CONFIRM, NULL, 0);
  uint8_t cf[8];
  memcpy(cf, out + before, out_len - before);
  out_len = before;
  rx_init(&rx);
  rx_push(&rx, cf, sizeof cf, &handler);
  expect(last_reply(&rq, &rs, &next) && rs == OTA_OK && fake.confirmed == 1, "confirm marks a pending image valid");
  expect(ota_handle(&ota, capture, 0x02, NULL, 0) == OTA_NOT_MINE, "other frame types are not the updater's");

  // rx: 'M' between frames, noise, and a damaged frame.
  rx_init(&rx);
  manifest_requests = 0;
  frames_seen = 0;
  const uint8_t noise[] = {'M', 0x00, 0xa5, 0x13, 'M'};
  rx_push(&rx, noise, sizeof noise, &handler);
  expect(manifest_requests == 2 && frames_seen == 0, "'M' between frames asks for the manifest; noise is skipped");
  cf[7] ^= 0xff;  // break the CRC
  rx_push(&rx, cf, sizeof cf, &handler);
  expect(frames_seen == 0, "a frame with a bad CRC is dropped unanswered");
  cf[7] ^= 0xff;
  rx_push(&rx, cf, 3, &handler);  // split across reads
  rx_push(&rx, cf + 3, sizeof cf - 3, &handler);
  expect(frames_seen == 1, "a frame split across reads is put back together");

  printf("%d failure(s)\n", failures);
  return failures != 0;
}
