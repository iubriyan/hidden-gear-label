// printer.js - M860 [TSPL] Web Bluetooth Driver
window.ThermalPrinter = (() => {
  let device = null;
  let characteristic = null;

  const SERVICE_UUIDS = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '0000ff00-0000-1000-8000-00805f9b34fb'
  ];

  function log(msg) {
    const el = document.getElementById('printerLog');
    if (el) el.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
    console.log(msg);
  }

  function updateStatus(connected) {
    const badge = document.getElementById('btStatus');
    if (!badge) return;
    if (connected) {
      badge.textContent = `Connected: ${device?.name || 'M860'}`;
      badge.classList.add('connected');
    } else {
      badge.textContent = 'Disconnected';
      badge.classList.remove('connected');
    }
  }

  async function connect() {
    if (!navigator.bluetooth) {
      throw new Error('Web Bluetooth is not supported in this browser. Use Chrome or Edge.');
    }
    log('Searching for M860 Bluetooth printer...');
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: SERVICE_UUIDS
    });

    device.addEventListener('gattserverdisconnected', () => {
      characteristic = null;
      updateStatus(false);
      log('Printer disconnected.');
    });

    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    for (const service of services) {
      const chars = await service.getCharacteristics();
      for (const c of chars) {
        if (c.properties.write || c.properties.writeWithoutResponse) {
          characteristic = c;
          break;
        }
      }
      if (characteristic) break;
    }

    if (!characteristic) {
      throw new Error('No writable Bluetooth characteristic found on this printer.');
    }

    updateStatus(true);
    log(`Connected to ${device.name}`);
  }

  function disconnect() {
    if (device && device.gatt.connected) {
      device.gatt.disconnect();
    }
    characteristic = null;
    updateStatus(false);
    log('Disconnected manually.');
  }

  async function sendBytes(bytes) {
    if (!characteristic) {
      throw new Error('Printer not connected. Go to Printer Settings and connect M860-A905.');
    }
    const chunkSize = 180; // safe MTU size for local China BT printers
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.slice(i, i + chunkSize);
      if (characteristic.properties.writeWithoutResponse) {
        await characteristic.writeValueWithoutResponse(chunk);
      } else {
        await characteristic.writeValue(chunk);
      }
      await new Promise((r) => setTimeout(r, 12));
    }
  }

  function canvasToTsplBitmap(canvas, settings) {
    // 203 DPI => 8 dots per mm (72mm = 576 dots)
    const widthDots = Math.floor((settings.width * 8) / 8) * 8;
    const heightDots = Math.round(settings.height * 8);

    const off = document.createElement('canvas');
    off.width = widthDots;
    off.height = heightDots;
    const ctx = off.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, widthDots, heightDots);
    ctx.drawImage(canvas, 0, 0, widthDots, heightDots);

    const imgData = ctx.getImageData(0, 0, widthDots, heightDots).data;
    const bytesPerRow = widthDots / 8;
    const bitmap = new Uint8Array(bytesPerRow * heightDots);
    const threshold = Number(settings.threshold || 150);

    for (let y = 0; y < heightDots; y++) {
      for (let x = 0; x < widthDots; x++) {
        const idx = (y * widthDots + x) * 4;
        const gray = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
        // TSPL BITMAP: 0 = black dot, 1 = white dot
        if (gray >= threshold) {
          bitmap[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    const encoder = new TextEncoder();
    const header = encoder.encode(
      `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
      `GAP ${settings.gap} mm, 0 mm\r\n` +
      `SPEED ${settings.speed}\r\n` +
      `DENSITY ${settings.density}\r\n` +
      `DIRECTION ${settings.direction}\r\n` +
      `CLS\r\n` +
      `BITMAP 0,0,${bytesPerRow},${heightDots},0,`
    );
    const footer = encoder.encode(`\r\nPRINT ${settings.copies},1\r\n`);

    const combined = new Uint8Array(header.length + bitmap.length + footer.length);
    combined.set(header, 0);
    combined.set(bitmap, header.length);
    combined.set(footer, header.length + bitmap.length);
    return combined;
  }

  async function printCanvas(canvas, settings) {
    log('Sending label to M860...');
    const payload = canvasToTsplBitmap(canvas, settings);
    await sendBytes(payload);
    log('Print command sent successfully.');
  }

  async function printTest(settings) {
    const encoder = new TextEncoder();
    const cmd = encoder.encode(
      `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
      `GAP ${settings.gap} mm, 0 mm\r\n` +
      `CLS\r\n` +
      `TEXT 40,40,"3",0,1,1,"Hidden Gear Test OK"\r\n` +
      `PRINT 1,1\r\n`
    );
    await sendBytes(cmd);
    log('Test print sent.');
  }

  return { connect, disconnect, printCanvas, printTest };
})();