// printer.js - M860 [TSPL] No Icons + Exact 28-dot Centered Parcel ID + Auto-Reconnect
window.ThermalPrinter = (() => {
  let device = null;
  let characteristic = null;
  let isBusy = false;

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

  async function setupGatt(btDevice) {
    device = btDevice;
    device.addEventListener('gattserverdisconnected', () => {
      characteristic = null;
      isBusy = false;
      updateStatus(false);
      log('Printer disconnected.');
    });

    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    characteristic = null;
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
      throw new Error('Writable Bluetooth characteristic পাওয়া যায়নি।');
    }

    localStorage.setItem('hg_last_printer_name', device.name || 'M860');
    updateStatus(true);
    log(`Connected to ${device.name}`);
  }

  async function connect() {
    if (!navigator.bluetooth) {
      throw new Error('Web Bluetooth সাপোর্ট করে না। Chrome বা Edge ব্যবহার করো।');
    }
    log('Searching for M860 printer...');
    const btDevice = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: SERVICE_UUIDS
    });
    await setupGatt(btDevice);
  }

  async function autoReconnect() {
    if (!navigator.bluetooth || !navigator.bluetooth.getDevices) return false;
    if (characteristic) return true;
    try {
      const devices = await navigator.bluetooth.getDevices();
      if (!devices || !devices.length) return false;

      const savedName = localStorage.getItem('hg_last_printer_name') || 'M860';
      const target =
        devices.find((d) => d.name && d.name.includes(savedName)) ||
        devices.find((d) => d.name && d.name.toUpperCase().includes('M860')) ||
        devices[0];

      if (!target) return false;
      log(`Auto-reconnecting to ${target.name || 'printer'}...`);
      await setupGatt(target);
      return true;
    } catch (err) {
      log('Auto-reconnect skipped (click Connect once if needed).');
      return false;
    }
  }

  function disconnect() {
    if (device && device.gatt.connected) {
      device.gatt.disconnect();
    }
    characteristic = null;
    isBusy = false;
    updateStatus(false);
    log('Disconnected manually.');
  }

  async function sendBytes(bytes) {
    if (!characteristic) {
      const ok = await autoReconnect();
      if (!ok || !characteristic) {
        throw new Error('প্রিন্টার কানেক্ট করা নেই। Printer Settings-এ গিয়ে Connect করো।');
      }
    }
    if (isBusy) {
      throw new Error('আগের প্রিন্ট এখনো চলছে, ২ সেকেন্ড অপেক্ষা করো।');
    }
    isBusy = true;
    try {
      const chunkSize = 80;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.slice(i, i + chunkSize);
        if (characteristic.properties.writeWithoutResponse) {
          await characteristic.writeValueWithoutResponse(chunk);
        } else {
          await characteristic.writeValue(chunk);
        }
        await new Promise((r) => setTimeout(r, 30));
      }
    } finally {
      isBusy = false;
    }
  }

  function cleanText(str) {
    return String(str || '').replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim();
  }

  function wrapText(text, maxChars) {
    const words = cleanText(text).split(' ');
    const lines = [];
    let current = '';
    for (const w of words) {
      if ((current + ' ' + w).trim().length <= maxChars) {
        current = (current + ' ' + w).trim();
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function formatDatePretty(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return cleanText(dateStr);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatTimeNow() {
    return new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  }

  async function printOrderNative(order, settings) {
    const w = settings.width || 72;
    const h = settings.height || 72;
    const gap = settings.gap ?? 2;
    const speed = settings.speed || 3;
    const density = settings.density || 10;
    const dir = settings.direction ?? 1;
    const copies = settings.copies || 1;

    const parcelId = cleanText(order.parcelId || 'HG-000000').toUpperCase();
    const custName = cleanText(order.name || 'Customer').slice(0, 17);
    const custPhone = cleanText(order.phone || '');
    const payStatus = cleanText(order.paymentStatus || 'COD').toUpperCase();
    const courier = cleanText(order.courier || 'PATHAO').toUpperCase();
    const prettyDate = formatDatePretty(order.date);
    const liveTime = formatTimeNow();
    const codText = payStatus === 'PAID' ? 'PAID' : `Tk ${cleanText(order.cod || '0')}`;
    const addrLines = wrapText(order.address || '', 38).slice(0, 3);

    const rawNote = cleanText(order.note || '');
    let weightLabel = '';
    if (rawNote) {
      weightLabel = /^[0-9.]+$/.test(rawNote)
        ? `WEIGHT: ${rawNote} kg`
        : `WEIGHT: ${rawNote.slice(0, 18)}`;
    }

    const DASH_LINE = '--------------------------------------------';

    const lines = [
      `SIZE ${w} mm, ${h} mm`,
      `GAP ${gap} mm, 0 mm`,
      `SPEED ${speed}`,
      `DENSITY ${density}`,
      `DIRECTION ${dir}`,
      `REFERENCE 0,0`,
      `CLS`,

      // 1. HEADER (clean, no icons)
      `TEXT 20,16,"3",0,2,2,"HIDDEN GEAR"`,
      `TEXT 410,18,"2",0,1,1,"${prettyDate}"`,
      `TEXT 410,44,"2",0,1,1,"${liveTime}"`,
      `TEXT 20,78,"2",0,1,1,"Dhanmondi, Dhaka"`,
      `TEXT 20,104,"2",0,1,1,"Call: 09658-294281  |  WhatsApp: 01626-785726"`,
      `TEXT 20,126,"2",0,1,1,"${DASH_LINE}"`,

      // 2. CUSTOMER INFO + WEIGHT on the top-right
      `TEXT 20,152,"2",0,1,1,"SHIP TO:"`
    ];

    if (weightLabel) {
      const wtX = Math.max(300, 556 - weightLabel.length * 12);
      lines.push(`TEXT ${wtX},152,"2",0,1,1,"${weightLabel}"`);
    }

    lines.push(
      `TEXT 20,180,"3",0,2,2,"${custName}"`,
      `TEXT 20,234,"3",0,2,2,"${custPhone}"`
    );

    // Address lines
    let y = 290;
    for (const line of addrLines) {
      lines.push(`TEXT 20,${y},"2",0,1,1,"${line}"`);
      y += 26;
    }

    // 3. COD / PAYMENT SECTION
    lines.push(`TEXT 20,370,"2",0,1,1,"${DASH_LINE}"`);
    const payLabel =
      payStatus === 'EXCHANGE'
        ? 'EXCHANGE PARCEL'
        : payStatus === 'PAID'
        ? 'PAYMENT STATUS:'
        : 'CASH ON DELIVERY:';
    lines.push(`TEXT 20,394,"2",0,1,1,"${payLabel}"`);
    lines.push(`TEXT 20,420,"2",0,1,1,"COURIER: ${courier}"`);

    const codX = Math.max(300, 554 - codText.length * 28);
    lines.push(`TEXT ${codX},392,"3",0,2,2,"${codText}"`);
    lines.push(`TEXT 20,446,"2",0,1,1,"${DASH_LINE}"`);

    // 4. CENTERED BARCODE + EXACT CENTERED PARCEL ID (28 dots/char at 2x2!)
    const narrow = parcelId.length >= 11 ? 2 : 3;
    const approxBarcodeWidth = (parcelId.length * 11 + 35) * narrow;
    const barcodeX = Math.max(20, Math.round((576 - approxBarcodeWidth) / 2));
    lines.push(`BARCODE ${barcodeX},464,"128",58,0,0,${narrow},${narrow},"${parcelId}"`);

    const idScale = parcelId.length <= 18 ? 2 : 1;
    const idCharW = idScale === 2 ? 28 : 14;
    const idX = Math.max(16, Math.round((576 - parcelId.length * idCharW) / 2));
    lines.push(`TEXT ${idX},528,"3",0,${idScale},${idScale},"${parcelId}"`);

    lines.push(`PRINT ${copies},1`);

    const encoder = new TextEncoder();
    const payload = encoder.encode(lines.join('\r\n') + '\r\n');

    log(`Sending clean TSPL (${payload.length} bytes)...`);
    await sendBytes(payload);
    log('Print sent successfully!');
  }

  async function printTest(settings) {
    const encoder = new TextEncoder();
    const liveTime = formatTimeNow();
    const cmd = encoder.encode(
      `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
      `GAP ${settings.gap} mm, 0 mm\r\n` +
      `CLS\r\n` +
      `TEXT 20,16,"3",0,2,2,"HIDDEN GEAR"\r\n` +
      `TEXT 410,18,"2",0,1,1,"28 Dec 2026"\r\n` +
      `TEXT 410,44,"2",0,1,1,"${liveTime}"\r\n` +
      `TEXT 20,78,"2",0,1,1,"Dhanmondi, Dhaka"\r\n` +
      `TEXT 20,104,"2",0,1,1,"Call: 09658-294281  |  WhatsApp: 01626-785726"\r\n` +
      `TEXT 20,126,"2",0,1,1,"--------------------------------------------"\r\n` +
      `TEXT 20,152,"2",0,1,1,"SHIP TO:"\r\n` +
      `TEXT 390,152,"2",0,1,1,"WEIGHT: 0.3 kg"\r\n` +
      `TEXT 20,180,"3",0,2,2,"Rahim Ahmed"\r\n` +
      `TEXT 20,234,"3",0,2,2,"0188192070"\r\n` +
      `BARCODE 113,340,"128",58,0,0,3,3,"HG-TEST-01"\r\n` +
      `TEXT 148,408,"3",0,2,2,"HG-TEST-01"\r\n` +
      `PRINT 1,1\r\n`
    );
    await sendBytes(cmd);
    log('Test print sent.');
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => autoReconnect(), 600);
  });

  return { connect, disconnect, autoReconnect, printOrderNative, printTest };
})();