// physio hub: ESP32-S3 + HX711 load cell, AD8232 ECG and MAX30102 PPG,
// protocol v1 (docs/protocol.md).
//
// Board: ESP32-S3 DevKitC-1, "USB CDC On Boot: Enabled".
// HX711 RATE pin high (80 SPS). DOUT -> GPIO 4, SCK -> GPIO 5.
// AD8232 OUTPUT -> GPIO 1 (ADC1), LO+ -> GPIO 6, LO- -> GPIO 7.
// MAX30102 SDA -> GPIO 8, SCL -> GPIO 9 (3V3 logic).
// Streams raw counts; calibration happens in the app (#11).
//
// The frame layout and CRC must match src/core/protocol/codec.ts.
// scripts/protocol-doc.test.ts checks the constants below; check the bytes
// against the golden vector in docs/protocol.md after any change.

#include <Arduino.h>
#include <Wire.h>

static const uint8_t SYNC0 = 0xA5;
static const uint8_t SYNC1 = 0x5A;
static const uint8_t FRAME_VERSION = 1;
static const uint8_t TYPE_MANIFEST = 0x01;
static const uint8_t TYPE_SAMPLES = 0x02;
static const uint8_t TYPE_STATUS = 0x03;

// ---- Build options: edit for your build -----------------------------------
//
// Isolation (DV-6, hardware/load-cell-hub/README.md §2.3). This firmware
// talks over USB, so the ECG electrodes are wired to the computer unless a
// USB isolator sits between them. Set HUB_ISOLATED_USB to 1 only when the
// hub is connected through one (ADuM3160 or ADuM4160). With 0, the ECG
// channel is left out of the manifest and never sampled, and the app would
// refuse it anyway.
#define HUB_ISOLATED_USB 1
// Fitted front ends. A missing one is left out of the manifest.
#define HAS_ECG 1
#define HAS_PPG 1

#if HUB_ISOLATED_USB
#define ISOLATION_JSON "{\"kind\":\"isolated-usb\",\"note\":\"ADuM3160\"}"
#else
#define ISOLATION_JSON "{\"kind\":\"none\",\"note\":\"USB without an isolator\"}"
#endif
#define STREAM_ECG (HAS_ECG && HUB_ISOLATED_USB)

static const char MANIFEST[] =
    "{\"protocol\":1,\"hub\":\"hub-01\",\"firmware\":\"0.2.0\","
    "\"isolation\":" ISOLATION_JSON ","
    "\"channels\":["
    "{\"id\":0,\"sensor\":\"HX711\",\"quantity\":\"force\","
    "\"unit\":\"count\",\"fs\":80,\"adcBits\":24,\"calibrationId\":null}"
#if STREAM_ECG
    ",{\"id\":1,\"sensor\":\"AD8232\",\"quantity\":\"ecg\","
    "\"unit\":\"count\",\"fs\":250,\"adcBits\":12,\"calibrationId\":null}"
#endif
#if HAS_PPG
    ",{\"id\":2,\"sensor\":\"MAX30102\",\"quantity\":\"ppg-red\","
    "\"unit\":\"count\",\"fs\":100,\"adcBits\":18,\"calibrationId\":null}"
    ",{\"id\":3,\"sensor\":\"MAX30102\",\"quantity\":\"ppg-ir\","
    "\"unit\":\"count\",\"fs\":100,\"adcBits\":18,\"calibrationId\":null}"
#endif
    "]}";

static const int PIN_DOUT = 4;
static const int PIN_SCK = 5;
static const int PIN_ECG = 1;
static const int PIN_LO_PLUS = 6;
static const int PIN_LO_MINUS = 7;
static const int PIN_SDA = 8;
static const int PIN_SCL = 9;

// CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF; check("123456789") = 0x29B1.
static uint16_t crcUpdate(uint16_t crc, const uint8_t *data, size_t len) {
  for (size_t i = 0; i < len; i++) {
    crc ^= (uint16_t)data[i] << 8;
    for (int b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}

static void sendFrame(uint8_t type, const uint8_t *payload, uint16_t len) {
  uint8_t head[6] = {SYNC0, SYNC1, FRAME_VERSION, type,
                     (uint8_t)(len & 0xFF), (uint8_t)(len >> 8)};
  uint16_t crc = crcUpdate(0xFFFF, head + 2, 4);
  crc = crcUpdate(crc, payload, len);
  uint8_t tail[2] = {(uint8_t)(crc & 0xFF), (uint8_t)(crc >> 8)};
  Serial.write(head, sizeof head);
  Serial.write(payload, len);
  Serial.write(tail, sizeof tail);
}

static void sendText(uint8_t type, const char *text) {
  sendFrame(type, (const uint8_t *)text, (uint16_t)strlen(text));
}

static void putU32(uint8_t *p, uint32_t v) {
  for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i));
}

static void putU64(uint8_t *p, uint64_t v) {
  for (int i = 0; i < 8; i++) p[i] = (uint8_t)(v >> (8 * i));
}

// One channel's block of samples: fills, then sends as a samples frame.
static const uint16_t MAX_BLOCK = 25;
struct Block {
  uint8_t channel;
  uint16_t size;
  uint32_t seq;
  uint64_t t0;
  uint16_t filled;
  uint8_t payload[15 + 4 * MAX_BLOCK];
};

static void blockReset(Block *b) { b->filled = 0; }  // the gap shows in t0_us

static void blockAdd(Block *b, int32_t value, uint64_t at) {
  if (b->filled == 0) b->t0 = at;
  putU32(b->payload + 15 + 4 * b->filled, (uint32_t)value);
  if (++b->filled < b->size) return;
  b->payload[0] = b->channel;
  putU32(b->payload + 1, b->seq);
  putU64(b->payload + 5, b->t0);
  b->payload[13] = (uint8_t)(b->size & 0xFF);
  b->payload[14] = (uint8_t)(b->size >> 8);
  sendFrame(TYPE_SAMPLES, b->payload, (uint16_t)(15 + 4 * b->size));
  b->seq++;
  b->filled = 0;
}

// 8 samples at 80 SPS: 10 frames a second, for each channel at its rate.
static Block force = {0, 8, 0, 0, 0, {0}};
#if STREAM_ECG
static Block ecg = {1, 25, 0, 0, 0, {0}};
#endif
#if HAS_PPG
static Block red = {2, 10, 0, 0, 0, {0}};
static Block ir = {3, 10, 0, 0, 0, {0}};
#endif

// ---- HX711 ----------------------------------------------------------------

// Reads one HX711 conversion (channel A, gain 128) once DOUT is low.
static int32_t readHx711() {
  uint32_t raw = 0;
  noInterrupts();
  for (int i = 0; i < 24; i++) {
    digitalWrite(PIN_SCK, HIGH);
    delayMicroseconds(1);
    raw = (raw << 1) | (uint32_t)digitalRead(PIN_DOUT);
    digitalWrite(PIN_SCK, LOW);
    delayMicroseconds(1);
  }
  digitalWrite(PIN_SCK, HIGH);  // 25th pulse: channel A, gain 128 next time
  delayMicroseconds(1);
  digitalWrite(PIN_SCK, LOW);
  interrupts();
  if (raw & 0x800000) raw |= 0xFF000000;  // sign-extend 24 to 32 bits
  return (int32_t)raw;
}

static uint64_t hxLastReady = 0;
static bool hxReported = false;

static void pollForce(uint64_t now) {
  if (digitalRead(PIN_DOUT) == HIGH) {  // no conversion ready yet
    if (!hxReported && now - hxLastReady > 200000) {
      sendText(TYPE_STATUS, "HX711 not ready");
      hxReported = true;
      blockReset(&force);
    }
    return;
  }
  hxLastReady = now;
  hxReported = false;
  blockAdd(&force, readHx711(), now);
}

// ---- AD8232 ECG at 250 Hz -------------------------------------------------

#if STREAM_ECG
static const uint64_t ECG_PERIOD_US = 4000;
static uint64_t ecgNext = 0;
static bool leadsOff = false;

static void pollEcg(uint64_t now) {
  if (now < ecgNext) return;
  ecgNext += ECG_PERIOD_US;
  if (now > ecgNext + ECG_PERIOD_US) ecgNext = now + ECG_PERIOD_US;  // fell behind
  bool off = digitalRead(PIN_LO_PLUS) == HIGH || digitalRead(PIN_LO_MINUS) == HIGH;
  if (off != leadsOff) {
    leadsOff = off;
    sendText(TYPE_STATUS, off ? "ECG leads off" : "ECG leads on");
  }
  if (off) {  // no samples while an electrode is off: a gap, not zeros
    blockReset(&ecg);
    return;
  }
  blockAdd(&ecg, analogRead(PIN_ECG), now);
}
#endif

// ---- MAX30102 PPG, SpO2 mode, 100 Hz --------------------------------------
//
// Register map from the MAX30102 datasheet (Maxim 19-7740); check it against
// your module's datasheet before trusting the values below.

#if HAS_PPG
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

static bool ppgOk = false;
static uint64_t ppgLastPoll = 0;

static void maxWrite(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(MAX_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

static uint8_t maxRead(uint8_t reg) {
  Wire.beginTransmission(MAX_ADDR);
  Wire.write(reg);
  Wire.endTransmission(false);
  Wire.requestFrom(MAX_ADDR, (uint8_t)1);
  return Wire.available() ? (uint8_t)Wire.read() : 0;
}

static bool ppgBegin() {
  Wire.begin(PIN_SDA, PIN_SCL);
  if (maxRead(REG_PART_ID) != PART_ID) return false;
  maxWrite(REG_MODE_CONFIG, 0x40);  // reset
  delay(10);
  maxWrite(REG_FIFO_CONFIG, 0x1F);  // no averaging, rollover, almost-full 15
  maxWrite(REG_SPO2_CONFIG, 0x27);  // 4096 nA range, 100 Hz, 411 us (18-bit)
  maxWrite(REG_LED1_PA, 0x24);      // about 7 mA; adjust for your skin and site
  maxWrite(REG_LED2_PA, 0x24);
  maxWrite(REG_FIFO_WR_PTR, 0);
  maxWrite(REG_OVF_COUNTER, 0);
  maxWrite(REG_FIFO_RD_PTR, 0);
  maxWrite(REG_MODE_CONFIG, 0x03);  // SpO2 mode: red and IR
  return true;
}

static uint32_t read18(void) {
  uint32_t v = (uint32_t)Wire.read() << 16;
  v |= (uint32_t)Wire.read() << 8;
  v |= (uint32_t)Wire.read();
  return v & 0x3FFFF;
}

static void pollPpg(uint64_t now) {
  if (!ppgOk || now - ppgLastPoll < 20000) return;  // every 20 ms
  ppgLastPoll = now;
  if (maxRead(REG_OVF_COUNTER) != 0) {  // the FIFO overflowed: samples lost
    sendText(TYPE_STATUS, "MAX30102 FIFO overflow");
    blockReset(&red);
    blockReset(&ir);
  }
  int n = (maxRead(REG_FIFO_WR_PTR) - maxRead(REG_FIFO_RD_PTR)) & 0x1F;
  // The oldest of n samples was taken (n - 1) periods ago.
  for (int i = 0; i < n; i++) {
    Wire.beginTransmission(MAX_ADDR);
    Wire.write(REG_FIFO_DATA);
    Wire.endTransmission(false);
    Wire.requestFrom(MAX_ADDR, (uint8_t)6);
    if (Wire.available() < 6) return;
    uint64_t at = now - (uint64_t)(n - 1 - i) * PPG_PERIOD_US;
    blockAdd(&red, (int32_t)read18(), at);
    blockAdd(&ir, (int32_t)read18(), at);
  }
}
#endif

void setup() {
  pinMode(PIN_DOUT, INPUT);
  pinMode(PIN_SCK, OUTPUT);
  digitalWrite(PIN_SCK, LOW);
#if STREAM_ECG
  pinMode(PIN_LO_PLUS, INPUT);
  pinMode(PIN_LO_MINUS, INPUT);
  analogReadResolution(12);
#endif
  Serial.begin(115200);
#if HAS_PPG
  ppgOk = ppgBegin();
#endif
  sendText(TYPE_MANIFEST, MANIFEST);
#if HAS_PPG
  if (!ppgOk) sendText(TYPE_STATUS, "MAX30102 not found");
#endif
}

void loop() {
  while (Serial.available() > 0)
    if (Serial.read() == 'M') sendText(TYPE_MANIFEST, MANIFEST);

  uint64_t now = (uint64_t)esp_timer_get_time();
  pollForce(now);
#if STREAM_ECG
  pollEcg(now);
#endif
#if HAS_PPG
  pollPpg(now);
#endif
}
