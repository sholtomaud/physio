// physio hub: ESP32-S3 + HX711 load cell, AD8232 ECG and MAX30102 PPG,
// protocol v1 (docs/protocol.md). Streams raw counts over the native USB
// port (USB Serial/JTAG); calibration happens in the app (#11). Takes
// firmware updates over the same link into the other app slot (§7, #69).
//
// Wiring (hardware/load-cell-hub/README.md): HX711 DOUT -> GPIO 4, SCK -> 5;
// AD8232 OUTPUT -> GPIO 1, LO+ -> 6, LO- -> 7; MAX30102 SDA -> 8, SCL -> 9.
#include "driver/usb_serial_jtag.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hub.h"
#include "rx.h"

// A frame that cannot go out within this time is dropped; the app finds the
// next sync word and the gap shows in seq and t0_us.
static const TickType_t WRITE_TIMEOUT = pdMS_TO_TICKS(20);
// A new image must be confirmed by the app within this time (§7 step 4).
static const uint64_t CONFIRM_TIMEOUT_US = 120ULL * 1000 * 1000;

void hub_write(const uint8_t *data, size_t len) {
  usb_serial_jtag_write_bytes(data, len, WRITE_TIMEOUT);
}

static void send_manifest(void) { send_text(hub_write, TYPE_MANIFEST, manifest_json()); }

static ota_t ota;
static rx_t rx;

static void on_frame(void *ctx, uint8_t type, const uint8_t *p, uint16_t len) {
  (void)ctx;
  if (ota_handle(&ota, hub_write, type, p, len) == OTA_CONFIRMED) send_manifest();
}

static void on_manifest_request(void *ctx) {
  (void)ctx;
  send_manifest();
}

static const rx_handler_t RX_HANDLER = {on_frame, on_manifest_request, NULL};

// A new image proves its sensors respond before it streams (§7 step 4).
static void self_test(bool ppg) {
  const char *failed = NULL;
  if (!hx711_responds(500)) failed = "HX711";
#if HAS_PPG
  if (!ppg) failed = "MAX30102";
#else
  (void)ppg;
#endif
  if (failed) {
    send_text(hub_write, TYPE_STATUS, "Self-test failed; rolling back");
    vTaskDelay(pdMS_TO_TICKS(100));
    ota_roll_back();  // reboots into the previous slot
  }
}

void app_main(void) {
  usb_serial_jtag_driver_config_t usb = {.tx_buffer_size = 4096, .rx_buffer_size = 4096};
  ESP_ERROR_CHECK(usb_serial_jtag_driver_install(&usb));
  rx_init(&rx);
  ota_init(&ota, &ESP_OTA_BACKEND);

  hx711_init();
  ecg_init();
  bool ppg = max30102_init();
  bool pending = ota_pending_verify();
  if (pending) self_test(ppg);
  uint64_t booted = (uint64_t)esp_timer_get_time();

  send_manifest();
#if HAS_PPG
  if (!ppg) send_text(hub_write, TYPE_STATUS, "MAX30102 not found");
#endif

  static uint8_t in[512];
  for (;;) {
    int n;
    while ((n = usb_serial_jtag_read_bytes(in, sizeof in, 0)) > 0)
      rx_push(&rx, in, (size_t)n, &RX_HANDLER);

    uint64_t now = (uint64_t)esp_timer_get_time();
    if (pending && !ota_pending_verify()) pending = false;  // confirmed
    if (pending && now - booted > CONFIRM_TIMEOUT_US) {
      send_text(hub_write, TYPE_STATUS, "Update not confirmed; rolling back");
      vTaskDelay(pdMS_TO_TICKS(100));
      ota_roll_back();
    }
    hx711_poll(now);
    ecg_poll(now);
    max30102_poll(now);
    vTaskDelay(1);  // 1 ms tick: lets the idle task run
  }
}
