#include "ota.h"
#include <string.h>

static uint32_t get_u32(const uint8_t *p) {
  return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

static void reply(write_fn out, uint8_t request, uint8_t result, uint32_t next) {
  uint8_t p[6] = {request, result, (uint8_t)next, (uint8_t)(next >> 8), (uint8_t)(next >> 16),
                  (uint8_t)(next >> 24)};
  send_frame(out, TYPE_OTA_REPLY, p, sizeof p);
}

void ota_init(ota_t *o, const ota_backend_t *be) {
  memset(o, 0, sizeof *o);
  o->be = be;
}

static void drop(ota_t *o) {
  if (o->active) o->be->abort(o->be->ctx);
  o->active = false;
  o->held = 0;
}

ota_outcome_t ota_handle(ota_t *o, write_fn out, uint8_t type, const uint8_t *p, uint16_t len) {
  const ota_backend_t *be = o->be;
  switch (type) {
    case TYPE_OTA_BEGIN: {
      if (len != 36) {
        reply(out, type, OTA_MALFORMED, o->held);
        return OTA_HANDLED;
      }
      drop(o);  // a begin during an update starts over
      uint32_t size = get_u32(p);
      int r = size == 0 ? OTA_TOO_LARGE : be->begin(be->ctx, size);
      if (r == OTA_OK) {
        o->active = true;
        o->size = size;
        memcpy(o->sha, p + 4, 32);
        sha256_init(&o->hash);
      }
      reply(out, type, (uint8_t)r, 0);
      return OTA_HANDLED;
    }
    case TYPE_OTA_DATA: {
      if (!o->active) {
        reply(out, type, OTA_BAD_STATE, 0);
        return OTA_HANDLED;
      }
      if (len < 5 || len > 4 + OTA_CHUNK) {
        reply(out, type, OTA_MALFORMED, o->held);
        return OTA_HANDLED;
      }
      uint32_t offset = get_u32(p);
      uint32_t n = len - 4u;
      if (offset != o->held) {
        reply(out, type, OTA_BAD_OFFSET, o->held);
        return OTA_HANDLED;
      }
      if (o->held + n > o->size) {
        reply(out, type, OTA_TOO_LARGE, o->held);
        return OTA_HANDLED;
      }
      int r = be->write(be->ctx, p + 4, n);
      if (r != OTA_OK) {
        drop(o);
        reply(out, type, (uint8_t)r, 0);
        return OTA_HANDLED;
      }
      sha256_update(&o->hash, p + 4, n);
      o->held += n;
      reply(out, type, OTA_OK, o->held);
      return OTA_HANDLED;
    }
    case TYPE_OTA_END: {
      if (!o->active) {
        reply(out, type, OTA_BAD_STATE, 0);
        return OTA_HANDLED;
      }
      if (o->held != o->size) {
        reply(out, type, OTA_BAD_LENGTH, o->held);
        return OTA_HANDLED;
      }
      uint8_t sha[32];
      uint32_t held = o->held;
      sha256_final(&o->hash, sha);
      if (memcmp(sha, o->sha, 32) != 0) {
        drop(o);
        reply(out, type, OTA_BAD_HASH, held);
        return OTA_HANDLED;
      }
      int r = be->finish(be->ctx);
      o->active = false;
      o->held = 0;
      reply(out, type, (uint8_t)r, held);
      if (r == OTA_OK) be->restart(be->ctx);
      return OTA_HANDLED;
    }
    case TYPE_OTA_ABORT:
      drop(o);
      reply(out, type, OTA_OK, 0);
      return OTA_HANDLED;
    case TYPE_OTA_CONFIRM: {
      int r = be->confirm(be->ctx);
      reply(out, type, (uint8_t)r, o->held);
      return r == OTA_OK ? OTA_CONFIRMED : OTA_HANDLED;
    }
    default:
      return OTA_NOT_MINE;
  }
}
