// label.js - Hidden Gear Label Studio Logic
const STORAGE_KEY = 'hg_saved_orders_v1';
const SETTINGS_KEY = 'hg_printer_settings_v1';

const defaultSettings = {
  width: 72,
  height: 72,
  gap: 2,
  density: 8,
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

function updatePreview() {
  const name = $('custName').value.trim() || 'Customer Name';
  const phone = $('custPhone').value.trim() || '01XXXXXXXXX';
  const addr = $('custAddress').value.trim() || 'Delivery address will appear here';
  const parcelId = ($('parcelId').value.trim() || 'HG-000000').toUpperCase();
  const courier = $('courierName').value;
  const cod = $('codAmount').value || '0';
  const payStatus = $('paymentStatus').value;
  const note = $('orderNote').value.trim() || '-';
  const dateVal = $('orderDate').value || new Date().toISOString().slice(0, 10);

  $('pName').textContent = name;
  $('pPhone').textContent = phone;
  $('pAddress').textContent = addr;
  $('pParcelId').textContent = parcelId;
  $('pCourier').textContent = courier;
  $('pDate').textContent = dateVal;
  $('pPayBadge').textContent = payStatus;
  $('pCod').textContent = payStatus === 'PAID' ? 'PAID (৳0)' : `৳${cod}`;
  $('pNote').textContent = note;

  JsBarcode('#barcodeSvg', parcelId, {
    format: 'CODE128',
    displayValue: false,
    height: 40,
    width: 2,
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
      <td>${o.paymentStatus === 'PAID' ? 'PAID' : '৳' + o.cod} (${o.paymentStatus})</td>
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
  $('orderNote').value = isExchange ? 'EXCHANGE PARCEL' : o.note;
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

// Event Listeners
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

['custName', 'custPhone', 'custAddress', 'parcelId', 'courierName', 'codAmount', 'paymentStatus', 'orderNote', 'orderDate']
  .forEach((id) => $(id).addEventListener('input', updatePreview));

$('btnSaveOnly').addEventListener('click', () => {
  if (saveCurrentOrder()) alert('Customer order saved!');
});

$('btnSaveAndPrint').addEventListener('click', async () => {
  if (!saveCurrentOrder()) return;
  try {
    const canvas = await captureLabelCanvas();
    await ThermalPrinter.printCanvas(canvas, getSettings());
  } catch (err) {
    alert(err.message);
  }
});

$('btnBtPrint').addEventListener('click', async () => {
  try {
    const canvas = await captureLabelCanvas();
    await ThermalPrinter.printCanvas(canvas, getSettings());
  } catch (err) {
    alert(err.message);
  }
});

$('btnNewOrder').addEventListener('click', () => {
  $('labelForm').reset();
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

// Init
$('orderDate').value = new Date().toISOString().slice(0, 10);
$('parcelId').value = 'HG-' + String(Date.now()).slice(-6);
applySettingsToForm();
updatePreview();
renderOrders();