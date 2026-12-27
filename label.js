// label.js - Hidden Gear Label Studio Logic (1:1 Live Preview + Smart Auto-Fill)
const STORAGE_KEY = 'hg_saved_orders_v1';
const SETTINGS_KEY = 'hg_printer_settings_v1';

const defaultSettings = {
  width: 72,
  height: 72,
  gap: 2,
  density: 10,
  speed: 3,
  direction: 1,
  threshold: 150,
  copies: 1
};

const $ = (id) => document.getElementById(id);

function loadOrders() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
}

function saveOrders(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  $('savedCount').textContent = list.length;
}

function getSettings() {
  return { ...defaultSettings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
}

function applySettingsToForm() {
  const s = getSettings();
  $('setWidth').value = s.width;
  $('setHeight').value = s.height;
  $('setGap').value = s.gap;
  $('setDensity').value = s.density;
  $('setSpeed').value = s.speed;
  $('setDirection').value = s.direction;
  $('setThreshold').value = s.threshold;
  $('setCopies').value = s.copies;
}

function formatDatePretty(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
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

function updatePreview() {
  const name = $('custName').value.trim() || 'Customer Name';
  const phone = $('custPhone').value.trim() || '01XXXXXXXXX';
  const addr = $('custAddress').value.trim() || 'Delivery address will appear here';
  const parcelId = ($('parcelId').value.trim() || 'HG-000000').toUpperCase();
  const courier = $('courierName').value.toUpperCase();
  const cod = $('codAmount').value || '0';
  const payStatus = $('paymentStatus').value.toUpperCase();
  const rawNote = $('orderNote').value.trim();
  const dateVal = $('orderDate').value || new Date().toISOString().slice(0, 10);

  $('pDate').textContent = formatDatePretty(dateVal);
  $('pTime').textContent = formatTimeNow();
  $('pName').textContent = name.slice(0, 17);
  $('pPhone').textContent = phone;
  $('pAddress').textContent = addr;
  $('pParcelId').textContent = parcelId;

  const weightLabel = rawNote
    ? /^[0-9.]+$/.test(rawNote)
      ? `WEIGHT: ${rawNote} Kg`
      : `WEIGHT: ${rawNote.slice(0, 18)}`
    : '';
  $('pWeight').textContent = weightLabel;

  const payLabel =
    payStatus === 'EXCHANGE'
      ? 'EXCHANGE PARCEL'
      : payStatus === 'PAID'
      ? 'PAYMENT STATUS:'
      : 'CASH ON DELIVERY:';
  $('pPayLabel').textContent = payLabel;
  $('pCourierLine').textContent = `COURIER: ${courier}`;
  $('pCod').textContent = payStatus === 'PAID' ? 'PAID' : `Tk ${cod}`;

  JsBarcode('#barcodeSvg', parcelId, {
    format: 'CODE128',
    displayValue: false,
    height: 38,
    width: parcelId.length >= 11 ? 1.7 : 2.2,
    margin: 0
  });
}

function getFormOrder() {
  return {
    id: Date.now(),
    name: $('custName').value.trim(),
    phone: $('custPhone').value.trim(),
    address: $('custAddress').value.trim(),
    parcelId: $('parcelId').value.trim().toUpperCase(),
    courier: $('courierName').value,
    cod: $('codAmount').value || '0',
    paymentStatus: $('paymentStatus').value,
    note: $('orderNote').value.trim(),
    date: $('orderDate').value || new Date().toISOString().slice(0, 10)
  };
}

function saveCurrentOrder() {
  const order = getFormOrder();
  if (!order.name || !order.phone || !order.parcelId) {
    alert('Please fill Name, Mobile Number, and Parcel ID.');
    return false;
  }
  const list = loadOrders();
  list.unshift(order);
  saveOrders(list);
  renderOrders();
  return true;
}

function renderOrders(filter = '') {
  const q = filter.toLowerCase();
  const list = loadOrders().filter(
    (o) =>
      o.name.toLowerCase().includes(q) ||
      o.phone.toLowerCase().includes(q) ||
      o.parcelId.toLowerCase().includes(q)
  );
  $('savedCount').textContent = loadOrders().length;

  const tbody = $('customerList');
  tbody.innerHTML = '';
  list.forEach((o) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${o.date}</td>
      <td><strong>${o.parcelId}</strong></td>
      <td>${o.name}</td>
      <td>${o.phone}</td>
      <td>${o.paymentStatus === 'PAID' ? 'PAID' : 'Tk ' + o.cod} (${o.paymentStatus})</td>
      <td>
        <button class="btn btn-sm btn-primary" onclick="loadOrder(${o.id})">Reprint</button>
        <button class="btn btn-sm btn-secondary" onclick="loadOrder(${o.id}, true)">Exchange</button>
        <button class="btn btn-sm btn-outline" onclick="deleteOrder(${o.id})">Del</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

window.loadOrder = (id, isExchange = false) => {
  const o = loadOrders().find((item) => item.id === id);
  if (!o) return;
  $('custName').value = o.name;
  $('custPhone').value = o.phone;
  $('custAddress').value = o.address;
  $('parcelId').value = o.parcelId;
  $('courierName').value = o.courier;
  $('codAmount').value = isExchange ? '0' : o.cod;
  $('paymentStatus').value = isExchange ? 'EXCHANGE' : o.paymentStatus;
  $('orderNote').value = isExchange ? 'EXCHANGE' : o.note;
  $('orderDate').value = new Date().toISOString().slice(0, 10);
  updatePreview();
  switchTab('create');
};

window.deleteOrder = (id) => {
  const list = loadOrders().filter((item) => item.id !== id);
  saveOrders(list);
  renderOrders($('searchInput').value);
};

async function captureLabelCanvas() {
  return await html2canvas($('labelPreview'), { scale: 3, backgroundColor: '#ffffff' });
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-content').forEach((s) => {
    s.classList.toggle('active', s.id === `tab-${tabName}`);
  });
}

// Smart Auto-Fill Parser (Name, Mobile, Address, Tracking ID, COD, Weight)
function parseSmartText(raw) {
  const text = (raw || '').trim();
  if (!text) return;

  const getField = (regex) => {
    const m = text.match(regex);
    return m ? m[1].trim() : '';
  };

  const name = getField(/(?:name|customer)\s*[:\-]\s*(.+)/i);
  const phone = getField(/(?:mobile|phone|number|call|cell)\s*[:\-]\s*([0-9+\-\s]{7,20})/i);
  const address = getField(/(?:address|location|addr)\s*[:\-]\s*(.+)/i);
  const tracking = getField(/(?:tracking\s*id|parcel\s*id|consignment\s*id|invoice|id)\s*[:\-]\s*([A-Za-z0-9\-]+)/i);
  const cod = getField(/(?:cod|amount|price|tk|total)\s*[:\-]\s*([0-9,]+)/i);
  const weight = getField(/(?:weight|wt)\s*[:\-]\s*([0-9.]+)/i);

  if (name) $('custName').value = name;
  if (phone) $('custPhone').value = phone.replace(/\s+/g, '');
  if (address) $('custAddress').value = address;
  if (tracking) $('parcelId').value = tracking.toUpperCase();
  if (cod) {
    $('codAmount').value = cod.replace(/,/g, '');
    $('paymentStatus').value = 'COD';
  }
  if (weight) $('orderNote').value = weight;

  if (/paid/i.test(text) && !cod) {
    $('paymentStatus').value = 'PAID';
    $('codAmount').value = '0';
  }

  updatePreview();
}

// Event Listeners
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

['custName', 'custPhone', 'custAddress', 'parcelId', 'courierName', 'codAmount', 'paymentStatus', 'orderNote', 'orderDate']
  .forEach((id) => $(id).addEventListener('input', updatePreview));

$('btnSmartFill')?.addEventListener('click', () => {
  parseSmartText($('smartPaste').value);
});

$('btnClearPaste')?.addEventListener('click', () => {
  $('smartPaste').value = '';
});

// Auto-fill automatically on paste; Enter works normally for new lines
$('smartPaste')?.addEventListener('paste', () => {
  setTimeout(() => parseSmartText($('smartPaste').value), 50);
});

$('btnSaveOnly').addEventListener('click', () => {
  if (saveCurrentOrder()) alert('Customer order saved!');
});

$('btnSaveAndPrint').addEventListener('click', async () => {
  if (!saveCurrentOrder()) return;
  try {
    await ThermalPrinter.printOrderNative(getFormOrder(), getSettings());
  } catch (err) {
    alert(err.message);
  }
});

$('btnBtPrint').addEventListener('click', async () => {
  try {
    await ThermalPrinter.printOrderNative(getFormOrder(), getSettings());
  } catch (err) {
    alert(err.message);
  }
});

$('btnNewOrder').addEventListener('click', () => {
  $('labelForm').reset();
  if ($('smartPaste')) $('smartPaste').value = '';
  $('orderDate').value = new Date().toISOString().slice(0, 10);
  $('parcelId').value = 'HG-' + String(Date.now()).slice(-6);
  updatePreview();
});

$('btnSystemPrint').addEventListener('click', () => window.print());

$('btnDownloadImg').addEventListener('click', async () => {
  const canvas = await captureLabelCanvas();
  const link = document.createElement('a');
  link.download = `${$('parcelId').value || 'label'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
});

$('btnDownloadPdf').addEventListener('click', async () => {
  const canvas = await captureLabelCanvas();
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [72, 72] });
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 72, 72);
  pdf.save(`${$('parcelId').value || 'label'}.pdf`);
});

$('searchInput').addEventListener('input', (e) => renderOrders(e.target.value));

// Printer Settings Events
$('btnConnectBt').addEventListener('click', async () => {
  try {
    await ThermalPrinter.connect();
  } catch (err) {
    alert(err.message);
  }
});

$('btnDisconnectBt').addEventListener('click', () => ThermalPrinter.disconnect());

$('btnTestPrint').addEventListener('click', async () => {
  try {
    await ThermalPrinter.printTest(getSettings());
  } catch (err) {
    alert(err.message);
  }
});

$('btnSaveSettings').addEventListener('click', () => {
  const settings = {
    width: Number($('setWidth').value),
    height: Number($('setHeight').value),
    gap: Number($('setGap').value),
    density: Number($('setDensity').value),
    speed: Number($('setSpeed').value),
    direction: Number($('setDirection').value),
    threshold: Number($('setThreshold').value),
    copies: Number($('setCopies').value)
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  alert('Printer settings saved!');
});

// Keep live time ticking in preview
setInterval(() => {
  if ($('pTime')) $('pTime').textContent = formatTimeNow();
}, 1000);

// Init
$('orderDate').value = new Date().toISOString().slice(0, 10);
$('parcelId').value = 'HG-' + String(Date.now()).slice(-6);
applySettingsToForm();
updatePreview();
renderOrders();