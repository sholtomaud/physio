# Hub protocol

Version 1. How a sensor hub talks to physio over USB (Web Serial) or BLE
(Web Bluetooth). Both transports carry the same byte stream, so one decoder
serves both (DV-1). Lost or damaged data is detected and reported as a
data-quality event, never interpolated (DV-3).

The reference implementations are:

- `src/core/protocol/codec.ts`: the encoder and the decoder (pure).
- `src/core/protocol/manifest.ts`: manifest validation (DV-2).
- `src/core/protocol/simulate.ts` and `scripts/hub-sim.ts`: a simulated hub.
- `firmware/hub/`: the ESP32-S3 hub (ESP-IDF): HX711 force, AD8232 ECG,
  MAX30102 PPG. `main/protocol.c` frames the bytes, and
  `test/host_test.c` checks it against the golden vector below.

If this document and the code disagree, the code's tests decide, and this
document is fixed in the same change.

## 1. Transport

- **USB:** a CDC serial port. Baud rate is ignored by native USB, and the app
  opens at 115200 for adapters that need one.
- **BLE:** the Nordic UART Service, a widely used GATT service for a byte
  stream (`src/device/ble.ts`). Service
  `6e400001-b5a3-f393-e0a9-e50e24dcca9e`; the hub notifies on TX
  `6e400003-…` with the same bytes in chunks of up to the negotiated MTU, and
  the app writes to RX `6e400002-…`. Frames may span notifications. Over BLE
  the isolation guard accepts electrode channels from a hub that declares
  `battery` or `isolated-usb` (§4).
- **Heart-rate straps** are not hubs: the app reads the standard Heart Rate
  service (0x180D) and its RR intervals directly
  (`src/core/protocol/heart-rate.ts`).
- **Host to hub:** the single ASCII byte `M`, between frames, asks the hub
  to send its manifest again. A hub must answer within one second. The app
  also sends firmware-update frames (§7); other bytes are ignored.

## 2. Frame

All multi-byte integers are **little-endian**.

| Offset | Size | Field   | Notes                                    |
| -----: | ---: | ------- | ---------------------------------------- |
|      0 |    2 | sync    | `A5 5A`                                  |
|      2 |    1 | version | `01`                                     |
|      3 |    1 | type    | `01` manifest, `02` samples, `03` status |
|      4 |    2 | length  | payload bytes, at most 4096              |
|      6 |    n | payload | by type, below                           |
|  6 + n |    2 | crc16   | over version, type, length and payload   |

The CRC is **CRC-16/CCITT-FALSE**: polynomial `0x1021`, initial value
`0xFFFF`, no reflection, no final XOR. Its check value for the ASCII bytes
`123456789` is `0x29B1`.

A decoder scans for `A5 5A`. When a frame fails its CRC or declares a length
over 4096, the decoder reports it and resumes scanning two bytes later, so a
corrupt length cannot hide the good frames after it.

## 3. Payloads

**Manifest (`01`):** UTF-8 JSON, sent when the hub starts and whenever the
host sends `M` (§4).

**Samples (`02`):** one block of consecutive samples from one channel.

| Offset | Size | Field   | Notes                                          |
| -----: | ---: | ------- | ---------------------------------------------- |
|      0 |    1 | channel | the channel `id` from the manifest             |
|      1 |    4 | seq     | per-channel block counter from 0, wraps at 2³² |
|      5 |    8 | t0_us   | hub clock at the first sample, µs since boot   |
|     13 |    2 | n       | number of samples                              |
|     15 |   4n | samples | signed 32-bit raw values (ADC counts)          |

Sample _i_ was taken at `t0_us + i × 10⁶ / fs`. A sequence number that jumps
forward is a **gap**; one that repeats or goes backwards is a **duplicate**
and the block is dropped.

**Status (`03`):** a UTF-8 message from the hub, e.g. `HX711 not ready`.

### Golden vector

Channel 2, seq 7, t0 1 000 000 µs, samples `[1, -1]`:

```
a5 5a 01 02 17 00 02 07 00 00 00 40 42 0f 00 00 00 00 00
02 00 01 00 00 00 ff ff ff ff d3 f6
```

`src/core/protocol/codec.test.ts` checks this vector for the app, and
`firmware/hub/test/host_test.c` (`make firmware-test`) for the firmware.

## 4. Manifest

```json
{
  "protocol": 1,
  "hub": "hub-01",
  "firmware": "0.1.0",
  "isolation": { "kind": "battery", "note": "LiPo only; no mains path." },
  "channels": [
    {
      "id": 0,
      "sensor": "HX711",
      "quantity": "force",
      "unit": "count",
      "fs": 80,
      "adcBits": 24,
      "calibrationId": null
    }
  ]
}
```

- `isolation.kind` is `battery`, `isolated-usb` or `none`. It is the hub's
  **declaration**, not a guarantee. The isolation guard
  (`src/core/safety/isolation.ts`, DV-6) refuses electrode channels
  (`quantity` `ecg` or `eda`) over USB unless the hub declares
  `isolated-usb`, and on any connection from a hub that declares `none`.
  The session drops their samples, records one `isolation` quality event per
  channel, and no page receives them.
- Channel quantities so far: `force` (HX711), `ecg` (AD8232), and `ppg-red`
  and `ppg-ir` (MAX30102).
- Samples are raw. Calibration to physical units happens in the app (#11), and
  `calibrationId` names the calibration record the user last made for that
  channel, or `null`.
- `validateManifest` lists every problem it finds. The app shows them, and it
  does not stream from a hub whose manifest fails.

## 5. Data-quality events

| Type           | Meaning                                     |
| -------------- | ------------------------------------------- |
| `resync`       | bytes skipped before a sync word            |
| `crc`          | a frame failed its CRC                      |
| `oversize`     | a header declared a payload over 4096 bytes |
| `version`      | a frame of another protocol version         |
| `unknown-type` | a frame type this decoder does not know     |
| `malformed`    | a payload that does not match its type      |
| `gap`          | blocks missing on a channel, with how many  |
| `duplicate`    | a repeated or out-of-order block, dropped   |
| `isolation`    | an electrode channel's samples refused (§4) |

The app stores these events with the recording, so every analysis can see
where data was lost.

## 6. Simulator

```sh
node scripts/hub-sim.ts --seconds 5 --fs 80 > stream.bin
node scripts/hub-sim.ts --seconds 2 --drop 3 --duplicate 5 --corrupt 7 > faults.bin
# known loads, continuing an earlier stream (as the calibration e2e test does)
node scripts/hub-sim.ts --segments 0:2,10:2 --start-seq 40 --start-us 4000000 --no-manifest > more.bin
node scripts/hub-sim.ts --seconds 2 --ecg --isolation none > ecg-refused.bin
```

The simulated hub has one HX711 channel, and with `--ecg` an AD8232 ECG
channel (id 1, 250 Hz) carrying a plain 60-a-minute spike train for tests;
`--isolation` sets its declaration. The HX711's signal is 8 000 counts at rest,
then a 20 kg pull at 22 000 counts per kilogram from half-way through. These
numbers are only test values, not a calibration.

## 7. Firmware updates (OTA)

A hub with two app slots (`ota_0`, `ota_1`) is updated over the link it
already uses (#69). The app sends frames of the same layout as §2 to the
hub; the hub answers each with an **OTA reply**. Nothing switches until the
whole image is written and its SHA-256 matches, and a new image must prove
itself before it is kept.

### Frames

| Type | Direction  | Name    | Payload                                                   |
| ---: | ---------- | ------- | --------------------------------------------------------- |
| `10` | app to hub | begin   | image size u32, SHA-256 of the image (32 bytes): 36 bytes |
| `11` | app to hub | data    | offset u32, then 1 to 1024 image bytes                    |
| `12` | app to hub | end     | none                                                      |
| `13` | app to hub | abort   | none                                                      |
| `14` | app to hub | confirm | none                                                      |
| `15` | hub to app | reply   | request type u8, result u8, next offset u32: 6 bytes      |

`next offset` is how many image bytes the hub holds. Results:

| Result | Name        | Meaning                                                         |
| -----: | ----------- | --------------------------------------------------------------- |
|    `0` | ok          | done                                                            |
|    `1` | bad-state   | not valid now (data before begin, confirm when nothing pending) |
|    `2` | bad-offset  | data not at `next offset`; resend from there                    |
|    `3` | too-large   | the image does not fit the free slot                            |
|    `4` | flash-error | the slot could not be erased or written                         |
|    `5` | bad-hash    | the written image's SHA-256 differs from begin's                |
|    `6` | bad-image   | ESP-IDF rejected the image (header, chip, checksum, signature)  |
|    `7` | bad-length  | end before every byte arrived                                   |
|    `8` | malformed   | a payload of the wrong length                                   |

### Flow

1. **begin.** The hub erases the slot it is not running from and answers
   `ok` with next offset 0. A begin during an update starts over.
2. **data**, in order, each answered with the new next offset. A damaged
   frame fails its CRC and is never answered, so the app resends after a
   timeout; one at the wrong offset is answered `bad-offset`. The app sends
   one data frame at a time.
3. **end.** The hub checks the length and the SHA-256, lets ESP-IDF validate
   the image (on a hub with signed apps, including its signature against the
   running app's key; any other key is `bad-image`), points `otadata` at the new slot, answers `ok`, and restarts.
   Any failure leaves `otadata` alone: the hub keeps running the old slot.
4. **Pending verify.** The new image boots with ESP-IDF's rollback state
   `pending-verify` (`CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`). It self-tests
   its sensors (§4 channels); a failure rolls back at once. It then streams
   as usual, and the app sends **confirm** when the manifest validates, the
   firmware version is the one it sent, and samples arrive. The hub marks
   the image valid and sends its manifest again. With no confirm within
   120 s, or if the hub resets first, the bootloader goes back to the old
   slot.
5. **abort** drops a partial update; the hub answers `ok`.

The hub answers `M` (§1) at any time, including during an update. While the
app updates a hub, it ignores sample frames for timing but still logs them.

### Manifest

A hub that can be updated adds `ota` to its manifest:

```json
"ota": {
  "slot": "ota_1",
  "state": "pending-verify",
  "previous": "0.3.0",
  "rolledBack": null,
  "signingKey": "2605322a5408439a2bbe4a8e6b6078a1ade5beb3a535581fa03056278b6ee0a4"
}
```

- `slot`: the running slot. `state`: `valid` or `pending-verify`.
- `previous`: the version in the other slot, or `null` if it holds none.
- `rolledBack`: the version of an image the bootloader rejected or rolled
  back, or `null`. The app reports it after an update that did not hold.
- `signingKey`: the SHA-256 of the public key that signed the running app
  (the key field of its first Secure Boot V2 signature block, as
  `espsecure digest-sbv2-public-key` prints it), or `null` if the app is
  unsigned. Optional, for hubs from before #70. A hub with signed apps
  accepts an update only if it is signed with this key, so the app compares
  it with the bundle's key before it sends anything (ADR 0003).

### Golden vectors

A begin for a 4-byte image `de ad be ef` (SHA-256
`5f78c33274e43fa9de5659265c1d917e25c03722dcb0b8d27db8d5feaa813953`):

```
a5 5a 01 10 24 00 04 00 00 00 5f 78 c3 32 74 e4 3f a9 de 56 59 26 5c 1d 91
7e 25 c0 37 22 dc b0 b8 d2 7d b8 d5 fe aa 81 39 53 b5 31
```

The hub's reply to its data frame at offset 0, which took all 4 bytes:

```
a5 5a 01 15 06 00 11 00 04 00 00 00 50 bf
```

`src/core/protocol/ota.test.ts` and `firmware/hub/test/host_test.c` check
both.
