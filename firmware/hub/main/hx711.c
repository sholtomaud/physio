// HX711 load-cell amplifier, channel A, gain 128, RATE pin high (80 SPS).
#include "driver/gpio.h"
#include "esp_rom_sys.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hub.h"

static const int PIN_DOUT = 4;
static const int PIN_SCK = 5;

// 8 samples at 80 SPS: 10 frames a second.
static block_t force;
static uint64_t last_ready = 0;
static bool reported = false;
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

void hx711_init(void) {
  block_init(&force, 0, 8);
  gpio_reset_pin(PIN_DOUT);
  gpio_set_direction(PIN_DOUT, GPIO_MODE_INPUT);
  gpio_reset_pin(PIN_SCK);
  gpio_set_direction(PIN_SCK, GPIO_MODE_OUTPUT);
  gpio_set_level(PIN_SCK, 0);
}

bool hx711_responds(int timeout_ms) {
  for (int waited = 0; waited < timeout_ms; waited++) {
    if (gpio_get_level(PIN_DOUT) == 0) return true;
    vTaskDelay(pdMS_TO_TICKS(1));
  }
  return false;
}

// Reads one conversion once DOUT is low. SCK high for over 60 us powers the
// chip down, so the clocking runs with interrupts off.
static int32_t read_hx711(void) {
  uint32_t raw = 0;
  portENTER_CRITICAL(&mux);
  for (int i = 0; i < 24; i++) {
    gpio_set_level(PIN_SCK, 1);
    esp_rom_delay_us(1);
    raw = (raw << 1) | (uint32_t)gpio_get_level(PIN_DOUT);
    gpio_set_level(PIN_SCK, 0);
    esp_rom_delay_us(1);
  }
  gpio_set_level(PIN_SCK, 1);  // 25th pulse: channel A, gain 128 next time
  esp_rom_delay_us(1);
  gpio_set_level(PIN_SCK, 0);
  portEXIT_CRITICAL(&mux);
  if (raw & 0x800000) raw |= 0xFF000000;  // sign-extend 24 to 32 bits
  return (int32_t)raw;
}

void hx711_poll(uint64_t now) {
  if (gpio_get_level(PIN_DOUT) == 1) {  // no conversion ready yet
    if (!reported && now - last_ready > 200000) {
      send_text(hub_write, TYPE_STATUS, "HX711 not ready");
      reported = true;
      block_reset(&force);
    }
    return;
  }
  last_ready = now;
  reported = false;
  block_add(&force, hub_write, read_hx711(), now);
}
