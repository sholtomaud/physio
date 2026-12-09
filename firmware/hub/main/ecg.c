// AD8232 ECG front end at 250 Hz on ADC1, with its leads-off outputs.
#include "hub.h"

#if STREAM_ECG
#include "driver/gpio.h"
#include "esp_adc/adc_oneshot.h"

static const int PIN_ECG = 1;  // GPIO 1 is ADC1 channel 0 on the ESP32-S3
static const int PIN_LO_PLUS = 6;
static const int PIN_LO_MINUS = 7;
static const uint64_t ECG_PERIOD_US = 4000;

static block_t ecg;
static adc_oneshot_unit_handle_t adc;
static uint64_t next_at = 0;
static bool leads_off = false;

void ecg_init(void) {
  block_init(&ecg, 1, 25);
  gpio_reset_pin(PIN_LO_PLUS);
  gpio_set_direction(PIN_LO_PLUS, GPIO_MODE_INPUT);
  gpio_reset_pin(PIN_LO_MINUS);
  gpio_set_direction(PIN_LO_MINUS, GPIO_MODE_INPUT);
  adc_oneshot_unit_init_cfg_t unit = {.unit_id = ADC_UNIT_1};
  ESP_ERROR_CHECK(adc_oneshot_new_unit(&unit, &adc));
  adc_oneshot_chan_cfg_t chan = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
  ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, ADC_CHANNEL_0 + (PIN_ECG - 1), &chan));
}

void ecg_poll(uint64_t now) {
  if (now < next_at) return;
  next_at += ECG_PERIOD_US;
  if (now > next_at + ECG_PERIOD_US) next_at = now + ECG_PERIOD_US;  // fell behind
  bool off = gpio_get_level(PIN_LO_PLUS) == 1 || gpio_get_level(PIN_LO_MINUS) == 1;
  if (off != leads_off) {
    leads_off = off;
    send_text(hub_write, TYPE_STATUS, off ? "ECG leads off" : "ECG leads on");
  }
  if (off) {  // no samples while an electrode is off: a gap, not zeros
    block_reset(&ecg);
    return;
  }
  int raw = 0;
  if (adc_oneshot_read(adc, ADC_CHANNEL_0 + (PIN_ECG - 1), &raw) != ESP_OK) {
    block_reset(&ecg);
    return;
  }
  block_add(&ecg, hub_write, raw, now);
}
#else
void ecg_init(void) {}
void ecg_poll(uint64_t now) { (void)now; }
#endif
