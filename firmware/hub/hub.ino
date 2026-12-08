// physio load-cell hub: ESP32-S3 + HX711, protocol v1 (docs/protocol.md).
//
// Board: ESP32-S3 DevKitC-1, "USB CDC On Boot: Enabled".
// HX711 RATE pin high (80 SPS). DOUT -> GPIO 4, SCK -> GPIO 5.
// Streams raw counts; calibration happens in the app (#11).
//
// The frame layout and CRC must match src/core/protocol/codec.ts.
// scripts/protocol-doc.test.ts checks the constants below; check the bytes
// against the golden vector in docs/protocol.md after any change.

#include <Arduino.h>

static const uint8_t SYNC0 = 0xA5;
static const uint8_t SYNC1 = 0x5A;
static const uint8_t FRAME_VERSION = 1;
static const uint8_t TYPE_MANIFEST = 0x01;
static const uint8_t TYPE_SAMPLES = 0x02;
static const uint8_t TYPE_STATUS = 0x03;

static const int PIN_DOUT = 4;
static const int PIN_SCK = 5;
static const uint8_t CHANNEL = 0;
static const uint16_t BLOCK = 8;  // 8 samples at 80 SPS: 10 frames a second

// Edit hub and isolation for your build. "battery" only if the hub has no
// path to mains while connected; see docs/safety-and-regulatory.md.
static const char MANIFEST[] =
    "{\"protocol\":1,\"hub\":\"hub-01\",\"firmware\":\"0.1.0\","
    "\"isolation\":{\"kind\":\"isolated-usb\",\"note\":\"ADuM3160\"},"
    "\"channels\":[{\"id\":0,\"sensor\":\"HX711\",\"quantity\":\"force\","
    "\"unit\":\"count\",\"fs\":80,\"adcBits\":24,\"calibrationId\":null}]}";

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

// Reads one HX711 conversion (channel A, gain 128). Returns false if the
// chip did not become ready within 200 ms.
static bool readHx711(int32_t *out) {
  uint32_t start = millis();
  while (digitalRead(PIN_DOUT) == HIGH)
    if (millis() - start > 200) return false;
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
  *out = (int32_t)raw;
  return true;
}

static uint8_t payload[15 + 4 * BLOCK];
static uint16_t filled = 0;
static uint32_t seq = 0;
static uint64_t t0 = 0;

void setup() {
  pinMode(PIN_DOUT, INPUT);
  pinMode(PIN_SCK, OUTPUT);
  digitalWrite(PIN_SCK, LOW);
  Serial.begin(115200);
  sendText(TYPE_MANIFEST, MANIFEST);
}

void loop() {
  while (Serial.available() > 0)
    if (Serial.read() == 'M') sendText(TYPE_MANIFEST, MANIFEST);

  int32_t value;
  uint64_t now = (uint64_t)esp_timer_get_time();
  if (!readHx711(&value)) {
    sendText(TYPE_STATUS, "HX711 not ready");
    filled = 0;  // the next block starts fresh; the gap shows in t0_us
    return;
  }
  if (filled == 0) t0 = now;
  putU32(payload + 15 + 4 * filled, (uint32_t)value);
  filled++;
  if (filled == BLOCK) {
    payload[0] = CHANNEL;
    putU32(payload + 1, seq);
    putU64(payload + 5, t0);
    payload[13] = (uint8_t)(BLOCK & 0xFF);
    payload[14] = (uint8_t)(BLOCK >> 8);
    sendFrame(TYPE_SAMPLES, payload, sizeof payload);
    seq++;
    filled = 0;
  }
}
