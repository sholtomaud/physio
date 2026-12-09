// The OTA backend on the hub: ESP-IDF's app_update API over the two slots in
// partitions.csv (#69). The protocol is in ota.c; this maps it to flash.
#include <stdio.h>
#include "esp_ota_ops.h"
#include "esp_secure_boot.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hub.h"
#include "ota.h"

static const esp_partition_t *target;
static esp_ota_handle_t handle;
static bool open_handle = false;

static int result_of(esp_err_t err) {
  switch (err) {
    case ESP_OK:
      return OTA_OK;
    case ESP_ERR_INVALID_SIZE:
      return OTA_TOO_LARGE;
    case ESP_ERR_OTA_VALIDATE_FAILED:
    case ESP_ERR_OTA_SMALL_SEC_VER:
    case ESP_ERR_OTA_SPI_MODE_MISMATCH:
      return OTA_BAD_IMAGE;
    case ESP_ERR_OTA_ROLLBACK_INVALID_STATE:
    case ESP_ERR_OTA_ALREADY_IN_PROGRESS:
      return OTA_BAD_STATE;
    default:
      return OTA_FLASH_ERROR;
  }
}

static int esp_begin(void *ctx, uint32_t size) {
  (void)ctx;
  target = esp_ota_get_next_update_partition(NULL);
  if (!target) return OTA_FLASH_ERROR;
  if (size > target->size) return OTA_TOO_LARGE;
  // Erases only what the image needs; seconds for a large image.
  esp_err_t err = esp_ota_begin(target, size, &handle);
  open_handle = err == ESP_OK;
  return result_of(err);
}

static int esp_write(void *ctx, const uint8_t *data, size_t len) {
  (void)ctx;
  esp_err_t err = esp_ota_write(handle, data, len);
  if (err != ESP_OK) open_handle = false;  // esp_ota_write aborts on error
  return result_of(err);
}

static int esp_finish(void *ctx) {
  (void)ctx;
  open_handle = false;
  esp_err_t err = esp_ota_end(handle);  // validates the image
  if (err == ESP_OK) err = esp_ota_set_boot_partition(target);
  return result_of(err);
}

static void esp_abort_update(void *ctx) {
  (void)ctx;
  if (open_handle) esp_ota_abort(handle);
  open_handle = false;
}

static int esp_confirm(void *ctx) {
  (void)ctx;
  esp_ota_img_states_t state;
  if (esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) != ESP_OK ||
      state != ESP_OTA_IMG_PENDING_VERIFY)
    return OTA_BAD_STATE;
  return result_of(esp_ota_mark_app_valid_cancel_rollback());
}

static void esp_restart_hub(void *ctx) {
  (void)ctx;
  vTaskDelay(pdMS_TO_TICKS(100));  // let the reply leave the USB buffer
  esp_restart();
}

const ota_backend_t ESP_OTA_BACKEND = {esp_begin, esp_write, esp_finish, esp_abort_update,
                                       esp_confirm, esp_restart_hub, NULL};

bool ota_pending_verify(void) {
  esp_ota_img_states_t state;
  return esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
         state == ESP_OTA_IMG_PENDING_VERIFY;
}

void ota_roll_back(void) { esp_ota_mark_app_invalid_rollback_and_reboot(); }

static void version_of(const esp_partition_t *p, char *out, size_t n) {
  esp_app_desc_t desc;
  if (p && esp_ota_get_partition_description(p, &desc) == ESP_OK)
    snprintf(out, n, "\"%s\"", desc.version);
  else
    snprintf(out, n, "null");
}

// SHA-256 of the public key that signed the running app: the key every
// update must be signed with (#70). null if the running app is unsigned.
static void signing_key(char *out, size_t n) {
  esp_image_sig_public_key_digests_t digests = {0};
  if (esp_secure_boot_get_signature_blocks_for_running_app(true, &digests) != ESP_OK ||
      digests.num_digests == 0) {
    snprintf(out, n, "null");
    return;
  }
  size_t at = (size_t)snprintf(out, n, "\"");
  for (int i = 0; i < 32 && at + 3 < n; i++)
    at += (size_t)snprintf(out + at, n - at, "%02x", digests.key_digests[0][i]);
  snprintf(out + at, n - at, "\"");
}

void ota_manifest_json(char *out, size_t n) {
  const esp_partition_t *running = esp_ota_get_running_partition();
  const esp_partition_t *other = esp_ota_get_next_update_partition(NULL);
  char previous[48];
  char rolled_back[48];
  char key[72];
  version_of(other, previous, sizeof previous);
  version_of(esp_ota_get_last_invalid_partition(), rolled_back, sizeof rolled_back);
  signing_key(key, sizeof key);
  snprintf(out, n,
           "{\"slot\":\"%s\",\"state\":\"%s\",\"previous\":%s,\"rolledBack\":%s,"
           "\"signingKey\":%s}",
           running->label, ota_pending_verify() ? "pending-verify" : "valid", previous, rolled_back,
           key);
}
