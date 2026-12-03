const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
let authMode = 'login';
let currentView = 'dashboard';
let scannedDraft = null;

async function api(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('X-CSRF-Token', csrfToken);
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function init() {
  try {
    const res = await api('../api/auth.php?action=me');
    if (res.user) {
      showApp(res.user);
    } else {
      showAuth();
    }
  } catch {
    showAuth();
  }
}

function showAuth() {
  document.getElementById('authSection').classList.remove('d-none');
  document.getElementById('appSection').classList.add('d-none');
}

function showApp(user) {
  document.getElementById('authSection').classList.add('d-none');
  document.getElementById('appSection').classList.remove('d-none');
  document.getElementById('userBadge').textContent = `${user.full_name} (${user.email})`;
  renderView(currentView);
}

document.getElementById('tabLogin').onclick = () => {
  authMode = 'login';
  document.getElementById('tabLogin').classList.add('active');
  document.getElementById('tabRegister').classList.remove('active');
  document.getElementById('nameGroup').classList.add('d-none');
  document.getElementById('authSubmitBtn').textContent = 'Sign In';
};

document.getElementById('tabRegister').onclick = () => {
  authMode = 'register';
  document.getElementById('tabRegister').classList.add('active');
  document.getElementById('tabLogin').classList.remove('active');
  document.getElementById('nameGroup').classList.remove('d-none');
  document.getElementById('authSubmitBtn').textContent = 'Create Account';
};

document.getElementById('authForm').onsubmit = async (e) => {
  e.preventDefault();
  const errBox = document.getElementById('authError');
  errBox.classList.add('d-none');
  try {
    const payload = {
      full_name: document.getElementById('authName').value,
      email: document.getElementById('authEmail').value,
      password: document.getElementById('authPassword').value,
    };
    const res = await api(`../api/auth.php?action=${authMode}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    showApp(res.user);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('d-none');
  }
};

document.getElementById('logoutBtn').onclick = async () => {
  await api('../api/auth.php?action=logout', { method: 'POST' });
  showAuth();
};

document.querySelectorAll('#sidebarLinks button').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('#sidebarLinks button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentView = btn.dataset.view;
    renderView(currentView);
  };
});

async function renderView(view) {
  const container = document.getElementById('viewContainer');
  container.innerHTML = '<div class="text-muted">Loading...</div>';

  if (view === 'dashboard') {
    const data = await api('../api/dashboard.php');
    container.innerHTML = `
      <h3 class="fw-bold mb-4">Personal Shopping Dashboard</h3>
      <div class="row g-3 mb-4">
        <div class="col-md-3"><div class="card p-3"><small class="text-muted">Spent Today</small><div class="fs-4 fw-bold tabular-nums">${data.kpis.spend_today.toFixed(2)}</div></div></div>
        <div class="col-md-3"><div class="card p-3"><small class="text-muted">This Week</small><div class="fs-4 fw-bold tabular-nums">${data.kpis.spend_week.toFixed(2)}</div></div></div>
        <div class="col-md-3"><div class="card p-3"><small class="text-muted">This Month</small><div class="fs-4 fw-bold tabular-nums">${data.kpis.spend_month.toFixed(2)}</div></div></div>
        <div class="col-md-3"><div class="card p-3"><small class="text-muted">Receipts Scanned</small><div class="fs-4 fw-bold tabular-nums">${data.kpis.receipts_count}</div></div></div>
      </div>
      <div class="row g-4">
        <div class="col-lg-8"><div class="card p-3"><h6>Daily Shopping Expenses</h6><canvas id="dailyChart" height="120"></canvas></div></div>
        <div class="col-lg-4"><div class="card p-3"><h6>Spending by Store</h6><canvas id="storeChart" height="220"></canvas></div></div>
      </div>
    `;
    new Chart(document.getElementById('dailyChart'), {
      type: 'bar',
      data: {
        labels: data.charts.daily_spend.map((d) => d.label),
        datasets: [{ label: 'Total', data: data.charts.daily_spend.map((d) => d.total), backgroundColor: '#0f172a' }],
      },
    });
    new Chart(document.getElementById('storeChart'), {
      type: 'doughnut',
      data: {
        labels: data.charts.spend_by_store.map((s) => s.store),
        datasets: [{ data: data.charts.spend_by_store.map((s) => s.total), backgroundColor: ['#0f172a', '#16a34a', '#dc2626', '#64748b'] }],
      },
    });
  } else if (view === 'scan') {
    container.innerHTML = `
      <h3 class="fw-bold mb-3">AI Receipt Scanner</h3>
      <div class="card p-4 mb-4">
        <input type="file" id="receiptFileInput" accept="image/*,application/pdf" capture="environment" class="form-control mb-3">
        <button id="scanBtn" class="btn btn-dark">Extract Receipt Data with AI</button>
        <div id="scanStatus" class="mt-3"></div>
      </div>
      <div id="reviewContainer"></div>
    `;
    document.getElementById('scanBtn').onclick = async () => {
      const file = document.getElementById('receiptFileInput').files[0];
      if (!file) return;
      document.getElementById('scanStatus').textContent = 'Scanning receipt...';
      const fd = new FormData();
      fd.append('receipt', file);
      try {
        scannedDraft = await api('../api/scan.php', { method: 'POST', body: fd });
        document.getElementById('scanStatus').textContent = 'Extraction ready. Review and confirm below.';
        renderReviewScreen();
      } catch (err) {
        document.getElementById('scanStatus').innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
      }
    };
  } else if (view === 'receipts') {
    const res = await api('../api/receipts.php');
    container.innerHTML = `
      <h3 class="fw-bold mb-3">My Receipts</h3>
      <div class="card">
        <table class="table table-hover mb-0">
          <thead><tr><th>Date</th><th>Store</th><th>Receipt #</th><th class="text-end">Total</th></tr></thead>
          <tbody>
            ${res.receipts.map((r) => `<tr><td class="tabular-nums">${r.purchase_date}</td><td>${r.store_name}</td><td>${r.receipt_number || '—'}</td><td class="text-end tabular-nums fw-bold">${r.currency} ${Number(r.total_amount).toFixed(2)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (view === 'comparison') {
    const res = await api('../api/comparison.php');
    container.innerHTML = `
      <h3 class="fw-bold mb-3">Supermarket Price Comparison</h3>
      <div class="card overflow-auto">
        <table class="table mb-0">
          <thead><tr><th>Product</th>${res.stores.map((s) => `<th class="text-end">${s}</th>`).join('')}</tr></thead>
          <tbody>
            ${res.products.map((p) => `<tr><td>${p.product_name}</td>${res.stores.map((s) => `<td class="text-end tabular-nums">${p.stores[s] ? `${p.currency} ${p.stores[s].price}<br><small class="text-muted">${p.stores[s].date}</small>` : '—'}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (view === 'assistant') {
    container.innerHTML = `
      <h3 class="fw-bold mb-3">AI Shopping Analyst</h3>
      <div class="card p-4">
        <div class="input-group mb-3">
          <input type="text" id="assistantInput" class="form-control" placeholder="Ask about your spending or price hikes...">
          <button id="assistantAskBtn" class="btn btn-dark">Ask Analyst</button>
        </div>
        <div id="assistantReply" class="p-3 bg-light border rounded">Ask a question grounded in your database.</div>
      </div>
    `;
    document.getElementById('assistantAskBtn').onclick = async () => {
      const q = document.getElementById('assistantInput').value;
      document.getElementById('assistantReply').textContent = 'Analyzing your database...';
      const res = await api('../api/assistant.php', { method: 'POST', body: JSON.stringify({ question: q }) });
      document.getElementById('assistantReply').textContent = res.answer;
    };
  }
}

function renderReviewScreen() {
  const ex = scannedDraft.extracted;
  const el = document.getElementById('reviewContainer');
  el.innerHTML = `
    <div class="card p-4">
      <h5 class="fw-bold">Review & Confirm Extracted Receipt</h5>
      <div class="row g-2 mb-3">
        <div class="col-md-4"><input id="revStore" class="form-control" value="${ex.store || ''}"></div>
        <div class="col-md-3"><input id="revDate" type="date" class="form-control" value="${ex.date || ''}"></div>
        <div class="col-md-2"><input id="revCurrency" class="form-control" value="${ex.currency || 'KES'}"></div>
        <div class="col-md-3"><input id="revTotal" type="number" step="0.01" class="form-control" value="${ex.total || 0}"></div>
      </div>
      <table class="table table-sm">
        <thead><tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Total</th></tr></thead>
        <tbody>
          ${(ex.items || []).map((it, idx) => `
            <tr>
              <td><input class="form-control form-control-sm item-name" data-i="${idx}" value="${it.canonical_name || it.raw_name}"></td>
              <td><input type="number" class="form-control form-control-sm item-qty" data-i="${idx}" value="${it.quantity}"></td>
              <td><input type="number" step="0.01" class="form-control form-control-sm item-unit" data-i="${idx}" value="${it.unit_price}"></td>
              <td><input type="number" step="0.01" class="form-control form-control-sm item-tot" data-i="${idx}" value="${it.total_price}"></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <button id="saveReceiptBtn" class="btn btn-success">Confirm & Save Receipt</button>
    </div>
  `;
  document.getElementById('saveReceiptBtn').onclick = async () => {
    const items = ex.items.map((it, idx) => ({
      ...it,
      canonical_name: document.querySelector(`.item-name[data-i="${idx}"]`).value,
      quantity: Number(document.querySelector(`.item-qty[data-i="${idx}"]`).value),
      unit_price: Number(document.querySelector(`.item-unit[data-i="${idx}"]`).value),
      total_price: Number(document.querySelector(`.item-tot[data-i="${idx}"]`).value),
    }));
    const saved = await api('../api/receipts.php', {
      method: 'POST',
      body: JSON.stringify({
        store_name: document.getElementById('revStore').value,
        purchase_date: document.getElementById('revDate').value,
        currency: document.getElementById('revCurrency').value,
        total_amount: Number(document.getElementById('revTotal').value),
        image_path: scannedDraft.upload.image_path,
        image_mime: scannedDraft.upload.image_mime,
        file_hash: scannedDraft.upload.file_hash,
        items,
      }),
    });
    el.innerHTML = `<div class="alert alert-success">Saved Receipt #${saved.receipt_id}! ${saved.alerts_created} alert(s) triggered.</div>`;
  };
}

init();
