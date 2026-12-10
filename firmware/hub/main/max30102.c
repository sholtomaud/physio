// MAX30102 PPG in SpO2 mode (red and IR) at 100 Hz, 18-bit.
//
// Register map from the MAX30102 datasheet (Maxim 19-7740); check it against
// your module's datasheet before trusting the values below.
#include "hub.h"

#if HAS_PPG
#include "driver/i2c_master.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const int PIN_SDA = 8;
static const int PIN_SCL = 9;
static const uint8_t MAX_ADDR = 0x57;
static const uint8_t REG_FIFO_WR_PTR = 0x04;
static const uint8_t REG_OVF_COUNTER = 0x05;
static const uint8_t REG_FIFO_RD_PTR = 0x06;
static const uint8_t REG_FIFO_DATA = 0x07;
static const uint8_t REG_FIFO_CONFIG = 0x08;
static const uint8_t REG_MODE_CONFIG = 0x09;
static const uint8_t REG_SPO2_CONFIG = 0x0A;
static const uint8_t REG_LED1_PA = 0x0C;  // red
static const uint8_t REG_LED2_PA = 0x0D;  // IR
static const uint8_t REG_PART_ID = 0xFF;
static const uint8_t PART_ID = 0x15;
static const uint64_t PPG_PERIOD_US = 10000;  // 100 Hz
static const int I2C_TIMEOUT_MS = 10;

static i2c_master_dev_handle_t dev;
static bool ok = false;
static uint64_t last_poll = 0;
static block_t red;
static block_t ir;

static bool max_write(uint8_t reg, uint8_t value) {
  uint8_t buf[2] = {reg, value};
  return i2c_master_transmit(dev, buf, 2, I2C_TIMEOUT_MS) == ESP_OK;
}

static bool max_read(uint8_t reg, uint8_t *out, size_t n) {
  return i2c_master_transmit_receive(dev, &reg, 1, out, n, I2C_TIMEOUT_MS) == ESP_OK;
}

bool max30102_init(void) {
  block_init(&red, 2, 10);
  block_init(&ir, 3, 10);
  i2c_master_bus_config_t bus_cfg = {
      .i2c_port = -1,
      .sda_io_num = PIN_SDA,
      .scl_io_num = PIN_SCL,
      .clk_source = I2C_CLK_SRC_DEFAULT,
      .glitch_ignore_cnt = 7,
      .flags.enable_internal_pullup = true,
  };
  i2c_master_bus_handle_t bus;
  if (i2c_new_master_bus(&bus_cfg, &bus) != ESP_OK) return false;
  i2c_device_config_t dev_cfg = {
      .dev_addr_length = I2C_ADDR_BIT_LEN_7,
      .device_address = MAX_ADDR,
      .scl_speed_hz = 400000,
  };
  if (i2c_master_bus_add_device(bus, &dev_cfg, &dev) != ESP_OK) return false;
  uint8_t id = 0;
  if (!max_read(REG_PART_ID, &id, 1) || id != PART_ID) return false;
  max_write(REG_MODE_CONFIG, 0x40);  // reset
  vTaskDelay(pdMS_TO_TICKS(10));
  ok = max_write(REG_FIFO_CONFIG, 0x1F) &&  // no averaging, rollover, almost-full 15
       max_write(REG_SPO2_CONFIG, 0x27) &&  // 4096 nA range, 100 Hz, 411 us (18-bit)
       max_write(REG_LED1_PA, 0x24) &&      // about 7 mA; adjust for your skin and site
       max_write(REG_LED2_PA, 0x24) && max_write(REG_FIFO_WR_PTR, 0) &&
       max_write(REG_OVF_COUNTER, 0) && max_write(REG_FIFO_RD_PTR, 0) &&
       max_write(REG_MODE_CONFIG, 0x03);  // SpO2 mode: red and IR
  return ok;
}

static int32_t read18(const uint8_t *p) {
  return (int32_t)((((uint32_t)p[0] << 16) | ((uint32_t)p[1] << 8) | p[2]) & 0x3FFFF);
}

void max30102_poll(uint64_t now) {
  if (!ok || now - last_poll < 20000) return;  // every 20 ms
  last_poll = now;
  uint8_t ovf = 0, wr = 0, rd = 0;
  if (!max_read(REG_OVF_COUNTER, &ovf, 1)) return;
  if (ovf != 0) {  // the FIFO overflowed: samples lost
    send_text(hub_write, TYPE_STATUS, "MAX30102 FIFO overflow");
    block_reset(&red);
    block_reset(&ir);
  }
  if (!max_read(REG_FIFO_WR_PTR, &wr, 1) || !max_read(REG_FIFO_RD_PTR, &rd, 1)) return;
  int n = (wr - rd) & 0x1F;
  // The oldest of n samples was taken (n - 1) periods ago.
  for (int i = 0; i < n; i++) {
    uint8_t s[6];
    if (!max_read(REG_FIFO_DATA, s, sizeof s)) return;
    uint64_t at = now - (uint64_t)(n - 1 - i) * PPG_PERIOD_US;
    block_add(&red, hub_write, read18(s), at);
    block_add(&ir, hub_write, read18(s + 3), at);
  }
}
#else
bool max30102_init(void) { return false; }
void max30102_poll(uint64_t now) { (void)now; }
#endif
