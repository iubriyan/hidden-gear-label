// printer.js - M860 [TSPL] Fixed Weight Position, Call/WhatsApp + Mini Icons, True Centered Parcel ID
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

  // Tiny 16x16 monochrome icons (32 bytes each — TSPL BITMAP: 0=black, 1=white)
  const ICON_PHONE = new Uint8Array([
    0xFF, 0xFF, 0xE3, 0xFF, 0xC1, 0xFF, 0xC1, 0xFF,
    0xE1, 0xFF, 0xE3, 0xFF, 0xF1, 0xFF, 0xF8, 0xFF,
    0xFC, 0x7F, 0xFE, 0x1F, 0xFF, 0x07, 0xFE, 0x03,
    0xFC, 0x03, 0xF8, 0x07, 0xFC, 0x1F, 0xFF, 0xFF
  ]);

  const ICON_CHAT = new Uint8Array([
    0xFF, 0xFF, 0xF0, 0x0F, 0xE0, 0x07, 0xC7, 0xE3,
    0xCF, 0xF3, 0x9B, 0xD9, 0x9B, 0xD9, 0x9F, 0xF9,
    0x98, 0x19, 0x9C, 0x39, 0xCE, 0x73, 0xC7, 0xE3,
    0xC0, 0x07, 0xE0, 0x7F, 0xC0, 0xFF, 0xFF, 0xFF
  ]);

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

  function concatBytes(parts) {
    const total = parts.reduce((sum, p) => sum + p.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const p of parts) {
      out.set(p, offset);
      offset += p.length;
    }
    return out;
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
    const encoder = new TextEncoder();

    const beforeIcons = [
      `SIZE ${w} mm, ${h} mm`,
      `GAP ${gap} mm, 0 mm`,
      `SPEED ${speed}`,
      `DENSITY ${density}`,
      `DIRECTION ${dir}`,
      `REFERENCE 0,0`,
      `CLS`,

      // 1. HEADER: Brand + Real Date & Live Time on the right
      `TEXT 20,16,"3",0,2,2,"HIDDEN GEAR"`,
      `TEXT 410,18,"2",0,1,1,"${prettyDate}"`,
      `TEXT 410,44,"2",0,1,1,"${liveTime}"`,
      `TEXT 20,78,"2",0,1,1,"Dhanmondi, Dhaka"`
    ];

    // Contact line with Call: and WhatsApp: right after tiny icons
    const afterIcons = [
      `TEXT 40,104,"2",0,1,1,"Call: 09658-294281"`,
      `TEXT 290,104,"2",0,1,1,"WhatsApp: 01626-785726"`,
      `TEXT 20,126,"2",0,1,1,"${DASH_LINE}"`,

      // 2. CUSTOMER INFO + WEIGHT moved to the top-right (your red circle!)
      `TEXT 20,152,"2",0,1,1,"SHIP TO:"`
    ];
    if (weightLabel) {
      const wtX = Math.max(300, 556 - weightLabel.length * 12);
      afterIcons.push(`TEXT ${wtX},152,"2",0,1,1,"${weightLabel}"`);
    }

    afterIcons.push(
      `TEXT 20,180,"3",0,2,2,"${custName}"`,
      `TEXT 20,234,"3",0,2,2,"${custPhone}"`
    );

    // Address lines
    let y = 290;
    for (const line of addrLines) {
      afterIcons.push(`TEXT 20,${y},"2",0,1,1,"${line}"`);
      y += 26;
    }

    // 3. COD / PAYMENT SECTION (clean — no weight overlapping Tk 600!)
    afterIcons.push(`TEXT 20,370,"2",0,1,1,"${DASH_LINE}"`);
    const payLabel =
      payStatus === 'EXCHANGE'
        ? 'EXCHANGE PARCEL'
        : payStatus === 'PAID'
        ? 'PAYMENT STATUS:'
        : 'CASH ON DELIVERY:';
    afterIcons.push(`TEXT 20,394,"2",0,1,1,"${payLabel}"`);
    afterIcons.push(`TEXT 20,420,"2",0,1,1,"COURIER: ${courier}"`);

    const codX = Math.max(300, 554 - codText.length * 28);
    afterIcons.push(`TEXT ${codX},392,"3",0,2,2,"${codText}"`);
    afterIcons.push(`TEXT 20,446,"2",0,1,1,"${DASH_LINE}"`);

    // 4. CENTERED BARCODE + TRUE CENTERED BIG PARCEL ID
    const narrow = parcelId.length >= 11 ? 2 : 3;
    const approxBarcodeWidth = (parcelId.length * 11 + 35) * narrow;
    const barcodeX = Math.max(20, Math.round((576 - approxBarcodeWidth) / 2));
    afterIcons.push(`BARCODE ${barcodeX},464,"128",58,0,0,${narrow},${narrow},"${parcelId}"`);

    // M860 Font "3" at 2,2 is ~24 dots wide per char (previously 32 shifted it left!)
    const idScale = parcelId.length <= 18 ? 2 : 1;
    const idCharW = idScale === 2 ? 24 : 12;
    const idX = Math.max(16, Math.round((576 - parcelId.length * idCharW) / 2));
    afterIcons.push(`TEXT ${idX},528,"3",0,${idScale},${idScale},"${parcelId}"`);

    afterIcons.push(`PRINT ${copies},1`);

    const payload = concatBytes([
      encoder.encode(beforeIcons.join('\r\n') + '\r\nBITMAP 20,104,2,16,0,'),
      ICON_PHONE,
      encoder.encode('\r\nBITMAP 270,104,2,16,0,'),
      ICON_CHAT,
      encoder.encode('\r\n' + afterIcons.join('\r\n') + '\r\n')
    ]);

    log(`Sending TSPL (${payload.length} bytes)...`);
    await sendBytes(payload);
    log('Print sent successfully!');
  }

  async function printTest(settings) {
    const encoder = new TextEncoder();
    const liveTime = formatTimeNow();
    const cmd = concatBytes([
      encoder.encode(
        `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
        `GAP ${settings.gap} mm, 0 mm\r\n` +
        `CLS\r\n` +
        `TEXT 20,16,"3",0,2,2,"HIDDEN GEAR"\r\n` +
        `TEXT 410,18,"2",0,1,1,"28 Dec 2026"\r\n` +
        `TEXT 410,44,"2",0,1,1,"${liveTime}"\r\n` +
        `TEXT 20,78,"2",0,1,1,"Dhanmondi, Dhaka"\r\n` +
        `BITMAP 20,104,2,16,0,`
      ),
      ICON_PHONE,
      encoder.encode(`\r\nBITMAP 270,104,2,16,0,`),
      ICON_CHAT,
      encoder.encode(
        `\r\nTEXT 40,104,"2",0,1,1,"Call: 09658-294281"\r\n` +
        `TEXT 290,104,"2",0,1,1,"WhatsApp: 01626-785726"\r\n` +
        `TEXT 20,126,"2",0,1,1,"--------------------------------------------"\r\n` +
        `TEXT 20,152,"2",0,1,1,"SHIP TO:"\r\n` +
        `TEXT 390,152,"2",0,1,1,"WEIGHT: 0.3 kg"\r\n` +
        `TEXT 20,180,"3",0,2,2,"Rahim Ahmed"\r\n` +
        `TEXT 20,234,"3",0,2,2,"0188192070"\r\n` +
        `BARCODE 113,340,"128",58,0,0,3,3,"HG-TEST-01"\r\n` +
        `TEXT 168,408,"3",0,2,2,"HG-TEST-01"\r\n` +
        `PRINT 1,1\r\n`
      )
    ]);
    await sendBytes(cmd);
    log('Test print sent.');
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => autoReconnect(), 600);
  });

  return { connect, disconnect, autoReconnect, printOrderNative, printTest };
})();