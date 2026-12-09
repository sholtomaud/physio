// physio hub: ESP32-S3 + HX711 load cell, AD8232 ECG and MAX30102 PPG,
// protocol v1 (docs/protocol.md). Streams raw counts over the native USB
// port (USB Serial/JTAG); calibration happens in the app (#11).
//
// Wiring (hardware/load-cell-hub/README.md): HX711 DOUT -> GPIO 4, SCK -> 5;
// AD8232 OUTPUT -> GPIO 1, LO+ -> 6, LO- -> 7; MAX30102 SDA -> 8, SCL -> 9.
#include "driver/usb_serial_jtag.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hub.h"

// A frame that cannot go out within this time is dropped; the app finds the
// next sync word and the gap shows in seq and t0_us.
static const TickType_t WRITE_TIMEOUT = pdMS_TO_TICKS(20);

void hub_write(const uint8_t *data, size_t len) {
  usb_serial_jtag_write_bytes(data, len, WRITE_TIMEOUT);
}

static void send_manifest(void) { send_text(hub_write, TYPE_MANIFEST, manifest_json()); }

void app_main(void) {
  usb_serial_jtag_driver_config_t usb = {.tx_buffer_size = 4096, .rx_buffer_size = 256};
  ESP_ERROR_CHECK(usb_serial_jtag_driver_install(&usb));

  hx711_init();
  ecg_init();
  bool ppg = max30102_init();

  send_manifest();
#if HAS_PPG
  if (!ppg) send_text(hub_write, TYPE_STATUS, "MAX30102 not found");
#else
  (void)ppg;
#endif

  for (;;) {
    uint8_t cmd;
    while (usb_serial_jtag_read_bytes(&cmd, 1, 0) == 1)
      if (cmd == 'M') send_manifest();

    uint64_t now = (uint64_t)esp_timer_get_time();
    hx711_poll(now);
    ecg_poll(now);
    max30102_poll(now);
    vTaskDelay(1);  // 1 ms tick: lets the idle task run
  }
}
