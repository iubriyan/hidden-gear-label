// printer.js - M860 [TSPL] Large Bold Text + Centered Barcode + Clean Boxes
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
      throw new Error('Writable Bluetooth characteristic পাওয়া যায়নি।');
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
      throw new Error('প্রিন্টার কানেক্ট করা নেই। Printer Settings-এ গিয়ে Connect করো।');
    }
    if (isBusy) {
      throw new Error('আগের প্রিন্ট এখনো চলছে, ২ সেকেন্ড অপেক্ষা করো।');
    }
    isBusy = true;
    try {
      const chunkSize = 100;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.slice(i, i + chunkSize);
        if (characteristic.properties.writeWithoutResponse) {
          await characteristic.writeValueWithoutResponse(chunk);
        } else {
          await characteristic.writeValue(chunk);
        }
        await new Promise((r) => setTimeout(r, 25));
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

  // Helper: Double-strike bold text (uses Font "3" which M860 supports perfectly)
  function addBoldText(lines, x, y, font, xMul, yMul, text) {
    lines.push(`TEXT ${x},${y},"${font}",0,${xMul},${yMul},"${text}"`);
    lines.push(`TEXT ${x + 1},${y},"${font}",0,${xMul},${yMul},"${text}"`);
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
    const custName = cleanText(order.name || 'Customer').slice(0, 16); // fits cleanly at 2,2 scale
    const custPhone = cleanText(order.phone || '');
    const payStatus = cleanText(order.paymentStatus || 'COD').toUpperCase();
    const courier = cleanText(order.courier || 'PATHAO').toUpperCase();
    const prettyDate = formatDatePretty(order.date);
    const codText = payStatus === 'PAID' ? 'PAID' : `Tk ${cleanText(order.cod || '0')}`;
    const addrLines = wrapText(order.address || '', 38).slice(0, 3);

    // Format weight/note cleanly
    const rawNote = cleanText(order.note || '');
    let weightLabel = '';
    if (rawNote) {
      weightLabel = /^[0-9.]+$/.test(rawNote)
        ? `WEIGHT: ${rawNote} kg`
        : `WEIGHT: ${rawNote.slice(0, 28)}`;
    }

    // Label canvas is 72mm x 72mm => 576 x 576 dots (center X = 288)
    const lines = [
      `SIZE ${w} mm, ${h} mm`,
      `GAP ${gap} mm, 0 mm`,
      `SPEED ${speed}`,
      `DENSITY ${density}`,
      `DIRECTION ${dir}`,
      `REFERENCE 0,0`,
      `CLS`,

      // Outer TSPL frame
      `BOX 12,10,564,566,3`,

      // 1. HEADER: Brand Name (Large Bold) + Date & Courier
      `TEXT 405,22,"2",0,1,1,"${prettyDate}"`,
      `TEXT 405,46,"2",0,1,1,"[${courier}]"`
    ];
    addBoldText(lines, 24, 18, "3", 2, 2, "HIDDEN GEAR");

    lines.push(`TEXT 24,74,"2",0,1,1,"Dhanmondi, Dhaka | Hotline: 09658-294281"`);
    lines.push(`TEXT 24,96,"2",0,1,1,"WhatsApp: 01626-785726"`);
    lines.push(`BAR 12,120,552,3`);

    // 2. CUSTOMER INFO: Large Bold Name & Phone (2,2 scale like HIDDEN GEAR)
    lines.push(`TEXT 24,128,"1",0,1,1,"SHIP TO:"`);
    addBoldText(lines, 24, 146, "3", 2, 2, custName);
    addBoldText(lines, 24, 200, "3", 2, 2, custPhone);

    // Address lines
    let y = 254;
    for (const line of addrLines) {
      lines.push(`TEXT 24,${y},"2",0,1,1,"${line}"`);
      y += 24;
    }

    // 3. COD / PAYMENT HIGHLIGHT SECTION
    lines.push(`BAR 12,332,552,3`);
    const payLabel =
      payStatus === 'EXCHANGE'
        ? 'EXCHANGE PARCEL'
        : payStatus === 'PAID'
        ? 'PAYMENT STATUS:'
        : 'CASH ON DELIVERY:';
    lines.push(`TEXT 24,344,"2",0,1,1,"${payLabel}"`);
    if (weightLabel) {
      lines.push(`TEXT 24,376,"2",0,1,1,"${weightLabel}"`);
    }
    // Big bold COD Amount on the right side
    const codX = Math.max(290, 550 - codText.length * 32);
    addBoldText(lines, codX, 344, "3", 2, 2, codText);

    lines.push(`BAR 12,410,552,3`);

    // 4. CENTERED BARCODE + CENTERED BOLD PARCEL ID
    // Center X = 288. For typical 9-12 char CODE128 with narrow=3, width ~340-400 dots
    const barcodeX = Math.max(30, Math.round(288 - 175));
    lines.push(`BARCODE ${barcodeX},424,"128",82,0,0,3,3,"${parcelId}"`);

    // Font "3" at 1,1 is ~16 dots wide per char => exact horizontal centering
    const idX = Math.max(24, Math.round(288 - (parcelId.length * 16) / 2));
    addBoldText(lines, idX, 518, "3", 1, 1, parcelId);

    lines.push(`PRINT ${copies},1`);

    const encoder = new TextEncoder();
    const payload = encoder.encode(lines.join('\r\n') + '\r\n');

    log(`Sending bold TSPL (${payload.length} bytes)...`);
    await sendBytes(payload);
    log('Print sent successfully!');
  }

  async function printTest(settings) {
    const encoder = new TextEncoder();
    const cmd = encoder.encode(
      `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
      `GAP ${settings.gap} mm, 0 mm\r\n` +
      `CLS\r\n` +
      `BOX 12,10,564,566,3\r\n` +
      `TEXT 24,30,"3",0,2,2,"HIDDEN GEAR"\r\n` +
      `TEXT 24,100,"3",0,2,2,"0188192070"\r\n` +
      `BARCODE 113,200,"128",82,0,0,3,3,"HG-TEST-01"\r\n` +
      `TEXT 208,295,"3",0,1,1,"HG-TEST-01"\r\n` +
      `PRINT 1,1\r\n`
    );
    await sendBytes(cmd);
    log('Test print sent.');
  }

  return { connect, disconnect, printOrderNative, printTest };
})();