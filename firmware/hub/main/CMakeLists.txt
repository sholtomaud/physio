idf_component_register(
  SRCS "main.c" "protocol.c" "sha256.c" "rx.c" "ota.c" "ota_esp.c" "hx711.c" "ecg.c" "max30102.c" "manifest.c"
  INCLUDE_DIRS "."
  PRIV_REQUIRES app_update bootloader_support esp_partition esp_app_format esp_rom esp_driver_gpio esp_driver_i2c esp_driver_usb_serial_jtag esp_adc esp_timer
)
