// A fake ESP32-S3 behind Web Serial, for e2e tests of the firmware installer
// (#68). It speaks enough of the ROM bootloader's SLIP protocol, and of the
// flasher stub's, for esptool-js to sync, identify the chip, upload and start
// the stub, write deflated images and read back their MD5: the commands are
// those of esptool's serial protocol (docs.espressif.com, "Serial Protocol").
// After a hard reset it plays the hub's manifest frame, as the new firmware
// would. Runs in the page (page.addInitScript); MD5 comes from Node through
// window.__md5 (page.exposeFunction).
//
// options: { manifestBase64, corrupt }  corrupt flips a byte in the first
// image written, so the MD5 read-back must fail.
export function fakeEspRom(options) {
  const SLIP_END = 0xc0;
  const SLIP_ESC = 0xdb;
  const flash = new Uint8Array(4 * 1024 * 1024).fill(0xff);
  const state = {
    stub: false,
    running: false, // the app runs after a hard reset
    resets: 0,
    commands: [],
    write: null, // { offset, size, chunks: [] }
    corrupted: false,
  };
  window.__esp = { flash, state };

  let controller = null;
  const enqueue = (bytes) => controller?.enqueue(bytes);
  const slip = (data) => {
    const out = [SLIP_END];
    for (const b of data) {
      if (b === SLIP_END) out.push(SLIP_ESC, 0xdc);
      else if (b === SLIP_ESC) out.push(SLIP_ESC, 0xdd);
      else out.push(b);
    }
    out.push(SLIP_END);
    return new Uint8Array(out);
  };
  const u32 = (d, at) =>
    (d[at] | (d[at + 1] << 8) | (d[at + 2] << 16) | (d[at + 3] << 24)) >>> 0;
  const reply = (op, value = 0, data = []) => {
    const body = [...data, 0, 0]; // status: success
    const pkt = [
      1,
      op,
      body.length & 0xff,
      body.length >> 8,
      value & 0xff,
      (value >> 8) & 0xff,
      (value >> 16) & 0xff,
      (value >>> 24) & 0xff,
      ...body,
    ];
    enqueue(slip(pkt));
  };

  const inflate = async (chunks) => {
    const stream = new Blob(chunks)
      .stream()
      .pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  const toBase64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };

  async function command(op, d) {
    state.commands.push(op);
    switch (op) {
      case 0x08: // SYNC: the ROM answers eight times with a non-zero value
        for (let i = 0; i < 8; i++) reply(op, 0x20120707);
        return;
      case 0x14: {
        // GET_SECURITY_INFO: flags, crypt count, key purposes, chip id 9 (S3)
        const info = Array.from({ length: 20 }, () => 0);
        info[12] = 9;
        reply(op, 0, info);
        return;
      }
      case 0x0a: // READ_REG: every register reads 0 (SPI commands finish at once)
        reply(op, 0);
        return;
      case 0x06: // MEM_END: the stub starts and says hello
        reply(op);
        state.stub = true;
        enqueue(slip([...new TextEncoder().encode('OHAI')]));
        return;
      case 0x10: // FLASH_DEFL_BEGIN: uncompressed size, blocks, block size, offset
        state.write = { size: u32(d, 0), offset: u32(d, 12), chunks: [] };
        reply(op);
        return;
      case 0x11: {
        // FLASH_DEFL_DATA: size, seq, 0, 0, then the data
        const size = u32(d, 0);
        state.write.chunks.push(d.slice(16, 16 + size));
        reply(op);
        return;
      }
      case 0x12: {
        // FLASH_DEFL_END: write what was inflated
        const w = state.write;
        const data = await inflate(w.chunks);
        if (options.corrupt && !state.corrupted) {
          data[data.length >> 1] ^= 0xff;
          state.corrupted = true;
        }
        flash.set(data.subarray(0, w.size), w.offset);
        state.write = null;
        reply(op);
        return;
      }
      case 0x13: {
        // SPI_FLASH_MD5: the stub answers 16 raw bytes
        const at = u32(d, 0);
        const size = u32(d, 4);
        const hex = await window.__md5(toBase64(flash.subarray(at, at + size)));
        reply(
          op,
          0,
          hex.match(/../g).map((h) => parseInt(h, 16))
        );
        return;
      }
      default: // WRITE_REG, MEM_BEGIN/DATA, SPI_ATTACH, SPI_SET_PARAMS…
        reply(op);
    }
  }

  // SLIP decoding of what the host writes, handled in order.
  let frame = null;
  let escaped = false;
  let queue = Promise.resolve();
  const receive = (chunk) => {
    for (const b of chunk) {
      if (state.running) {
        continue; // the app ignores bootloader traffic; 'M' is answered on open
      }
      if (b === SLIP_END) {
        if (frame && frame.length >= 8) {
          const pkt = Uint8Array.from(frame);
          queue = queue.then(() => command(pkt[1], pkt.subarray(8)));
        }
        frame = [];
        continue;
      }
      if (frame === null) continue;
      if (escaped) {
        frame.push(b === 0xdc ? SLIP_END : SLIP_ESC);
        escaped = false;
      } else if (b === SLIP_ESC) escaped = true;
      else frame.push(b);
    }
  };

  let rts = false;
  const port = {
    readable: null,
    writable: null,
    getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
    async open() {
      port.readable = new ReadableStream({
        start(c) {
          controller = c;
        },
      });
      port.writable = new WritableStream({
        write(chunk) {
          receive(chunk);
        },
      });
      if (state.running && options.manifestBase64)
        enqueue(
          Uint8Array.from(atob(options.manifestBase64), (c) => c.charCodeAt(0))
        );
    },
    async close() {
      try {
        controller?.close();
      } catch {
        // already closed
      }
      controller = null;
      port.readable = null;
      port.writable = null;
    },
    async setSignals(signals) {
      // RTS released after being asserted while the stub runs: a hard reset
      // into the new app (esptool's HardReset).
      if (signals.requestToSend !== undefined) {
        if (rts && !signals.requestToSend && state.stub) {
          state.running = true;
          state.stub = false;
          state.resets += 1;
        }
        rts = signals.requestToSend;
      }
    },
  };
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: { requestPort: async () => port },
  });
}
