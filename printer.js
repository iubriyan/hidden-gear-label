// printer.js - M860 [TSPL] Native Text & Barcode Driver (Fast & Never Hangs)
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

  // Safely send tiny chunks so M860 never hangs or throws GATT error
  async function sendBytes(bytes) {
    if (!characteristic) {
      throw new Error('প্রিন্টার কানেক্ট করা নেই। Printer Settings-এ গিয়ে Connect করো।');
    }
    if (isBusy) {
      throw new Error('আগের প্রিন্ট এখনো চলছে, ২ সেকেন্ড অপেক্ষা করো।');
    }
    isBusy = true;
    try {
      const chunkSize = 100; // safe small packet for M860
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

  // Helper: sanitize quotes & wrap long addresses cleanly for TSPL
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

  // Native TSPL Command Generator (exact style of your clearest print!)
  async function printOrderNative(order, settings) {
    const w = settings.width || 72;
    const h = settings.height || 72;
    const gap = settings.gap ?? 2;
    const speed = settings.speed || 3;
    const density = settings.density || 8;
    const dir = settings.direction ?? 1;
    const copies = settings.copies || 1;

    const parcelId = cleanText(order.parcelId || 'HG-000000').toUpperCase();
    const custName = cleanText(order.name || 'Customer').slice(0, 26);
    const custPhone = cleanText(order.phone || '');
    const payStatus = cleanText(order.paymentStatus || 'COD').toUpperCase();
    const codText = payStatus === 'PAID' ? 'PAID (Tk 0)' : `Tk ${cleanText(order.cod || '0')}`;
    const addrLines = wrapText(order.address || '', 34).slice(0, 3);
    const note = cleanText(order.note || '');

    const lines = [
      `SIZE ${w} mm, ${h} mm`,
      `GAP ${gap} mm, 0 mm`,
      `SPEED ${speed}`,
      `DENSITY ${density}`,
      `DIRECTION ${dir}`,
      `REFERENCE 0,0`,
      `CLS`,

      // Header: Brand & Date
      `TEXT 20,18,"3",0,1,2,"HIDDEN GEAR"`,
      `TEXT 395,28,"2",0,1,1,"${cleanText(order.date)}"`,
      `TEXT 20,70,"2",0,1,1,"Dhanmondi, Dhaka  Hotline: 09658294281"`,
      `TEXT 20,96,"2",0,1,1,"WhatsApp: 01626785726  [${cleanText(order.courier || 'PATHAO')}]"`,
      `BAR 20,124,536,3`,

      // Customer Details
      `TEXT 20,136,"2",0,1,1,"SHIP TO:"`,
      `TEXT 20,162,"3",0,1,2,"${custName}"`,
      `TEXT 20,214,"3",0,1,2,"${custPhone}"`
    ];

    // Address lines
    let y = 268;
    for (const line of addrLines) {
      lines.push(`TEXT 20,${y},"2",0,1,1,"${line}"`);
      y += 28;
    }

    // Divider & COD Row
    lines.push(`BAR 20,360,536,3`);
    lines.push(`TEXT 20,374,"2",0,1,1,"${payStatus === 'EXCHANGE' ? 'EXCHANGE PARCEL' : 'CASH ON DELIVERY:'}"`);
    lines.push(`TEXT 265,368,"3",0,1,2,"${codText}"`);
    if (note) {
      lines.push(`TEXT 20,412,"1",0,1,1,"NOTE: ${note.slice(0, 42)}"`);
    }

    // Native Barcode + Parcel ID (100% sharp & scannable)
    lines.push(`BARCODE 60,442,"128",82,1,0,3,3,"${parcelId}"`);
    lines.push(`PRINT ${copies},1`);

    const encoder = new TextEncoder();
    const payload = encoder.encode(lines.join('\r\n') + '\r\n');

    log(`Sending native TSPL (${payload.length} bytes)...`);
    await sendBytes(payload);
    log('Print sent successfully!');
  }

  async function printTest(settings) {
    const encoder = new TextEncoder();
    const cmd = encoder.encode(
      `SIZE ${settings.width} mm, ${settings.height} mm\r\n` +
      `GAP ${settings.gap} mm, 0 mm\r\n` +
      `CLS\r\n` +
      `TEXT 40,40,"3",0,1,2,"HIDDEN GEAR OK"\r\n` +
      `BARCODE 60,120,"128",70,1,0,3,3,"HG-TEST-01"\r\n` +
      `PRINT 1,1\r\n`
    );
    await sendBytes(cmd);
    log('Test print sent.');
  }

  return { connect, disconnect, printOrderNative, printTest };
})();