// printer.js - M860 [TSPL] Professional Layout (Proportional Bold Fonts + Borders)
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

  // Format date like "27 Dec 2026"
  function formatDatePretty(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return cleanText(dateStr);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // Native TSPL Layout (Clean Borders, Proportional Bold Text, Centered Barcode)
  async function printOrderNative(order, settings) {
    const w = settings.width || 72;
    const h = settings.height || 72;
    const gap = settings.gap ?? 2;
    const speed = settings.speed || 3;
    const density = settings.density || 10; // slightly darker for crisp bold look
    const dir = settings.direction ?? 1;
    const copies = settings.copies || 1;

    const parcelId = cleanText(order.parcelId || 'HG-000000').toUpperCase();
    const custName = cleanText(order.name || 'Customer').slice(0, 22);
    const custPhone = cleanText(order.phone || '');
    const payStatus = cleanText(order.paymentStatus || 'COD').toUpperCase();
    const courier = cleanText(order.courier || 'PATHAO').toUpperCase();
    const prettyDate = formatDatePretty(order.date);
    const codText = payStatus === 'PAID' ? 'PAID' : `Tk ${cleanText(order.cod || '0')}`;
    const addrLines = wrapText(order.address || '', 36).slice(0, 3);
    const note = cleanText(order.note || '');

    // Outer frame: x=14..562 (width 548 dots), y=12..564 (height 552 dots)
    const lines = [
      `SIZE ${w} mm, ${h} mm`,
      `GAP ${gap} mm, 0 mm`,
      `SPEED ${speed}`,
      `DENSITY ${density}`,
      `DIRECTION ${dir}`,
      `REFERENCE 0,0`,
      `CLS`,

      // Crisp outer border
      `BOX 14,12,562,564,3`,

      // 1. Header: Bold proportional brand name (2,2 = no stretching!)
      `TEXT 28,24,"3",0,2,2,"HIDDEN GEAR"`,
      `TEXT 410,30,"2",0,1,1,"${prettyDate}"`,
      `TEXT 410,56,"2",0,1,1,"[${courier}]"`,

      // Shop contact line
      `TEXT 28,84,"2",0,1,1,"Dhanmondi, Dhaka | Hotline: 09658-294281"`,
      `TEXT 28,110,"2",0,1,1,"WhatsApp: 01626-785726"`,
      `BAR 14,138,548,3`,

      // 2. Customer Info (Font "3" at 1,1 or "4" at 1,1 for thick, clear letters)
      `TEXT 28,150,"2",0,1,1,"SHIP TO:"`,
      `TEXT 28,174,"4",0,1,1,"${custName}"`,
      `TEXT 28,214,"4",0,1,1,"${custPhone}"`
    ];

    // Address lines (up to 3 clean lines)
    let y = 260;
    for (const line of addrLines) {
      lines.push(`TEXT 28,${y},"2",0,1,1,"${line}"`);
      y += 26;
    }

    // 3. Payment / COD Highlight Row
    lines.push(`BAR 14,344,548,3`);
    const payLabel =
      payStatus === 'EXCHANGE'
        ? 'EXCHANGE PARCEL:'
        : payStatus === 'PAID'
        ? 'PAYMENT STATUS:'
        : 'CASH ON DELIVERY:';
    lines.push(`TEXT 28,364,"2",0,1,1,"${payLabel}"`);
    lines.push(`TEXT 275,356,"4",0,1,1,"${codText}"`);
    if (note) {
      lines.push(`TEXT 28,398,"1",0,1,1,"NOTE: ${note.slice(0, 44)}"`);
    }
    lines.push(`BAR 14,420,548,3`);

    // 4. Native Barcode (human-readable disabled so we print a crisp bold ID below it)
    lines.push(`BARCODE 70,434,"128",72,0,0,3,3,"${parcelId}"`);

    // Centered bold Parcel ID below barcode
    const idX = Math.max(40, Math.round(288 - (parcelId.length * 16) / 2));
    lines.push(`TEXT ${idX},516,"3",0,1,1,"${parcelId}"`);

    lines.push(`PRINT ${copies},1`);

    const encoder = new TextEncoder();
    const payload = encoder.encode(lines.join('\r\n') + '\r\n');

    log(`Sending styled TSPL (${payload.length} bytes)...`);
    await sendBytes(payload);
    log('Print sent successfully!');
  }

  async function printTest(settings) {
    const encoder = new TextEncoder();
    const cmd = encoder.encode(
      `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
      `GAP ${settings.gap} mm, 0 mm\r\n` +
      `CLS\r\n` +
      `BOX 14,12,562,564,3\r\n` +
      `TEXT 40,40,"3",0,2,2,"HIDDEN GEAR"\r\n` +
      `BARCODE 70,150,"128",72,0,0,3,3,"HG-TEST-01"\r\n` +
      `TEXT 190,235,"3",0,1,1,"HG-TEST-01"\r\n` +
      `PRINT 1,1\r\n`
    );
    await sendBytes(cmd);
    log('Test print sent.');
  }

  return { connect, disconnect, printOrderNative, printTest };
})();