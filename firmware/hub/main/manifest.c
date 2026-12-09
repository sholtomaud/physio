// The capability manifest (docs/protocol.md §3). Channels the build does not
// stream are left out, so the app never offers them.
#include <stdio.h>
#include "esp_app_desc.h"
#include "hub.h"

#if HUB_ISOLATED_USB
#define ISOLATION_JSON "{\"kind\":\"isolated-usb\",\"note\":\"ADuM3160\"}"
#else
#define ISOLATION_JSON "{\"kind\":\"none\",\"note\":\"USB without an isolator\"}"
#endif

static const char CHANNELS[] =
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
    ;

static char manifest[1280];

// Built on every call: the OTA state changes when an update is confirmed.
const char *manifest_json(void) {
  char ota[200];
  ota_manifest_json(ota, sizeof ota);
  // The firmware version is PROJECT_VER in CMakeLists.txt.
  snprintf(manifest, sizeof manifest,
           "{\"protocol\":1,\"hub\":\"%s\",\"firmware\":\"%s\","
           "\"isolation\":" ISOLATION_JSON ",\"channels\":[%s],\"ota\":%s}",
           CONFIG_HUB_NAME, esp_app_get_description()->version, CHANNELS, ota);
  return manifest;
}
