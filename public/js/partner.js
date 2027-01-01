// public/js/partner.js
// پرتال همکاران (B2B): توکن ورود فقط در حافظه رم JS نگهداری می‌شود و در localStorage ذخیره نمی‌شود.

const API = '/api/partners';
let PARTNER_TOKEN = null;
let CURRENT_PARTNER = null;
let CATALOG = [];
let ORDERS = [];
const SELECTED_VARIANTS = new Map(); // productId -> variantId
const ORDER_QTYS = new Map(); // `${productId}:${variantId || 0}` -> qty
let toastTimer = null;

const catNames = {
  gaming: 'گیمینگ',
  work: 'اداری و حرفه‌ای',
  engineering: 'مهندسی',
  ultrabook: 'اولترابوک',
  student: 'دانشجویی'
};

const fa = (n) => Number(n || 0).toLocaleString('fa-IR');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const enDigits = (s) => String(s ?? '')
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

function parseDbDate(v) {
  if (!v) return null;
  const s = String(v).trim().replace(' ', 'T');
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}
function fmtDate(v) {
  const d = parseDbDate(v);
  return d ? d.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }) : '—';
}
function fmtTime(v) {
  const d = parseDbDate(v);
  return d ? d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }) : '';
}

function safeImgUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/') || s.startsWith('/images/') || /^https:\/\//i.test(s)) return s;
  return '';
}

function showToast(msg, isErr = false) {
  const t = document.getElementById('toast');
  if (!t) return;
  const use = t.querySelector('use');
  const span = t.querySelector('span');
  if (use) use.setAttribute('href', isErr ? '#ic-alert' : '#ic-check');
  if (span) span.innerText = msg;
  t.classList.toggle('err', isErr);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

function setMsg(id, text, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'msg-box' + (type ? ` ${type}` : '');
  el.innerText = text || '';
}

// ---------- تم روشن / تیره ----------
function syncThemeIcons() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const href = isDark ? '#ic-sun' : '#ic-moon';
  ['authThemeBtn', 'portalThemeBtn'].forEach((id) => {
    const use = document.querySelector(`#${id} use`);
    if (use) use.setAttribute('href', href);
  });
}
function toggleTheme() {
  const h = document.documentElement;
  const next = h.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  h.setAttribute('data-theme', next);
  try { localStorage.setItem('lk_partner_theme', next); } catch (e) {}
  syncThemeIcons();
}
(function initTheme() {
  try {
    const saved = localStorage.getItem('lk_partner_theme');
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.setAttribute('data-theme', saved);
    }
  } catch (e) {}
  syncThemeIcons();
})();

// ---------- ارتباط با سرور ----------
async function api(path, options = {}) {
  const { skipAuth, ...fetchOpts } = options;
  const headers = { 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) };
  if (PARTNER_TOKEN) headers.Authorization = 'Bearer ' + PARTNER_TOKEN;
  const res = await fetch(API + path, { ...fetchOpts, headers });
  if (res.status === 401 && !skipAuth) {
    partnerLogout('نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.');
    throw new Error('نشست شما منقضی شده است.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطای ارتباط با سرور');
  return data;
}

// ---------- احراز هویت ----------
function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((b) => b.classList.toggle('active', b.dataset.authTab === tab));
  document.getElementById('partnerLoginForm')?.classList.toggle('active', tab === 'login');
  document.getElementById('partnerRegisterForm')?.classList.toggle('active', tab === 'register');
  setMsg('loginMsg', '', '');
  setMsg('regMsg', '', '');
}

document.getElementById('partnerLoginForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg('loginMsg', '', '');
  const phone = enDigits(document.getElementById('loginPhone').value).trim();
  const password = document.getElementById('loginPass').value;
  const btn = document.getElementById('loginSubmitBtn');
  btn.disabled = true;
  try {
    const data = await api('/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
      skipAuth: true
    });
    PARTNER_TOKEN = data.token;
    CURRENT_PARTNER = data.partner;
    document.getElementById('loginPass').value = '';
    enterPortal();
  } catch (err) {
    setMsg('loginMsg', err.message, 'err');
    document.getElementById('loginPass').value = '';
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('partnerRegisterForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg('regMsg', '', '');
  const payload = {
    store_name: document.getElementById('regStore').value.trim(),
    contact_name: document.getElementById('regContact').value.trim(),
    phone: enDigits(document.getElementById('regPhone').value).trim(),
    city: document.getElementById('regCity').value.trim(),
    address: document.getElementById('regAddress').value.trim(),
    password: document.getElementById('regPass').value,
    note: document.getElementById('regNote').value.trim()
  };
  const btn = document.getElementById('regSubmitBtn');
  btn.disabled = true;
  try {
    const data = await api('/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true
    });
    setMsg('regMsg', data.message || 'درخواست همکاری شما با موفقیت ثبت شد.', 'ok');
    document.getElementById('loginPhone').value = payload.phone;
    document.getElementById('partnerRegisterForm').reset();
  } catch (err) {
    setMsg('regMsg', err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

function togglePass(inputId, btn) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const isPass = inp.type === 'password';
  inp.type = isPass ? 'text' : 'password';
  const use = btn?.querySelector('use');
  if (use) use.setAttribute('href', isPass ? '#ic-eye-off' : '#ic-eye');
}

function openForgotModal() {
  setMsg('forgotMsg', '', '');
  const loginPhone = document.getElementById('loginPhone')?.value?.trim() || '';
  const fp = document.getElementById('forgotPhone');
  if (fp && loginPhone) fp.value = loginPhone;
  document.getElementById('forgotModal')?.classList.add('open');
  if (fp) fp.focus();
}

function closeForgotModal() {
  document.getElementById('forgotModal')?.classList.remove('open');
}

document.getElementById('forgotModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeForgotModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('forgotModal')?.classList.contains('open')) {
    closeForgotModal();
  }
});

document.getElementById('forgotForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg('forgotMsg', '', '');
  const phone = enDigits(document.getElementById('forgotPhone').value).trim();
  const btn = document.getElementById('forgotSubmitBtn');
  btn.disabled = true;
  try {
    const data = await api('/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ phone }),
      skipAuth: true
    });
    setMsg('forgotMsg', data.message || 'درخواست ارسال شد.', 'ok');
  } catch (err) {
    setMsg('forgotMsg', err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

function enterPortal() {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('portalScreen').style.display = 'flex';
  document.getElementById('partnerStoreTitle').innerText = CURRENT_PARTNER?.store_name || 'پنل همکار';
  document.getElementById('partnerContactSub').innerText = [CURRENT_PARTNER?.contact_name, CURRENT_PARTNER?.city].filter(Boolean).join(' · ');
  document.getElementById('partnerTierBadge').innerText = `سطح همکاری: ${CURRENT_PARTNER?.tier_name || ''}`;
  document.getElementById('coAddress').value = CURRENT_PARTNER?.address || '';
  SELECTED_VARIANTS.clear();
  ORDER_QTYS.clear();
  updateStickyBar();
  switchPortalTab('catalog');
  loadCatalog();
  loadOrders();
}

function partnerLogout(noticeMsg) {
  PARTNER_TOKEN = null;
  CURRENT_PARTNER = null;
  CATALOG = [];
  ORDERS = [];
  SELECTED_VARIANTS.clear();
  ORDER_QTYS.clear();
  closeCheckoutModal();
  updateStickyBar();
  document.getElementById('portalScreen').style.display = 'none';
  document.getElementById('authScreen').style.display = 'flex';
  switchAuthTab('login');
  if (noticeMsg) setMsg('loginMsg', noticeMsg, 'err');
}

// ---------- تب‌ها ----------
function switchPortalTab(tab) {
  document.querySelectorAll('.portal-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('paneCatalog')?.classList.toggle('active', tab === 'catalog');
  document.getElementById('paneOrders')?.classList.toggle('active', tab === 'orders');
  if (tab === 'orders') loadOrders();
}

// ---------- کاتالوگ و لیست قیمت سریع ----------
async function loadCatalog() {
  const tbody = document.getElementById('catalogTableBody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="empty-state">در حال دریافت لیست قیمت همکار...</td></tr>';
  try {
    const res = await api('/catalog');
    CATALOG = Array.isArray(res.items) ? res.items : [];
    if (res.tier_name && CURRENT_PARTNER) {
      CURRENT_PARTNER.tier_name = res.tier_name;
      document.getElementById('partnerTierBadge').innerText = `سطح همکاری: ${res.tier_name}`;
    }
    for (const p of CATALOG) {
      if (Array.isArray(p.variants) && p.variants.length) {
        const def = p.variants.find((v) => v.is_default) || p.variants[0];
        if (!SELECTED_VARIANTS.has(p.id)) SELECTED_VARIANTS.set(p.id, def.id);
      }
    }
    populateBrands();
    renderCatalog();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="empty-state">${esc(err.message)}</td></tr>`;
  }
}

function populateBrands() {
  const sel = document.getElementById('catBrand');
  if (!sel) return;
  const current = sel.value || 'all';
  const brands = Array.from(new Set(CATALOG.map((p) => String(p.brand || '').trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b));
  sel.innerHTML = '<option value="all">همه برندها</option>' +
    brands.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
  if (brands.includes(current)) sel.value = current;
}

function getActivePricing(product) {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const chosenId = SELECTED_VARIANTS.get(product.id);
  const variant = variants.length ? (variants.find((v) => v.id === chosenId) || variants[0]) : null;
  const delta = variant ? Number(variant.price_delta || 0) : 0;
  const retail = Math.max(0, Number(product.retail_price || 0) + delta);
  const partner = Math.max(0, Number(product.partner_price || 0) + delta);
  const stock = variant ? Number(variant.stock || 0) : Number(product.stock || 0);
  const savings = Math.max(0, retail - partner);
  return { variant, retail, partner, stock, savings, key: `${product.id}:${variant ? variant.id : 0}` };
}

function getFilteredCatalog() {
  const q = (document.getElementById('catSearch')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('catCategory')?.value || 'all';
  const brand = document.getElementById('catBrand')?.value || 'all';
  const inStock = Boolean(document.getElementById('catInStock')?.checked);

  return CATALOG.filter((p) => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (brand !== 'all' && String(p.brand || '').toLowerCase() !== brand.toLowerCase()) return false;
    const pricing = getActivePricing(p);
    if (inStock && pricing.stock <= 0) return false;
    if (!q) return true;
    return [p.name, p.brand, p.sku, p.specs, p.cpu, p.gpu, catNames[p.category] || '']
      .some((f) => String(f || '').toLowerCase().includes(q));
  });
}

function buildShortSpecs(p) {
  if (p.specs) return p.specs;
  const parts = [];
  if (p.cpu) parts.push(p.cpu);
  if (p.ram_gb) parts.push(`${p.ram_gb}GB RAM`);
  if (p.storage_gb) parts.push(p.storage_gb >= 1024 && p.storage_gb % 1024 === 0 ? `${p.storage_gb / 1024}TB SSD` : `${p.storage_gb}GB SSD`);
  if (p.gpu) parts.push(p.gpu);
  return parts.join(' · ');
}

function renderCatalog() {
  const tbody = document.getElementById('catalogTableBody');
  const countTxt = document.getElementById('catalogCountTxt');
  if (!tbody) return;
  const list = getFilteredCatalog();
  const explicitCount = list.filter((p) => p.has_partner_price).length;
  if (countTxt) {
    countTxt.innerText = `${fa(list.length)} محصول (${fa(explicitCount)} مدل با قیمت اختصاصی سطح شما)`;
  }
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">محصولی با این فیلتر پیدا نشد.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map((p) => {
    const info = getActivePricing(p);
    const qty = ORDER_QTYS.get(info.key) || 0;
    const img = safeImgUrl(p.image);
    const shortSpecs = buildShortSpecs(p);
    const stockClass = info.stock <= 0 ? 'stock-out' : (info.stock <= 3 ? 'stock-low' : 'stock-ok');
    const stockTxt = info.stock <= 0 ? 'ناموجود' : `${fa(info.stock)} عدد`;
    const maxAllowed = Math.min(50, Math.max(0, info.stock));

    return `
      <tr class="${qty > 0 ? 'in-order' : ''}" data-prod-row="${p.id}">
        <td>
          <div class="prod-cell">
            <div class="prod-thumb">${img ? `<img src="${esc(img)}" alt="${esc(p.name)}" loading="lazy">` : '<svg class="p-ic" aria-hidden="true"><use href="#ic-laptop"/></svg>'}</div>
            <div>
              <div class="prod-name">${esc(p.name)}</div>
              <div class="prod-meta">
                <span>${esc(p.brand)}</span>
                <span>·</span>
                <span>${esc(catNames[p.category] || p.category)}</span>
                ${p.sku ? `<span class="sku-tag">${esc(p.sku)}</span>` : ''}
              </div>
              ${shortSpecs ? `<div class="prod-meta">${esc(shortSpecs)}</div>` : ''}
            </div>
          </div>
        </td>
        <td>
          ${Array.isArray(p.variants) && p.variants.length
            ? `<select class="variant-select" data-variant-for="${p.id}" aria-label="انتخاب کانفیگ">
                ${p.variants.map((v) => `<option value="${v.id}" ${info.variant && info.variant.id === v.id ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
              </select>`
            : '<span style="color:var(--muted);font-size:12px">کانفیگ استاندارد</span>'}
        </td>
        <td><span class="${stockClass}">${stockTxt}</span></td>
        <td class="price-num">
          <span class="price-retail ${p.has_partner_price && info.savings > 0 ? 'struck' : ''}">${fa(info.retail)} تومان</span>
        </td>
        <td class="price-num">
          ${p.has_partner_price
            ? `<span class="price-partner">${fa(info.partner)} تومان</span>${info.savings > 0 ? `<span class="save-txt">سود: ${fa(info.savings)} تومان</span>` : ''}`
            : `<span class="price-partner fallback">${fa(info.partner)} تومان</span><div style="margin-top:3px"><span class="badge-retail">قیمت عادی</span></div>`}
        </td>
        <td>
          <div class="qty-stepper">
            <button type="button" data-step="-1" data-prod="${p.id}" ${qty <= 0 ? 'disabled' : ''} aria-label="کم کردن">−</button>
            <input type="text" inputmode="numeric" data-qty-inp="${p.id}" value="${qty}" aria-label="تعداد" ${maxAllowed === 0 ? 'disabled' : ''}>
            <button type="button" data-step="1" data-prod="${p.id}" ${qty >= maxAllowed ? 'disabled' : ''} aria-label="افزودن">+</button>
          </div>
        </td>
      </tr>`;
  }).join('');

  tbody.querySelectorAll('[data-variant-for]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const pid = Number(sel.dataset.variantFor);
      SELECTED_VARIANTS.set(pid, Number(sel.value));
      renderCatalog();
    });
  });

  tbody.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = Number(btn.dataset.prod);
      const step = Number(btn.dataset.step);
      setOrderQty(pid, step, true);
    });
  });

  tbody.querySelectorAll('[data-qty-inp]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const pid = Number(inp.dataset.qtyInp);
      const raw = enDigits(inp.value).replace(/\D/g, '');
      setOrderQty(pid, raw === '' ? 0 : Number(raw), false);
    });
  });
}

function setOrderQty(productId, value, isDelta) {
  const product = CATALOG.find((p) => p.id === productId);
  if (!product) return;
  const info = getActivePricing(product);
  const maxAllowed = Math.min(50, Math.max(0, info.stock));
  const current = ORDER_QTYS.get(info.key) || 0;
  let next = isDelta ? current + value : value;
  next = Math.max(0, Math.min(maxAllowed, Math.round(next)));
  if (next === 0) ORDER_QTYS.delete(info.key);
  else ORDER_QTYS.set(info.key, next);
  renderCatalog();
  updateStickyBar();
}

function getSelectedOrderLines() {
  const lines = [];
  for (const [key, qty] of ORDER_QTYS.entries()) {
    if (qty <= 0) continue;
    const [pid, vid] = key.split(':').map(Number);
    const product = CATALOG.find((p) => p.id === pid);
    if (!product) continue;
    const variant = vid ? (product.variants || []).find((v) => v.id === vid) : null;
    const delta = variant ? Number(variant.price_delta || 0) : 0;
    const retail = Math.max(0, Number(product.retail_price || 0) + delta);
    const partner = Math.max(0, Number(product.partner_price || 0) + delta);
    lines.push({
      key,
      productId: pid,
      variantId: vid || null,
      name: product.name,
      variantLabel: variant ? variant.label : '',
      qty,
      unitPrice: partner,
      retailUnit: retail,
      lineTotal: partner * qty,
      lineSavings: Math.max(0, retail - partner) * qty
    });
  }
  return lines;
}

function updateStickyBar() {
  const lines = getSelectedOrderLines();
  const bar = document.getElementById('stickyOrderBar');
  if (!bar) return;
  if (!lines.length) {
    bar.classList.remove('open');
    return;
  }
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const totalAmt = lines.reduce((s, l) => s + l.lineTotal, 0);
  const totalSavings = lines.reduce((s, l) => s + l.lineSavings, 0);
  document.getElementById('barItemCount').innerText = `${fa(lines.length)} مدل (${fa(totalQty)} عدد)`;
  document.getElementById('barSavings').innerText = `${fa(totalSavings)} تومان`;
  document.getElementById('barTotal').innerText = `${fa(totalAmt)} تومان`;
  bar.classList.add('open');
}

function clearOrderSelection() {
  ORDER_QTYS.clear();
  renderCatalog();
  updateStickyBar();
}

// ---------- دانلود CSV احراز هویت‌شده ----------
async function downloadPartnerCsv() {
  if (!PARTNER_TOKEN) return;
  const params = new URLSearchParams();
  const q = (document.getElementById('catSearch')?.value || '').trim();
  const cat = document.getElementById('catCategory')?.value || '';
  const brand = document.getElementById('catBrand')?.value || '';
  const inStock = Boolean(document.getElementById('catInStock')?.checked);
  if (q) params.set('search', q);
  if (cat && cat !== 'all') params.set('category', cat);
  if (brand && brand !== 'all') params.set('brand', brand);
  if (inStock) params.set('inStock', '1');
  const qs = params.toString();
  const btn = document.getElementById('downloadCsvBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(API + '/catalog/csv' + (qs ? `?${qs}` : ''), {
      headers: { Authorization: 'Bearer ' + PARTNER_TOKEN }
    });
    if (res.status === 401) {
      partnerLogout('نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.');
      return;
    }
    if (!res.ok) throw new Error('دانلود فایل لیست قیمت ناموفق بود.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'partner-price-list.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('فایل CSV لیست قیمت دانلود شد');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- ثبت سفارش ----------
function openCheckoutModal() {
  const lines = getSelectedOrderLines();
  if (!lines.length) return;
  setMsg('coMsg', '', '');
  const box = document.getElementById('checkoutLines');
  box.innerHTML = lines.map((l) => `
    <div class="order-line">
      <div>
        <strong>${esc(l.name)}</strong>
        <small>${l.variantLabel ? `${esc(l.variantLabel)} · ` : ''}${fa(l.qty)} عدد × ${fa(l.unitPrice)} تومان</small>
      </div>
      <b>${fa(l.lineTotal)} تومان</b>
    </div>`).join('');
  const totalAmt = lines.reduce((s, l) => s + l.lineTotal, 0);
  document.getElementById('coTotalTxt').innerText = `${fa(totalAmt)} تومان`;
  document.getElementById('checkoutModal').classList.add('open');
}

function closeCheckoutModal() {
  document.getElementById('checkoutModal')?.classList.remove('open');
}
document.getElementById('checkoutModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeCheckoutModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('checkoutModal')?.classList.contains('open')) {
    closeCheckoutModal();
  }
});

document.getElementById('checkoutForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  setMsg('coMsg', '', '');
  const lines = getSelectedOrderLines();
  if (!lines.length) {
    closeCheckoutModal();
    return;
  }
  const btn = document.getElementById('coSubmitBtn');
  btn.disabled = true;
  try {
    const payload = {
      items: lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.qty })),
      address: document.getElementById('coAddress').value.trim(),
      postalCode: enDigits(document.getElementById('coPostal').value).replace(/\D/g, ''),
      note: document.getElementById('coNote').value.trim()
    };
    const order = await api('/orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    ORDER_QTYS.clear();
    document.getElementById('coNote').value = '';
    document.getElementById('coPostal').value = '';
    closeCheckoutModal();
    updateStickyBar();
    showToast(`سفارش ${order.order_number} با موفقیت ثبت شد`);
    await Promise.all([loadCatalog(), loadOrders()]);
    switchPortalTab('orders');
  } catch (err) {
    setMsg('coMsg', err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

// ---------- سفارش‌های همکار ----------
function orderStatusClass(s) {
  if (s === 'تحویل شده') return 'ok';
  if (s === 'لغو شده') return 'err';
  if (s === 'پرداخت شده' || s === 'در حال ارسال') return 'info';
  return 'warn';
}

async function loadOrders() {
  const tbody = document.getElementById('partnerOrdersBody');
  if (!tbody) return;
  try {
    const list = await api('/orders');
    ORDERS = Array.isArray(list) ? list : [];
    if (!ORDERS.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">هنوز سفارشی ثبت نکرده‌اید.</td></tr>';
      return;
    }
    tbody.innerHTML = ORDERS.map((o) => `
      <tr>
        <td><b>${esc(o.order_number)}</b></td>
        <td style="min-width:240px">${(o.items || []).map((it) => `${esc(it.product_name)}${it.variant_label ? ` <small style="color:var(--muted)">(${esc(it.variant_label)})</small>` : ''} ×${fa(it.quantity)}`).join('، ') || '—'}</td>
        <td><span class="tier-badge" style="padding:3px 9px;font-size:11.5px">${esc(o.partner_tier_name || CURRENT_PARTNER?.tier_name || '')}</span></td>
        <td class="price-num"><b>${fa(o.total_amount)}</b> تومان</td>
        <td style="white-space:nowrap">${fmtDate(o.created_at)}<br><small style="color:var(--muted)">${fmtTime(o.created_at)}</small></td>
        <td><span class="status-pill ${orderStatusClass(o.status)}">${esc(o.status)}</span></td>
      </tr>`).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">${esc(err.message)}</td></tr>`;
  }
}
