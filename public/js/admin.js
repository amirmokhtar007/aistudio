// public/js/admin.js
// پنل مدیریت. همه‌ی داده‌ها (محصولات، سفارش‌ها، مشتریان، تنظیمات، آمار) از API
// سرور خوانده و نوشته می‌شوند؛ هیچ داده‌ای دیگر در localStorage ساختگی نیست،
// فقط توکن ورود و تم پنل آنجا نگه‌داری می‌شود.

const API = '/api';
let TOKEN = null;
let products = [];
let customersList = [];
let toastTimer, chartsBuilt = false;
let salesChart, catChart;
let ordersRequestSeq = 0;

const fa = (n) => Number(n || 0).toLocaleString('fa-IR');
const catNames = { gaming: 'گیمینگ', work: 'اداری و حرفه‌ای', engineering: 'مهندسی', ultrabook: 'اولترابوک', student: 'دانشجویی' };
const catColors = {
  gaming: 'linear-gradient(135deg,#7f1d1d,#dc2626)',
  work: 'linear-gradient(135deg,#0f172a,#2563eb)',
  ultrabook: 'linear-gradient(135deg,#7c3aed,#ec4899)',
  student: 'linear-gradient(135deg,#0369a1,#38bdf8)',
  engineering: 'linear-gradient(135deg,#064e3b,#0891b2)'
};
// هر متنی که از کاربر یا دیتابیس می‌آید پیش از قرار گرفتن در HTML پاک‌سازی می‌شود
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// تبدیل ارقام فارسی/عربی به لاتین (برای جستجوی شماره تلفن)
const enDigits = (s) => String(s ?? '')
  .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

// تاریخ‌های دیتابیس به وقت UTC و بدون منطقه‌ی زمانی ذخیره می‌شوند ("YYYY-MM-DD HH:MM:SS").
// اگر مستقیم به new Date داده شوند، مرورگر آن‌ها را وقت محلی فرض می‌کند و چند ساعت جابه‌جا می‌شوند.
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
// برچسب کوتاه روز برای نمودار (مثلاً «۹ دی»)
function fmtDay(day) {
  const d = new Date(day + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString('fa-IR', { month: 'numeric', day: 'numeric' });
}

let productImage = '';
function setImage(v) {
  productImage = v || '';
  document.getElementById('imageBox').style.display = productImage ? '' : 'none';
  if (productImage) document.getElementById('imagePreview').src = productImage;
}
// عکس قبل از ارسال در مرورگر کوچک می‌شود (حداکثر ۸۰۰ پیکسل)
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

async function api(path, options = {}) {
  const { skipAuthHandling, ...fetchOptions } = options;
  const headers = { 'Content-Type': 'application/json', ...(fetchOptions.headers || {}) };
  if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;
  const res = await fetch(API + path, { ...fetchOptions, headers });
  // فقط درخواست‌های بعد از ورود، ۴۰۱ را «انقضای نشست» حساب می‌کنند؛
  // خطای ورود اشتباه باید پیام واقعی سرور را نشان دهد.
  if (res.status === 401 && !skipAuthHandling) {
    logout();
    throw new Error('نشست شما منقضی شده، دوباره وارد شوید.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطای ارتباط با سرور');
  return data;
}

function svgIcon(name, cls = 'ui-ic ui-ic-sm') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
}

function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  const use = t.querySelector('use');
  const span = t.querySelector('span');
  if (use) use.setAttribute('href', isError ? '#ic-alert' : '#ic-check');
  if (span) span.innerText = msg;
  else t.innerText = msg;
  t.classList.toggle('error', isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

// ---------- ورود / خروج ----------
function applyAdminInfo(admin) {
  if (!admin) return;
  const name = admin.full_name || admin.username || 'مدیر فروشگاه';
  document.getElementById('adminName').innerText = name;
  document.getElementById('adminUsername').innerText = admin.username || '';
  document.getElementById('adminAvatar').innerText = name[0] || 'م';
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPass').value;
  const errBox = document.getElementById('loginError');
  errBox.style.display = 'none';
  try {
    const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }), skipAuthHandling: true });
    TOKEN = data.token;
    try { localStorage.setItem('lk_admin_token', TOKEN); } catch (err) {}
    applyAdminInfo(data.admin);
    document.getElementById('loginPass').value = '';
    enterPanel();
  } catch (err) {
    errBox.innerText = err.message;
    errBox.style.display = 'block';
    document.getElementById('loginPass').value = '';
  }
});

function logout() {
  TOKEN = null;
  try { localStorage.removeItem('lk_admin_token'); } catch (e) {}
  closeModal();
  document.getElementById('adminApp').style.display = 'none';
  document.getElementById('loginPage').style.display = 'flex';
  const errBox = document.getElementById('loginError');
  errBox.style.display = 'none';
  errBox.innerText = '';
}

async function enterPanel() {
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('adminApp').style.display = 'block';
  document.getElementById('todayDate').innerText = new Date().toLocaleDateString('fa-IR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  await Promise.all([
    refreshProducts(),
    renderOrders(),
    refreshReviews(),
    renderCustomers(),
    loadStats(),
    loadCustomizationToForm(),
    loadSeoToForm(),
    loadStoreSettingsToForm(),
    loadAccountForm()
  ]);
}

// تلاش برای ورود خودکار اگر توکن معتبری در localStorage باشد
(async function tryAutoLogin() {
  let saved = null;
  try { saved = localStorage.getItem('lk_admin_token'); } catch (e) {}
  if (!saved) return;
  TOKEN = saved;
  try {
    const data = await api('/auth/me', { skipAuthHandling: true });
    applyAdminInfo(data.admin);
    enterPanel();
  } catch (err) {
    TOKEN = null;
    try { localStorage.removeItem('lk_admin_token'); } catch (e) {}
  }
})();

// ---------- تم پنل ----------
function syncThemeIcon() {
  const btn = document.getElementById('adminThemeBtn');
  if (!btn) return;
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const use = btn.querySelector('use');
  if (use) use.setAttribute('href', isLight ? '#ic-moon' : '#ic-sun');
}
function toggleTheme() {
  const h = document.documentElement;
  const c = h.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  h.setAttribute('data-theme', c);
  try { localStorage.setItem('lk_admin_theme', c); } catch (e) {}
  syncThemeIcon();
  if (chartsBuilt && typeof Chart !== 'undefined' && window.__lastStats) {
    try { salesChart.destroy(); catChart.destroy(); } catch (e) {}
    buildCharts(window.__lastStats);
  }
}
(function () {
  try { const t = localStorage.getItem('lk_admin_theme'); if (t) document.documentElement.setAttribute('data-theme', t); } catch (e) {}
  syncThemeIcon();
})();

// ---------- ناوبری بین صفحات ----------
const titles = { dashboard: 'داشبورد', productsPage: 'مدیریت محصولات', ordersPage: 'مدیریت سفارش‌ها', reviewsPage: 'مدیریت نظرات', customersPage: 'مشتریان', customizePage: 'ظاهر و متن سایت', seoPage: 'تنظیمات سئو', settingsPage: 'تنظیمات فروشگاه' };
function goPage(id, btn) {
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
  const page = document.getElementById(id);
  if (!page) return;
  page.classList.add('active');
  if (btn) btn.classList.add('active');
  document.getElementById('pageTitle').innerText = titles[id] || 'داشبورد';
  // با هر بار ورود به هر بخش، داده‌های تازه از سرور گرفته می‌شود
  if (id === 'dashboard') loadStats();
  if (id === 'productsPage') refreshProducts();
  if (id === 'ordersPage') renderOrders();
  if (id === 'reviewsPage') refreshReviews();
  if (id === 'customersPage') renderCustomers();
  if (id === 'customizePage') { loadCustomizationToForm(); updatePreview(); }
  if (id === 'seoPage') { loadSeoToForm(); updateSeoPreview(); }
  if (id === 'settingsPage') { loadStoreSettingsToForm(); loadAccountForm(); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function globalSearchFn(q) {
  q = q.trim();
  if (!q) return;
  goPage('productsPage', document.querySelector('[data-page=productsPage]'));
  document.getElementById('prodSearch').value = q;
  renderProducts();
}

// ---------- داشبورد ----------
const chartsReady = () => typeof Chart !== 'undefined' && salesChart && catChart;

async function loadStats() {
  try {
    const s = await api('/stats');
    window.__lastStats = s;
    document.getElementById('statSales').innerText = fa(s.todaySales) + ' تومان';
    document.getElementById('statOrders').innerText = fa(s.todayOrders);
    document.getElementById('statProducts').innerText = fa(s.activeProducts);
    document.getElementById('statCustomers').innerText = fa(s.newCustomersThisWeek);
    document.getElementById('recentOrders').innerHTML = s.recentOrders.length
      ? s.recentOrders.map((o) => `<tr><td><b>${esc(o.order_number)}</b></td><td>${esc(o.customer_name)}</td><td>${esc(o.first_product || '-')}</td><td><b>${fa(o.total_amount)}</b> تومان</td><td><span class="pill ${orderPill(o.status)}">${esc(o.status)}</span></td></tr>`).join('')
      : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px">هنوز سفارشی ثبت نشده.</td></tr>`;
    if (typeof Chart === 'undefined') {
      // اگر CDN نمودار در دسترس نبود، بقیه‌ی داشبورد کار کند و پیام جایگزین نشان داده شود
      document.getElementById('chartsGrid').style.display = 'none';
      document.getElementById('chartFallback').hidden = false;
      return;
    }
    if (document.getElementById('chartFallback').hidden === false) {
      document.getElementById('chartFallback').hidden = true;
      document.getElementById('chartsGrid').style.display = '';
    }
    if (!chartsBuilt) {
      buildCharts(s);
      chartsBuilt = true;
    } else if (chartsReady()) {
      updateCharts(s);
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function buildCharts(s) {
  const styles = getComputedStyle(document.documentElement);
  const textColor = styles.getPropertyValue('--text').trim() || '#0f172a';
  const gridColor = styles.getPropertyValue('--border').trim() || 'rgba(15,23,42,.12)';

  const days = (s.last7DaysSales || []).map((d) => fmtDay(d.day));
  const totals = (s.last7DaysSales || []).map((d) => d.total);
  salesChart = new Chart(document.getElementById('salesChart'), {
    type: 'line',
    data: { labels: days, datasets: [{ label: 'فروش', data: totals, borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,.15)', fill: true, tension: 0.35 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: textColor }, grid: { color: gridColor } }, y: { ticks: { color: textColor }, grid: { color: gridColor } } } }
  });

  const catLabels = (s.salesByCategory || []).map((c) => catNames[c.category] || c.category);
  const catTotals = (s.salesByCategory || []).map((c) => c.total);
  catChart = new Chart(document.getElementById('catChart'), {
    type: 'doughnut',
    data: { labels: catLabels.length ? catLabels : ['بدون فروش'], datasets: [{ data: catTotals.length ? catTotals : [1], backgroundColor: ['#38bdf8', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b'] }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: textColor } } } }
  });
}
function updateCharts(s) {
  if (!chartsReady()) return;
  salesChart.data.labels = (s.last7DaysSales || []).map((d) => fmtDay(d.day));
  salesChart.data.datasets[0].data = (s.last7DaysSales || []).map((d) => d.total);
  salesChart.update();
  const cats = s.salesByCategory || [];
  catChart.data.labels = cats.length ? cats.map((c) => catNames[c.category] || c.category) : ['بدون فروش'];
  catChart.data.datasets[0].data = cats.length ? cats.map((c) => c.total) : [1];
  if (catChart.data.datasets[0].backgroundColor.length < catChart.data.datasets[0].data.length) {
    catChart.data.datasets[0].backgroundColor = ['#38bdf8', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b'];
  }
  catChart.update();
}

// ---------- محصولات ----------
async function refreshProducts() {
  try {
    products = await api('/products');
    document.getElementById('sideProdCount').innerText = fa(products.length);
    renderProducts();
  } catch (err) {
    showToast(err.message, true);
  }
}
function formatAdminStorage(gb) {
  const n = Number(gb || 0);
  if (!n) return '';
  return n >= 1024 && n % 1024 === 0 ? `${fa(n / 1024)} ترابایت` : `${fa(n)} گیگ`;
}
function adminSpecSummary(p) {
  const parts = [];
  if (p.cpu) parts.push(p.cpu);
  if (p.gpu) parts.push(p.gpu);
  if (Number(p.ram_gb) > 0) parts.push(`رم ${fa(p.ram_gb)} گیگ`);
  if (Number(p.storage_gb) > 0) parts.push(`${formatAdminStorage(p.storage_gb)} SSD`);
  if (p.display) parts.push(p.display);
  if (Number(p.weight_kg) > 0) parts.push(`${fa(p.weight_kg)} کیلو`);
  return parts.length ? parts.join(' | ') : (p.specs || '');
}
function renderProducts() {
  const q = (document.getElementById('prodSearch').value || '').trim().toLowerCase();
  const cat = document.getElementById('prodCatFilter').value;
  const list = products.filter((p) => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (!q) return true;
    const hay = `${p.name || ''} ${p.brand || ''} ${p.specs || ''} ${p.cpu || ''} ${p.gpu || ''} ${p.display || ''}`.toLowerCase();
    return hay.includes(q);
  });
  document.getElementById('prodCountTxt').innerText = fa(list.length) + ' محصول';
  document.getElementById('productsTable').innerHTML = list.length
    ? list.map((p) => {
        const thumb = p.image
          ? `<span class="prod-emoji"><img src="${esc(p.image)}" alt=""></span>`
          : `<span class="prod-emoji" style="background:${catColors[p.category] || catColors.work}">${svgIcon('laptop', 'ui-ic')}</span>`;
        return `<tr>
        <td><div class="prod-cell">${thumb}<div><b>${esc(p.name)}</b><br><small style="color:var(--muted)">${esc(p.brand)} | ${esc(adminSpecSummary(p))}</small></div></div></td>
        <td><span class="pill cat">${esc(catNames[p.category] || p.category || '')}</span></td>
        <td><b>${fa(p.price)}</b> تومان${p.old_price && p.old_price > p.price ? `<br><small style="color:var(--muted);text-decoration:line-through">${fa(p.old_price)}</small>` : ''}</td>
        <td>${p.stock <= 3 ? `<span class="pill off">${fa(p.stock)} عدد (کم)</span>` : fa(p.stock) + ' عدد'}</td>
        <td><span class="pill ${p.status === 'on' ? 'on' : 'off'}">${p.status === 'on' ? 'فعال' : 'غیرفعال'}</span></td>
        <td style="white-space:nowrap"><button type="button" class="act-btn" onclick="openProductModal(${p.id})">${svgIcon('edit', 'ui-ic ui-ic-xs')}<span>ویرایش</span></button> <button type="button" class="act-btn danger" onclick="deleteProduct(${p.id})">${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button></td>
      </tr>`;
      }).join('')
    : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:28px">محصولی پیدا نشد.</td></tr>`;
}
function openProductModal(id) {
  const set = (k, v) => (document.getElementById(k).value = v);
  if (id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    document.getElementById('modalTitle').innerText = 'ویرایش محصول';
    set('fId', p.id); set('fName', p.name); set('fBrand', p.brand); set('fCat', p.category);
    set('fEmoji', p.emoji || ''); set('fPrice', p.price); set('fOld', p.old_price || '');
    set('fStock', p.stock); set('fStatus', p.status);
    set('fCpu', p.cpu || ''); set('fGpu', p.gpu || '');
    set('fDedicatedGpu', p.dedicated_gpu ? '1' : '0');
    set('fRam', p.ram_gb || ''); set('fStorage', p.storage_gb || '');
    set('fWeight', p.weight_kg || ''); set('fDisplay', p.display || '');
    set('fSpecs', p.specs || ''); set('fDesc', p.description || '');
    setImage(p.image);
  } else {
    document.getElementById('modalTitle').innerText = 'افزودن محصول جدید';
    set('fId', ''); set('fName', ''); set('fBrand', ''); set('fEmoji', '💻'); set('fPrice', '');
    set('fOld', ''); set('fStock', 10); set('fStatus', 'on');
    set('fCpu', ''); set('fGpu', ''); set('fDedicatedGpu', 'auto');
    set('fRam', ''); set('fStorage', ''); set('fWeight', ''); set('fDisplay', '');
    set('fSpecs', ''); set('fDesc', '');
    setImage('');
  }
  document.getElementById('fImage').value = '';
  document.getElementById('productModal').classList.add('open');
}
function closeModal() { document.getElementById('productModal').classList.remove('open'); }
document.getElementById('productModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('productModal').classList.contains('open')) closeModal();
});

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('fId').value;
  const dedVal = document.getElementById('fDedicatedGpu').value;
  const rawRam = document.getElementById('fRam').value.trim();
  const rawStorage = document.getElementById('fStorage').value.trim();
  const rawWeight = document.getElementById('fWeight').value.trim();
  const data = {
    name: document.getElementById('fName').value.trim(),
    brand: document.getElementById('fBrand').value.trim(),
    category: document.getElementById('fCat').value,
    emoji: document.getElementById('fEmoji').value.trim() || '💻',
    price: +document.getElementById('fPrice').value || 0,
    old_price: +document.getElementById('fOld').value || 0,
    stock: +document.getElementById('fStock').value || 0,
    status: document.getElementById('fStatus').value,
    cpu: document.getElementById('fCpu').value.trim(),
    gpu: document.getElementById('fGpu').value.trim(),
    ram_gb: rawRam === '' ? 0 : +rawRam,
    storage_gb: rawStorage === '' ? 0 : +rawStorage,
    weight_kg: rawWeight === '' ? 0 : +rawWeight,
    display: document.getElementById('fDisplay').value.trim(),
    specs: document.getElementById('fSpecs').value.trim(),
    description: document.getElementById('fDesc').value.trim(),
    image: productImage
  };
  if (dedVal === '1' || dedVal === '0') data.dedicated_gpu = Number(dedVal);
  try {
    if (id) {
      await api(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
      showToast('محصول با موفقیت ویرایش شد');
    } else {
      await api('/products', { method: 'POST', body: JSON.stringify(data) });
      showToast('محصول جدید اضافه شد');
    }
    closeModal();
    await refreshProducts();
    loadStats();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('fImage').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try { setImage(await shrinkImage(file)); }
  catch (err) { showToast('این فایل عکس قابل خواندن نیست', true); e.target.value = ''; }
});
document.getElementById('imageRemove').addEventListener('click', () => { setImage(''); document.getElementById('fImage').value = ''; });

async function deleteProduct(id) {
  const p = products.find((x) => x.id === id);
  if (!p || !confirm('حذف «' + p.name + '» قطعی است؟')) return;
  try {
    const result = await api(`/products/${id}`, { method: 'DELETE' });
    if (result.deactivatedInstead) {
      showToast('این محصول در سفارش‌های قبلی استفاده شده، برای حفظ تاریخچه به‌جای حذف، غیرفعال شد');
    } else {
      showToast('محصول حذف شد');
    }
    await refreshProducts();
    loadStats();
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- سفارش‌ها ----------
function orderPill(s) { if (s === 'تحویل شده') return 'on'; if (s === 'لغو شده') return 'off'; return 'cat'; }
const orderStatuses = ['در حال بررسی', 'پرداخت شده', 'در حال ارسال', 'تحویل شده', 'لغو شده'];

async function renderOrders() {
  const seq = ++ordersRequestSeq;
  const q = (document.getElementById('orderSearch').value || '').trim();
  let list;
  try {
    list = await api('/orders' + (q ? `?search=${encodeURIComponent(q)}` : ''));
  } catch (err) {
    if (seq === ordersRequestSeq) showToast(err.message, true);
    return;
  }
  // اگر جستجوی جدیدتری در جریان است، پاسخ قدیمی را دور بریز
  if (seq !== ordersRequestSeq) return;
  document.getElementById('ordersTable').innerHTML = list.length
    ? list.map((o) => `<tr>
        <td><b>${esc(o.order_number)}</b></td>
        <td style="max-width:260px">
          <b>${esc(o.customer_name)}</b><br>
          <small style="color:var(--muted);direction:ltr;display:inline-block">${esc(o.customer_phone)}</small>
          ${o.address ? `<br><small style="color:var(--muted)">آدرس: ${esc(o.address)}</small>` : ''}
          ${o.postal_code ? `<br><small style="color:var(--muted)">کد پستی: ${esc(o.postal_code)}</small>` : ''}
          ${o.note ? `<br><small style="color:var(--muted)">یادداشت: ${esc(o.note)}</small>` : ''}
        </td>
        <td>${(o.items || []).map((it) => `${esc(it.product_name)} ×${fa(it.quantity)}`).join('، ') || '-'}</td>
        <td><b>${fa(o.total_amount)}</b> تومان</td>
        <td>${fmtDate(o.created_at)}<br><small style="color:var(--muted)">${fmtTime(o.created_at)}</small></td>
        <td><select class="status" onchange="changeStatus(${o.id}, this.value)">${orderStatuses.map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      </tr>`).join('')
    : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:28px">سفارشی پیدا نشد.</td></tr>`;
}
function csvCell(v) {
  let s = String(v ?? '');
  // جلوگیری از تفسیر سلول‌های شروع‌شده با = + - @ به‌عنوان فرمول در اکسل
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
async function exportOrdersCsv() {
  const q = (document.getElementById('orderSearch').value || '').trim();
  try {
    const list = await api('/orders' + (q ? `?search=${encodeURIComponent(q)}` : ''));
    if (!list.length) { showToast('سفارشی برای خروجی وجود ندارد', true); return; }
    const rows = [['شماره سفارش', 'مشتری', 'شماره تماس', 'آدرس', 'کد پستی', 'یادداشت', 'محصولات', 'مبلغ (تومان)', 'وضعیت', 'تاریخ', 'ساعت']];
    for (const o of list) {
      rows.push([
        o.order_number,
        o.customer_name,
        o.customer_phone,
        o.address || '',
        o.postal_code || '',
        o.note || '',
        (o.items || []).map((it) => `${it.product_name} ×${it.quantity}`).join('، '),
        o.total_amount,
        o.status,
        fmtDate(o.created_at),
        fmtTime(o.created_at)
      ]);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    a.href = url;
    a.download = `orders-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(fa(list.length) + ' سفارش در فایل CSV ذخیره شد');
  } catch (err) {
    showToast(err.message, true);
  }
}
async function changeStatus(orderId, status) {
  try {
    await api(`/orders/${orderId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast('وضعیت سفارش به‌روزرسانی شد');
    // تغییر وضعیت روی موجودی انبار و آمار و خرید مشتری اثر دارد
    await Promise.all([loadStats(), renderCustomers(), refreshProducts()]);
  } catch (err) {
    showToast(err.message, true);
    renderOrders();
  }
}

// ---------- نظرات کاربران ----------
function reviewPill(s) { if (s === 'approved') return 'on'; if (s === 'rejected') return 'off'; return 'cat'; }
function reviewLabel(s) { if (s === 'approved') return 'تایید شده'; if (s === 'rejected') return 'رد شده'; return 'در انتظار تایید'; }
async function refreshReviews() {
  const status = document.getElementById('reviewStatusFilter')?.value || 'all';
  try {
    const data = await api('/reviews/admin' + (status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''));
    const list = Array.isArray(data.items) ? data.items : [];
    const pending = Number(data.pendingCount || 0);
    const badge = document.getElementById('sideReviewBadge');
    if (badge) {
      badge.innerText = fa(pending);
      badge.style.display = pending > 0 ? '' : 'none';
    }
    const cnt = document.getElementById('reviewCountTxt');
    if (cnt) cnt.innerText = fa(list.length) + ' نظر';
    const tbody = document.getElementById('reviewsTable');
    if (!tbody) return;
    tbody.innerHTML = list.length
      ? list.map((r) => `<tr>
          <td><b>${esc(r.product_name || '#' + r.product_id)}</b></td>
          <td>${esc(r.author_name)}</td>
          <td style="white-space:nowrap;color:#f59e0b">${'★'.repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}</td>
          <td style="max-width:300px;white-space:normal;line-height:1.6">${esc(r.comment)}</td>
          <td>${fmtDate(r.created_at)}<br><small style="color:var(--muted)">${fmtTime(r.created_at)}</small></td>
          <td><span class="pill ${reviewPill(r.status)}">${reviewLabel(r.status)}</span></td>
          <td style="white-space:nowrap">
            ${r.status !== 'approved' ? `<button type="button" class="act-btn" onclick="setReviewStatus(${r.id}, 'approved')">${svgIcon('check', 'ui-ic ui-ic-xs')}<span>تایید</span></button> ` : ''}
            ${r.status !== 'rejected' ? `<button type="button" class="act-btn" onclick="setReviewStatus(${r.id}, 'rejected')"><span>رد</span></button> ` : ''}
            <button type="button" class="act-btn danger" onclick="deleteReview(${r.id})">${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button>
          </td>
        </tr>`).join('')
      : `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:28px">نظری با این فیلتر پیدا نشد.</td></tr>`;
  } catch (err) {
    showToast(err.message, true);
  }
}
async function setReviewStatus(id, status) {
  try {
    await api(`/reviews/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast(status === 'approved' ? 'نظر تایید و روی سایت منتشر شد' : 'وضعیت نظر به‌روزرسانی شد');
    await Promise.all([refreshReviews(), refreshProducts()]);
  } catch (err) {
    showToast(err.message, true);
  }
}
async function deleteReview(id) {
  if (!confirm('حذف این نظر قطعی است؟')) return;
  try {
    await api(`/reviews/${id}`, { method: 'DELETE' });
    showToast('نظر حذف شد');
    await Promise.all([refreshReviews(), refreshProducts()]);
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- مشتریان ----------
async function renderCustomers() {
  try {
    customersList = await api('/customers');
    filterCustomers();
  } catch (err) {
    showToast(err.message, true);
  }
}
function filterCustomers() {
  const q = (document.getElementById('customerSearch').value || '').trim().toLowerCase();
  const qDigits = enDigits(q).replace(/\D/g, '');
  const list = customersList.filter((c) => {
    if (!q) return true;
    const phone = String(c.phone || '');
    return String(c.name || '').toLowerCase().includes(q)
      || String(c.email || '').toLowerCase().includes(q)
      || phone.includes(q)
      || (qDigits.length >= 3 && phone.replace(/\D/g, '').includes(qDigits));
  });
  document.getElementById('customerCountTxt').innerText = fa(list.length) + ' مشتری';
  document.getElementById('customersTable').innerHTML = list.length
    ? list.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.phone)}</td><td>${esc(c.email || '-')}</td><td>${fa(c.buys)}</td><td><b>${fa(c.total)}</b> تومان</td></tr>`).join('')
    : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:28px">${customersList.length ? 'مشتری‌ای با این جستجو پیدا نشد.' : 'هنوز مشتری‌ای ثبت نشده.'}</td></tr>`;
}

// ---------- ظاهر و متن سایت ----------
const colorPresets = ['#12b76a', '#2563eb', '#7c3aed', '#ec4899', '#f59e0b', '#ef4444'];
function buildPresetRow(elId, inputId) {
  document.getElementById(elId).innerHTML = colorPresets
    .map((c) => `<span class="preset" data-color="${c}" title="${c}" style="background:${c}" onclick="document.getElementById('${inputId}').value='${c}';document.getElementById('${inputId}').dispatchEvent(new Event('input'))"></span>`)
    .join('');
}
buildPresetRow('primaryPresets', 'cust_primaryColor');
buildPresetRow('accentPresets', 'cust_accentColor');

let currentSettings = null;

async function loadCustomizationToForm() {
  try {
    currentSettings = await api('/settings');
  } catch (err) {
    showToast(err.message, true);
    return;
  }
  const s = currentSettings;
  document.getElementById('cust_siteName').value = s.siteName;
  document.getElementById('cust_heroBadge').value = s.heroBadge;
  document.getElementById('cust_heroTitleA').value = s.heroTitleA;
  document.getElementById('cust_heroTitleB').value = s.heroTitleB;
  document.getElementById('cust_heroTitleC').value = s.heroTitleC;
  document.getElementById('cust_heroBtn1').value = s.heroBtn1;
  document.getElementById('cust_heroBtn2').value = s.heroBtn2;
  document.getElementById('cust_heroText').value = s.heroText;
  document.getElementById('cust_primaryColor').value = s.primaryColor;
  document.getElementById('cust_accentColor').value = s.accentColor;
  document.getElementById('cust_headerBg').value = s.headerBg;
  document.getElementById('cust_defaultTheme').value = s.defaultTheme;
  document.getElementById('cust_cardRadius').value = s.cardRadius;
  document.getElementById('cust_cardRadiusVal').innerText = fa(s.cardRadius);
  document.getElementById('cust_showBrands').checked = s.showBrands;
  document.getElementById('cust_showHeroBtn1').checked = s.showHeroBtn1 !== false;
  document.getElementById('cust_showStats').checked = s.showStats;
  document.getElementById('cust_showSellButton').checked = s.showSellButton;
  document.getElementById('cust_showFeatures').checked = s.showFeatures;
  document.getElementById('cust_showInStockFilter').checked = !!s.showInStockFilter;
  updatePreview();
}

// روشنایی رنگ پس‌زمینه برای انتخاب رنگ متن خوانا در پیش‌نمایش هدر
function readableTextColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '#101828';
  const num = parseInt(m[1], 16);
  const lum = 0.299 * ((num >> 16) & 255) + 0.587 * ((num >> 8) & 255) + 0.114 * (num & 255);
  return lum > 150 ? '#101828' : '#f8fafc';
}

function updatePreview() {
  const get = (id) => document.getElementById(id).value;
  const checked = (id) => document.getElementById(id).checked;
  const primary = get('cust_primaryColor');
  const accent = get('cust_accentColor');
  const radius = Math.min(40, Math.max(0, +get('cust_cardRadius') || 0));
  const headerBg = get('cust_headerBg');
  const frame = document.getElementById('previewFrame');
  frame.style.setProperty('--pv-primary', primary);
  frame.style.setProperty('--pv-accent', accent);
  frame.style.setProperty('--pv-radius', radius + 'px');
  document.getElementById('cust_primaryColorTxt').innerText = primary;
  document.getElementById('cust_accentColorTxt').innerText = accent;
  document.getElementById('cust_headerBgTxt').innerText = headerBg;
  const head = document.getElementById('pvHeaderBg');
  head.style.background = headerBg;
  head.style.color = readableTextColor(headerBg);
  document.getElementById('pvSiteName').innerText = get('cust_siteName');
  document.getElementById('pvBadge').innerText = get('cust_heroBadge');
  document.getElementById('pvTitleA').innerText = get('cust_heroTitleA');
  document.getElementById('pvTitleB').innerText = get('cust_heroTitleB');
  document.getElementById('pvTitleC').innerText = get('cust_heroTitleC');
  document.getElementById('pvText').innerText = get('cust_heroText');
  document.getElementById('pvBtn1').innerText = get('cust_heroBtn1');
  document.getElementById('pvBtn2').innerText = get('cust_heroBtn2');
  document.getElementById('pvBtn1').style.display = checked('cust_showHeroBtn1') && get('cust_heroBtn1') ? '' : 'none';
  document.getElementById('pvBtn2').style.display = checked('cust_showFeatures') && get('cust_heroBtn2') ? '' : 'none';
  document.getElementById('pvStats').style.display = checked('cust_showStats') ? '' : 'none';
  document.getElementById('pvSell').style.display = checked('cust_showSellButton') ? '' : 'none';
  document.getElementById('cust_cardRadiusVal').innerText = fa(radius);
  const markPreset = (rowId, color) => {
    const c = String(color || '').toLowerCase();
    document.querySelectorAll('#' + rowId + ' .preset').forEach((p) => p.classList.toggle('sel', p.dataset.color.toLowerCase() === c));
  };
  markPreset('primaryPresets', primary);
  markPreset('accentPresets', accent);
}
document.getElementById('customForm').addEventListener('input', updatePreview);

async function saveCustomization() {
  const get = (id) => document.getElementById(id).value;
  const payload = {
    siteName: get('cust_siteName'),
    heroBadge: get('cust_heroBadge'),
    heroTitleA: get('cust_heroTitleA'),
    heroTitleB: get('cust_heroTitleB'),
    heroTitleC: get('cust_heroTitleC'),
    heroText: get('cust_heroText'),
    heroBtn1: get('cust_heroBtn1'),
    heroBtn2: get('cust_heroBtn2'),
    primaryColor: get('cust_primaryColor'),
    accentColor: get('cust_accentColor'),
    headerBg: get('cust_headerBg'),
    cardRadius: +get('cust_cardRadius'),
    defaultTheme: get('cust_defaultTheme'),
    showBrands: document.getElementById('cust_showBrands').checked,
    showHeroBtn1: document.getElementById('cust_showHeroBtn1').checked,
    showStats: document.getElementById('cust_showStats').checked,
    showSellButton: document.getElementById('cust_showSellButton').checked,
    showFeatures: document.getElementById('cust_showFeatures').checked,
    showInStockFilter: document.getElementById('cust_showInStockFilter').checked
  };
  try {
    currentSettings = await api('/settings', { method: 'PUT', body: JSON.stringify(payload) });
    updatePreview();
    showToast('تغییرات ظاهری ذخیره و روی سایت اعمال شد');
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- تنظیمات سئو ----------
function updateSeoPreview() {
  const titleEl = document.getElementById('seo_title');
  const descEl = document.getElementById('seo_description');
  const urlEl = document.getElementById('seo_canonicalUrl');
  if (!titleEl || !descEl || !urlEl) return;
  const title = titleEl.value.trim() || 'لپ تاپ خانه | فروشگاه تخصصی لپ‌تاپ';
  const desc = descEl.value.trim() || 'توضیحات متا برای نمایش در نتایج موتورهای جستجو.';
  const rawUrl = urlEl.value.trim() || location.origin;
  document.getElementById('seoPreviewTitle').innerText = title;
  document.getElementById('seoPreviewDesc').innerText = desc;
  document.getElementById('seoPreviewUrl').innerText = rawUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const tc = document.getElementById('seoTitleCount');
  const dc = document.getElementById('seoDescCount');
  if (tc) {
    const len = titleEl.value.trim().length;
    tc.innerText = `${fa(len)} / ${fa(60)}`;
    tc.classList.toggle('warn', len > 65);
  }
  if (dc) {
    const len = descEl.value.trim().length;
    dc.innerText = `${fa(len)} / ${fa(160)}`;
    dc.classList.toggle('warn', len > 165);
  }
}
document.getElementById('seoForm')?.addEventListener('input', updateSeoPreview);

async function loadSeoToForm() {
  if (!document.getElementById('seo_title')) return;
  try {
    const s = await api('/settings');
    currentSettings = s;
    document.getElementById('seo_title').value = s.seoTitle || '';
    document.getElementById('seo_description').value = s.seoDescription || '';
    document.getElementById('seo_keywords').value = s.seoKeywords || '';
    document.getElementById('seo_canonicalUrl').value = s.seoCanonicalUrl || '';
    document.getElementById('seo_ogImage').value = s.seoOgImage || '/images/day.webp';
    document.getElementById('seo_robots').value = s.seoRobots || 'index, follow';
    document.getElementById('seo_googleVerification').value = s.seoGoogleVerification || '';
    updateSeoPreview();
  } catch (err) {
    showToast(err.message, true);
  }
}
async function saveSeoSettings() {
  const payload = {
    seoTitle: document.getElementById('seo_title').value.trim(),
    seoDescription: document.getElementById('seo_description').value.trim(),
    seoKeywords: document.getElementById('seo_keywords').value.trim(),
    seoCanonicalUrl: document.getElementById('seo_canonicalUrl').value.trim(),
    seoOgImage: document.getElementById('seo_ogImage').value.trim(),
    seoRobots: document.getElementById('seo_robots').value,
    seoGoogleVerification: document.getElementById('seo_googleVerification').value.trim()
  };
  try {
    currentSettings = await api('/settings', { method: 'PUT', body: JSON.stringify(payload) });
    updateSeoPreview();
    showToast('تنظیمات سئو ذخیره و روی سایت اعمال شد');
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- تنظیمات فروشگاه (اطلاعات تماس) ----------
async function loadStoreSettingsToForm() {
  try {
    const s = await api('/settings');
    currentSettings = s;
    document.getElementById('set_siteName').value = s.siteName;
    document.getElementById('set_email').value = s.email;
    document.getElementById('set_phone').value = s.phone;
    document.getElementById('set_address').value = s.address || '';
  } catch (err) {
    showToast(err.message, true);
  }
}
async function saveStoreSettings() {
  const payload = {
    siteName: document.getElementById('set_siteName').value.trim(),
    email: document.getElementById('set_email').value.trim(),
    phone: document.getElementById('set_phone').value.trim(),
    address: document.getElementById('set_address').value.trim()
  };
  try {
    currentSettings = await api('/settings', { method: 'PUT', body: JSON.stringify(payload) });
    showToast('تنظیمات فروشگاه ذخیره شد');
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- حساب مدیر ----------
async function loadAccountForm() {
  try {
    const data = await api('/auth/me');
    applyAdminInfo(data.admin);
    document.getElementById('acc_username').value = data.admin.username || '';
    document.getElementById('acc_fullName').value = data.admin.full_name || '';
  } catch (err) {
    showToast(err.message, true);
  }
}
async function saveAccountName() {
  const fullName = document.getElementById('acc_fullName').value.trim();
  if (!fullName) { showToast('نام نمایشی را وارد کنید', true); return; }
  try {
    const data = await api('/auth/profile', { method: 'PUT', body: JSON.stringify({ full_name: fullName }) });
    applyAdminInfo(data.admin);
    showToast('نام نمایشی ذخیره شد');
  } catch (err) {
    showToast(err.message, true);
  }
}
async function changePassword() {
  const currentPassword = document.getElementById('acc_currentPass').value;
  const newPassword = document.getElementById('acc_newPass').value;
  const confirm = document.getElementById('acc_confirmPass').value;
  if (!currentPassword) { showToast('رمز عبور فعلی را وارد کنید', true); return; }
  if (newPassword.length < 8) { showToast('رمز عبور جدید باید حداقل ۸ کاراکتر باشد', true); return; }
  if (newPassword !== confirm) { showToast('رمز عبور جدید و تکرار آن یکسان نیستند', true); return; }
  try {
    await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
    document.getElementById('acc_currentPass').value = '';
    document.getElementById('acc_newPass').value = '';
    document.getElementById('acc_confirmPass').value = '';
    showToast('رمز عبور با موفقیت تغییر کرد');
  } catch (err) {
    showToast(err.message, true);
  }
}
