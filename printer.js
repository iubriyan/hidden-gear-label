// printer.js - M860 [TSPL] Clean Proportional Layout + Real-Time + Big Centered Parcel ID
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

  async function connect() {
    if (!navigator.bluetooth) {
      throw new Error('Web Bluetooth সাপোর্ট করে না। Chrome বা Edge ব্যবহার করো।');
    }
    log('Searching for M860 printer...');
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: SERVICE_UUIDS
    });

    device.addEventListener('gattserverdisconnected', () => {
      characteristic = null;
      isBusy = false;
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
      throw new Error('Writable Bluetooth characteristic পাওয়া যায়নি।');
    }

    updateStatus(true);
    log(`Connected to ${device.name}`);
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
      throw new Error('প্রিন্টার কানেক্ট করা নেই। Printer Settings-এ গিয়ে Connect করো।');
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
        : `WEIGHT: ${rawNote.slice(0, 20)}`;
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

      // 1. HEADER: Brand + Real Date & Live Time on the right
      `TEXT 20,16,"3",0,2,2,"HIDDEN GEAR"`,
      `TEXT 410,18,"2",0,1,1,"${prettyDate}"`,
      `TEXT 410,44,"2",0,1,1,"${liveTime}"`,

      // Clean, spaced shop address & contact info
      `TEXT 20,78,"2",0,1,1,"Dhanmondi, Dhaka"`,
      `TEXT 20,104,"2",0,1,1,"Hotline: 09658-294281  |  WA: 01626-785726"`,
      `TEXT 20,126,"2",0,1,1,"${DASH_LINE}"`,

      // 2. CUSTOMER INFO
      `TEXT 20,152,"2",0,1,1,"SHIP TO:"`,
      `TEXT 20,180,"3",0,2,2,"${custName}"`,
      `TEXT 20,234,"3",0,2,2,"${custPhone}"`
    ];

    // Address lines
    let y = 290;
    for (const line of addrLines) {
      lines.push(`TEXT 20,${y},"2",0,1,1,"${line}"`);
      y += 26;
    }

    // 3. COD / PAYMENT SECTION (Courier name directly under CASH ON DELIVERY)
    lines.push(`TEXT 20,370,"2",0,1,1,"${DASH_LINE}"`);
    const payLabel =
      payStatus === 'EXCHANGE'
        ? 'EXCHANGE PARCEL'
        : payStatus === 'PAID'
        ? 'PAYMENT STATUS:'
        : 'CASH ON DELIVERY:';
    lines.push(`TEXT 20,394,"2",0,1,1,"${payLabel}"`);
    lines.push(`TEXT 20,420,"2",0,1,1,"COURIER: ${courier}${weightLabel ? '  |  ' + weightLabel : ''}"`);

    const codX = Math.max(290, 552 - codText.length * 32);
    lines.push(`TEXT ${codX},392,"3",0,2,2,"${codText}"`);
    lines.push(`TEXT 20,446,"2",0,1,1,"${DASH_LINE}"`);

    // 4. CENTERED BARCODE + BIG PROPORTIONAL CENTERED PARCEL ID
    const narrow = parcelId.length >= 11 ? 2 : 3;
    const approxBarcodeWidth = (parcelId.length * 11 + 35) * narrow;
    const barcodeX = Math.max(20, Math.round((576 - approxBarcodeWidth) / 2));
    lines.push(`BARCODE ${barcodeX},464,"128",58,0,0,${narrow},${narrow},"${parcelId}"`);

    // 2,2 scale = bold & proportional (never stretched), fits cleanly up to 16 chars
    const idScale = parcelId.length <= 16 ? 2 : 1;
    const idCharW = idScale === 2 ? 32 : 16;
    const idX = Math.max(20, Math.round((576 - parcelId.length * idCharW) / 2));
    lines.push(`TEXT ${idX},528,"3",0,${idScale},${idScale},"${parcelId}"`);

    lines.push(`PRINT ${copies},1`);

    const encoder = new TextEncoder();
    const payload = encoder.encode(lines.join('\r\n') + '\r\n');

    log(`Sending polished TSPL (${payload.length} bytes)...`);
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
      `TEXT 410,18,"2",0,1,1,"27 Dec 2026"\r\n` +
      `TEXT 410,44,"2",0,1,1,"${liveTime}"\r\n` +
      `TEXT 20,78,"2",0,1,1,"Dhanmondi, Dhaka"\r\n` +
      `TEXT 20,104,"2",0,1,1,"Hotline: 09658-294281  |  WA: 01626-785726"\r\n` +
      `TEXT 20,126,"2",0,1,1,"--------------------------------------------"\r\n` +
      `TEXT 20,152,"2",0,1,1,"SHIP TO:"\r\n` +
      `TEXT 20,180,"3",0,2,2,"Rahim Ahmed"\r\n` +
      `TEXT 20,234,"3",0,2,2,"0188192070"\r\n` +
      `BARCODE 113,340,"128",58,0,0,3,3,"HG-TEST-01"\r\n` +
      `TEXT 128,408,"3",0,2,2,"HG-TEST-01"\r\n` +
      `PRINT 1,1\r\n`
    );
    await sendBytes(cmd);
    log('Test print sent.');
  }

  return { connect, disconnect, printOrderNative, printTest };
})();