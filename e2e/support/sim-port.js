// A Web Serial port wired to a SimulatedHub running in Node
// (src/core/protocol/sim-hub.ts), through functions the test exposes:
// __simOpen() boots the hub, __simWrite(b64) passes app bytes, __simTick()
// gets samples; each returns { bytes: b64, restarted }. When the hub
// restarts, the port drops, as USB does. options.dropAfterWrites drops the
// link after that many writes (an unplugged cable).
export function simPort(options = {}) {
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (b) => {
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000)
      s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(s);
  };
  let controller = null;
  let ticker = null;
  let writes = 0;
  window.__simLink = { drops: 0, opens: 0 };
  const deliver = ({ bytes, restarted }) => {
    if (bytes && controller) controller.enqueue(fromB64(bytes));
    if (restarted) drop();
  };
  const drop = () => {
    if (!controller) return;
    window.__simLink.drops += 1;
    clearInterval(ticker);
    try {
      controller.close();
    } catch {
      // already closed
    }
    controller = null;
    port.readable = null;
    port.writable = null;
  };
  const port = {
    readable: null,
    writable: null,
    getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
    async open() {
      window.__simLink.opens += 1;
      port.readable = new ReadableStream({
        start(c) {
          controller = c;
        },
      });
      port.writable = new WritableStream({
        async write(chunk) {
          if (!controller) throw new Error('the device has been lost');
          deliver(await window.__simWrite(toB64(chunk)));
          writes += 1;
          if (options.dropAfterWrites && writes >= options.dropAfterWrites)
            drop();
        },
      });
      deliver(await window.__simOpen());
      ticker = setInterval(async () => deliver(await window.__simTick()), 100);
    },
    async close() {
      drop();
    },
  };
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: { requestPort: async () => port, getPorts: async () => [port] },
  });
}
