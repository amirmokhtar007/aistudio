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
  closeArticleModal();
  closeBulkModal();
  closePartnerPassModal();
  const rBadge = document.getElementById('sideReviewBadge');
  if (rBadge) rBadge.style.display = 'none';
  const qBadge = document.getElementById('sideQuestionBadge');
  if (qBadge) qBadge.style.display = 'none';
  const pBadge = document.getElementById('sidePartnerBadge');
  if (pBadge) pBadge.style.display = 'none';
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
    refreshQuestions(),
    refreshArticles(),
    refreshPartners(),
    renderCustomers(),
    loadStats(),
    loadCustomizationToForm(),
    loadInstallmentToForm(),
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
const titles = { dashboard: 'داشبورد', productsPage: 'مدیریت محصولات', ordersPage: 'مدیریت سفارش‌ها', reviewsPage: 'مدیریت نظرات', questionsPage: 'پرسش و پاسخ فنی', articlesPage: 'راهنمای خرید و مقالات', partnersPage: 'مدیریت همکاران و فروش عمده', customersPage: 'مشتریان', customizePage: 'ظاهر و متن سایت', installmentPage: 'مدیریت اقساط و سود', seoPage: 'تنظیمات سئو', settingsPage: 'تنظیمات فروشگاه' };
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
  if (id === 'questionsPage') refreshQuestions();
  if (id === 'articlesPage') refreshArticles();
  if (id === 'partnersPage') {
    refreshPartnerTiers();
    refreshPartners();
    if (partnerActiveTab === 'matrix') refreshPartnerMatrix();
  }
  if (id === 'customersPage') renderCustomers();
  if (id === 'customizePage') { loadCustomizationToForm(); updatePreview(); }
  if (id === 'installmentPage') { loadInstallmentToForm(); }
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
      ? s.recentOrders.map((o) => `<tr><td><b>${esc(o.order_number)}</b>${o.order_type === 'partner' ? `<span class="pill pill-partner">همکار${o.partner_tier_name ? ' · ' + esc(o.partner_tier_name) : ''}</span>` : ''}</td><td>${esc(o.customer_name)}</td><td>${esc(o.first_product || '-')}</td><td><b>${fa(o.total_amount)}</b> تومان</td><td><span class="pill ${orderPill(o.status)}">${esc(o.status)}</span></td></tr>`).join('')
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
    const hay = `${p.sku || ''} ${p.name || ''} ${p.brand || ''} ${p.specs || ''} ${p.cpu || ''} ${p.gpu || ''} ${p.display || ''}`.toLowerCase();
    return hay.includes(q);
  });
  document.getElementById('prodCountTxt').innerText = fa(list.length) + ' محصول';
  document.getElementById('productsTable').innerHTML = list.length
    ? list.map((p) => {
        const thumb = p.image
          ? `<span class="prod-emoji"><img src="${esc(p.image)}" alt=""></span>`
          : `<span class="prod-emoji" style="background:${catColors[p.category] || catColors.work}">${svgIcon('laptop', 'ui-ic')}</span>`;
        const vCount = Array.isArray(p.variants) ? p.variants.length : 0;
        const gCount = Array.isArray(p.gallery) ? p.gallery.length : 0;
        const vNote = (vCount ? ` | ${fa(vCount)} کانفیگ` : '') + (gCount ? ` | ${fa(gCount + (p.image ? 1 : 0))} تصویر` : '');
        const skuNote = p.sku ? ` · کد: ${esc(p.sku)}` : '';
        return `<tr>
        <td><div class="prod-cell">${thumb}<div><b>${esc(p.name)}</b><br><small style="color:var(--muted)">${esc(p.brand)}${skuNote} | ${esc(adminSpecSummary(p))}${vNote}</small></div></div></td>
        <td><span class="pill cat">${esc(catNames[p.category] || p.category || '')}</span></td>
        <td><b>${fa(p.price)}</b> تومان${p.old_price && p.old_price > p.price ? `<br><small style="color:var(--muted);text-decoration:line-through">${fa(p.old_price)}</small>` : ''}</td>
        <td>${p.stock <= 3 ? `<span class="pill off">${fa(p.stock)} عدد (کم)</span>` : fa(p.stock) + ' عدد'}</td>
        <td><span class="pill ${p.status === 'on' ? 'on' : 'off'}">${p.status === 'on' ? 'فعال' : 'غیرفعال'}</span></td>
        <td style="white-space:nowrap"><button type="button" class="act-btn" onclick="openProductModal(${p.id})">${svgIcon('edit', 'ui-ic ui-ic-xs')}<span>ویرایش</span></button> <button type="button" class="act-btn danger" onclick="deleteProduct(${p.id})">${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button></td>
      </tr>`;
      }).join('')
    : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:28px">محصولی پیدا نشد.</td></tr>`;
}
let editorVariants = [];
let editorGallery = [];

function renderGalleryEditor() {
  const wrap = document.getElementById('galleryList');
  if (!wrap) return;
  if (!editorGallery.length) {
    wrap.innerHTML = '<p class="variant-empty">تصویر اضافی ثبت نشده است؛ فقط تصویر اصلی نمایش داده می‌شود.</p>';
    return;
  }
  wrap.innerHTML = editorGallery.map((g, i) => `
    <div class="gallery-admin-card" data-gidx="${i}">
      <div class="gallery-admin-thumb"><img src="${esc(g.url)}" alt="${esc(g.caption || 'تصویر گالری')}"></div>
      <input type="text" maxlength="60" data-gcap="${i}" value="${esc(g.caption || '')}" placeholder="عنوان زاویه (مثلاً کیبورد، پورت‌ها…)">
      <div class="gallery-admin-acts">
        <button type="button" class="act-btn" data-gmove="-1" data-gi="${i}" ${i === 0 ? 'disabled' : ''} title="جابجایی به جلو" aria-label="جابجایی تصویر به جلو">‹</button>
        <button type="button" class="act-btn" data-gmove="1" data-gi="${i}" ${i === editorGallery.length - 1 ? 'disabled' : ''} title="جابجایی به عقب" aria-label="جابجایی تصویر به عقب">›</button>
        <button type="button" class="act-btn danger v-del" data-gdel="${i}" aria-label="حذف تصویر">${svgIcon('trash', 'ui-ic ui-ic-xs')}</button>
      </div>
    </div>`).join('');
  wrap.querySelectorAll('[data-gcap]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.gcap);
      if (editorGallery[idx]) editorGallery[idx].caption = inp.value;
    });
  });
  wrap.querySelectorAll('[data-gmove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.gi);
      const next = idx + Number(btn.dataset.gmove);
      if (next < 0 || next >= editorGallery.length) return;
      const tmp = editorGallery[idx];
      editorGallery[idx] = editorGallery[next];
      editorGallery[next] = tmp;
      renderGalleryEditor();
    });
  });
  wrap.querySelectorAll('[data-gdel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      editorGallery.splice(Number(btn.dataset.gdel), 1);
      renderGalleryEditor();
    });
  });
}

document.getElementById('fGalleryFiles')?.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  const remaining = 8 - editorGallery.length;
  if (remaining <= 0) {
    showToast('حداکثر ۸ تصویر اضافی برای گالری مجاز است', true);
    return;
  }
  const batch = files.slice(0, remaining);
  let added = 0;
  for (const file of batch) {
    try {
      const dataUrl = await shrinkImage(file);
      editorGallery.push({ url: dataUrl, caption: '' });
      added++;
    } catch {
      showToast('یکی از فایل‌های انتخاب‌شده قابل خواندن نبود', true);
    }
  }
  if (files.length > remaining) showToast(`فقط ${fa(remaining)} تصویر اول اضافه شد (سقف ۸ تصویر)`, true);
  else if (added) showToast(`${fa(added)} تصویر به گالری اضافه شد`);
  renderGalleryEditor();
});

function renderVariantRows() {
  const wrap = document.getElementById('variantRows');
  if (!wrap) return;
  if (!editorVariants.length) {
    wrap.innerHTML = '<p class="variant-empty">کانفیگی ثبت نشده است؛ از قیمت و موجودی پایه محصول استفاده می‌شود.</p>';
    return;
  }
  wrap.innerHTML = editorVariants.map((v, i) => `
    <div class="variant-row" data-idx="${i}">
      <label class="v-field"><span>رم (GB)</span><input type="number" min="0" max="512" step="1" data-k="ram_gb" value="${v.ram_gb || ''}" placeholder="16"></label>
      <label class="v-field"><span>SSD (GB)</span><input type="number" min="0" max="16384" step="1" data-k="storage_gb" value="${v.storage_gb || ''}" placeholder="512"></label>
      <label class="v-field"><span>اختلاف قیمت (تومان)</span><input type="number" step="10000" data-k="price_delta" value="${v.price_delta ?? 0}" placeholder="0"></label>
      <label class="v-field"><span>موجودی</span><input type="number" min="0" step="1" data-k="stock" value="${v.stock ?? 0}" placeholder="5"></label>
      <label class="v-field v-label"><span>برچسب دلخواه</span><input type="text" maxlength="60" data-k="label" value="${esc(v.label || '')}" placeholder="مثلاً 16GB / 512GB"></label>
      <div class="v-actions">
        <label class="v-default" title="کانفیگ پیش‌فرض"><input type="radio" name="variantDefault" ${v.is_default ? 'checked' : ''} data-k="is_default"><span>پیش‌فرض</span></label>
        <button type="button" class="act-btn danger v-del" data-del="${i}" aria-label="حذف کانفیگ">${svgIcon('trash', 'ui-ic ui-ic-xs')}</button>
      </div>
    </div>`).join('');
  wrap.querySelectorAll('.variant-row').forEach((row) => {
    const idx = Number(row.dataset.idx);
    row.querySelectorAll('input[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      if (k === 'is_default') {
        inp.addEventListener('change', () => {
          editorVariants.forEach((item, j) => { item.is_default = j === idx ? 1 : 0; });
        });
      } else if (k === 'label') {
        inp.addEventListener('input', () => { editorVariants[idx].label = inp.value; });
      } else {
        inp.addEventListener('input', () => { editorVariants[idx][k] = inp.value === '' ? 0 : Number(inp.value); });
      }
    });
    const del = row.querySelector('[data-del]');
    if (del) {
      del.addEventListener('click', () => {
        const wasDef = !!editorVariants[idx].is_default;
        editorVariants.splice(idx, 1);
        if (wasDef && editorVariants.length) editorVariants[0].is_default = 1;
        renderVariantRows();
      });
    }
  });
}
document.getElementById('addVariantBtn')?.addEventListener('click', () => {
  const baseRam = Number(document.getElementById('fRam').value) || 16;
  const baseStorage = Number(document.getElementById('fStorage').value) || 512;
  const baseStock = Number(document.getElementById('fStock').value) || 5;
  editorVariants.push({
    ram_gb: baseRam,
    storage_gb: baseStorage,
    label: '',
    price_delta: 0,
    stock: baseStock,
    is_default: editorVariants.length ? 0 : 1
  });
  renderVariantRows();
});

function openProductModal(id) {
  const set = (k, v) => (document.getElementById(k).value = v);
  if (id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    document.getElementById('modalTitle').innerText = 'ویرایش محصول';
    set('fId', p.id); set('fSku', p.sku || ''); set('fName', p.name); set('fBrand', p.brand); set('fCat', p.category);
    set('fEmoji', p.emoji || ''); set('fPrice', p.price); set('fOld', p.old_price || '');
    set('fStock', p.stock); set('fStatus', p.status);
    set('fCpu', p.cpu || ''); set('fGpu', p.gpu || '');
    set('fDedicatedGpu', p.dedicated_gpu ? '1' : '0');
    set('fRam', p.ram_gb || ''); set('fStorage', p.storage_gb || '');
    set('fWeight', p.weight_kg || ''); set('fDisplay', p.display || '');
    set('fSpecs', p.specs || ''); set('fDesc', p.description || '');
    set('fReviewSummary', p.review_summary || '');
    set('fPros', p.pros || '');
    set('fCons', p.cons || '');
    set('fVideoUrl', p.video_url || '');
    setImage(p.image);
    editorVariants = Array.isArray(p.variants)
      ? p.variants.map((v) => ({
          ram_gb: Number(v.ram_gb || 0),
          storage_gb: Number(v.storage_gb || 0),
          label: v.label || '',
          price_delta: Number(v.price_delta || 0),
          stock: Number(v.stock || 0),
          is_default: Number(v.is_default) ? 1 : 0
        }))
      : [];
    editorGallery = Array.isArray(p.gallery)
      ? p.gallery.map((g) => ({ url: g.url, caption: g.caption || '' }))
      : [];
  } else {
    document.getElementById('modalTitle').innerText = 'افزودن محصول جدید';
    set('fId', ''); set('fSku', ''); set('fName', ''); set('fBrand', ''); set('fCat', 'gaming'); set('fEmoji', '💻'); set('fPrice', '');
    set('fOld', ''); set('fStock', 10); set('fStatus', 'on');
    set('fCpu', ''); set('fGpu', ''); set('fDedicatedGpu', 'auto');
    set('fRam', ''); set('fStorage', ''); set('fWeight', ''); set('fDisplay', '');
    set('fSpecs', ''); set('fDesc', '');
    set('fReviewSummary', ''); set('fPros', ''); set('fCons', ''); set('fVideoUrl', '');
    setImage('');
    editorVariants = [];
    editorGallery = [];
  }
  renderVariantRows();
  renderGalleryEditor();
  loadProductPartnerPrices(id || null);
  document.getElementById('fImage').value = '';
  const gf = document.getElementById('fGalleryFiles');
  if (gf) gf.value = '';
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
    sku: document.getElementById('fSku').value.trim(),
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
    review_summary: document.getElementById('fReviewSummary').value.trim(),
    pros: document.getElementById('fPros').value.trim(),
    cons: document.getElementById('fCons').value.trim(),
    video_url: document.getElementById('fVideoUrl').value.trim(),
    image: productImage,
    gallery: editorGallery
      .filter((g) => g && g.url)
      .slice(0, 8)
      .map((g) => ({ url: g.url, caption: String(g.caption || '').trim().slice(0, 60) })),
    variants: editorVariants
      .filter((v) => Number(v.ram_gb) > 0 || Number(v.storage_gb) > 0 || String(v.label || '').trim())
      .map((v) => ({
        ram_gb: Math.max(0, Math.round(Number(v.ram_gb) || 0)),
        storage_gb: Math.max(0, Math.round(Number(v.storage_gb) || 0)),
        label: String(v.label || '').trim().slice(0, 60),
        price_delta: Math.round(Number(v.price_delta) || 0),
        stock: Math.max(0, Math.round(Number(v.stock) || 0)),
        is_default: v.is_default ? 1 : 0
      }))
  };
  if (dedVal === '1' || dedVal === '0') data.dedicated_gpu = Number(dedVal);
  try {
    let savedId = id ? Number(id) : null;
    if (id) {
      await api(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    } else {
      const created = await api('/products', { method: 'POST', body: JSON.stringify(data) });
      savedId = Number(created?.id) || null;
    }
    const ppInputs = Array.from(document.querySelectorAll('#fPartnerPrices input[data-tier-id]'));
    if (savedId && ppInputs.length) {
      const items = ppInputs.map((inp) => {
        const raw = enDigits(inp.value).replace(/[,٬\s]/g, '').trim();
        return {
          tier_id: Number(inp.dataset.tierId),
          price: raw === '' ? '' : Math.max(0, Math.round(Number(raw) || 0))
        };
      });
      await api(`/partners/admin/prices/${savedId}`, {
        method: 'PUT',
        body: JSON.stringify({ items })
      });
    }
    showToast(id ? 'محصول با موفقیت ویرایش شد' : 'محصول جدید اضافه شد');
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
  const typeVal = document.getElementById('orderTypeFilter')?.value || 'all';
  const params = new URLSearchParams();
  if (q) params.set('search', q);
  if (typeVal === 'retail' || typeVal === 'partner') params.set('type', typeVal);
  const qs = params.toString();
  let list;
  try {
    list = await api('/orders' + (qs ? `?${qs}` : ''));
  } catch (err) {
    if (seq === ordersRequestSeq) showToast(err.message, true);
    return;
  }
  // اگر جستجوی جدیدتری در جریان است، پاسخ قدیمی را دور بریز
  if (seq !== ordersRequestSeq) return;
  document.getElementById('ordersTable').innerHTML = list.length
    ? list.map((o) => `<tr>
        <td><b>${esc(o.order_number)}</b>${o.order_type === 'partner' ? `<br><span class="pill pill-partner" style="margin-right:0;margin-top:4px;display:inline-block">همکار${o.partner_tier_name ? ' · ' + esc(o.partner_tier_name) : ''}</span>` : ''}</td>
        <td style="max-width:260px">
          <b>${esc(o.customer_name)}</b><br>
          <small style="color:var(--muted);direction:ltr;display:inline-block">${esc(o.customer_phone)}</small>
          ${o.address ? `<br><small style="color:var(--muted)">آدرس: ${esc(o.address)}</small>` : ''}
          ${o.postal_code ? `<br><small style="color:var(--muted)">کد پستی: ${esc(o.postal_code)}</small>` : ''}
          ${o.note ? `<br><small style="color:var(--muted)">یادداشت: ${esc(o.note)}</small>` : ''}
        </td>
        <td>${(o.items || []).map((it) => `${esc(it.product_name)}${it.variant_label ? ` <small style="color:var(--muted)">(${esc(it.variant_label)})</small>` : ''} ×${fa(it.quantity)}`).join('، ') || '-'}</td>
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
  const typeVal = document.getElementById('orderTypeFilter')?.value || 'all';
  const params = new URLSearchParams();
  if (q) params.set('search', q);
  if (typeVal === 'retail' || typeVal === 'partner') params.set('type', typeVal);
  const qs = params.toString();
  try {
    const list = await api('/orders' + (qs ? `?${qs}` : ''));
    if (!list.length) { showToast('سفارشی برای خروجی وجود ندارد', true); return; }
    const rows = [['شماره سفارش', 'نوع سفارش', 'مشتری', 'شماره تماس', 'آدرس', 'کد پستی', 'یادداشت', 'محصولات', 'مبلغ (تومان)', 'وضعیت', 'تاریخ', 'ساعت']];
    for (const o of list) {
      rows.push([
        o.order_number,
        o.order_type === 'partner' ? `همکار${o.partner_tier_name ? ' (' + o.partner_tier_name + ')' : ''}` : 'عادی',
        o.customer_name,
        o.customer_phone,
        o.address || '',
        o.postal_code || '',
        o.note || '',
        (o.items || []).map((it) => `${it.product_name}${it.variant_label ? ` (${it.variant_label})` : ''} ×${it.quantity}`).join('، '),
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

// ---------- پرسش و پاسخ فنی (Q&A) ----------
async function refreshQuestions() {
  const status = document.getElementById('questionStatusFilter')?.value || 'all';
  try {
    const data = await api('/questions/admin' + (status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''));
    const list = Array.isArray(data.items) ? data.items : [];
    const pending = Number(data.pendingCount || 0);
    const badge = document.getElementById('sideQuestionBadge');
    if (badge) {
      badge.innerText = fa(pending);
      badge.style.display = pending > 0 ? '' : 'none';
    }
    const cnt = document.getElementById('questionCountTxt');
    if (cnt) cnt.innerText = fa(list.length) + ' پرسش';
    const wrap = document.getElementById('questionsList');
    if (!wrap) return;
    wrap.innerHTML = list.length
      ? list.map((q) => `
          <div class="qa-admin-card" data-qid="${q.id}">
            <div class="qa-admin-head">
              <div>
                <b>${esc(q.product_name || '#' + q.product_id)}</b>
                <span class="qa-admin-author">${esc(q.author_name)} · ${fmtDate(q.created_at)}</span>
              </div>
              <span class="pill ${reviewPill(q.status)}">${reviewLabel(q.status)}</span>
            </div>
            <p class="qa-admin-q">${esc(q.question)}</p>
            <textarea class="qa-admin-ans" id="qaAns_${q.id}" rows="2" maxlength="1500" placeholder="پاسخ فنی خود را اینجا بنویسید...">${esc(q.answer || '')}</textarea>
            <div class="qa-admin-actions">
              <button type="button" class="act-btn qa-save-approve" onclick="saveQuestionAnswer(${q.id}, 'approved')">${svgIcon('check', 'ui-ic ui-ic-xs')}<span>ذخیره پاسخ و تایید</span></button>
              <button type="button" class="act-btn" onclick="saveQuestionAnswer(${q.id})">${svgIcon('save', 'ui-ic ui-ic-xs')}<span>ذخیره پیش‌نویس</span></button>
              ${q.status !== 'rejected' ? `<button type="button" class="act-btn" onclick="setQuestionStatus(${q.id}, 'rejected')"><span>رد</span></button>` : ''}
              <button type="button" class="act-btn danger" onclick="deleteQuestion(${q.id})">${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button>
            </div>
          </div>`).join('')
      : '<p style="text-align:center;color:var(--muted);padding:28px">پرسشی با این فیلتر پیدا نشد.</p>';
  } catch (err) {
    showToast(err.message, true);
  }
}
async function saveQuestionAnswer(id, status) {
  const el = document.getElementById(`qaAns_${id}`);
  const answer = el ? el.value.trim() : '';
  const body = { answer };
  if (status) body.status = status;
  try {
    await api(`/questions/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    showToast(status === 'approved' ? 'پاسخ ذخیره و روی سایت منتشر شد' : 'پاسخ ذخیره شد');
    await refreshQuestions();
  } catch (err) {
    showToast(err.message, true);
  }
}
async function setQuestionStatus(id, status) {
  try {
    await api(`/questions/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast('وضعیت پرسش به‌روزرسانی شد');
    await refreshQuestions();
  } catch (err) {
    showToast(err.message, true);
  }
}
async function deleteQuestion(id) {
  if (!confirm('حذف این پرسش قطعی است؟')) return;
  try {
    await api(`/questions/${id}`, { method: 'DELETE' });
    showToast('پرسش حذف شد');
    await refreshQuestions();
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

// ---------- تنظیمات اقساط و فرمول سود ----------
let instSimSelectedMonth = 12;

function parseAdminMonthsList(raw) {
  const arr = String(raw || '6,12,18,24')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/،/g, ',')
    .split(/[\s,]+/)
    .map((x) => Math.round(Number(x)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 60);
  const uniq = [...new Set(arr)].sort((a, b) => a - b).slice(0, 6);
  return uniq.length ? uniq : [6, 12, 18, 24];
}

function roundToStep(val, step) {
  const s = Number(step) || 1;
  if (s <= 1) return Math.round(val);
  return Math.round(val / s) * s;
}

function calcAdminInstallment(price, downPct, months, cfg) {
  const safePrice = Math.max(0, Number(price) || 0);
  const step = Number(cfg.rounding) || 10000;
  const downPayment = Math.min(safePrice, Math.max(0, roundToStep((safePrice * downPct) / 100, step)));
  const principal = Math.max(0, safePrice - downPayment);
  const rate = Math.max(0, Number(cfg.monthlyRate) || 0) / 100;
  const feeAmount = principal * (Math.max(0, Number(cfg.feePct) || 0) / 100);
  let interest = 0;
  if (cfg.formula === 'compound') {
    const baseTotal = rate === 0
      ? principal
      : ((principal * (rate * Math.pow(1 + rate, months))) / (Math.pow(1 + rate, months) - 1)) * months;
    interest = Math.max(0, baseTotal - principal);
  } else {
    interest = principal * rate * months;
  }
  const rawMonthly = months > 0 ? (principal + interest + feeAmount) / months : 0;
  const monthly = roundToStep(rawMonthly, step);
  const totalPayable = downPayment + monthly * months;
  const totalProfit = Math.max(0, totalPayable - safePrice);
  return { downPayment, principal, monthly, totalProfit, totalPayable };
}

function numOr(id, fallback) {
  const el = document.getElementById(id);
  const raw = el ? String(el.value).trim() : '';
  if (raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function getInstallmentFormConfig() {
  const minDown = Math.min(90, Math.max(0, Math.round(numOr('inst_minDown', 0))));
  const maxDown = Math.min(95, Math.max(minDown, Math.round(numOr('inst_maxDown', 80))));
  const defaultDown = Math.min(maxDown, Math.max(minDown, Math.round(numOr('inst_defaultDown', 30))));
  return {
    enabled: !!document.getElementById('inst_enabled')?.checked,
    formula: document.getElementById('inst_formula')?.value === 'compound' ? 'compound' : 'flat',
    monthlyRate: Math.max(0, numOr('inst_monthlyRate', 0)),
    feePct: Math.max(0, numOr('inst_feePct', 0)),
    minDown,
    maxDown,
    defaultDown,
    months: parseAdminMonthsList(document.getElementById('inst_monthsList')?.value),
    minPrice: Math.max(0, Math.round(numOr('inst_minPrice', 0))),
    rounding: numOr('inst_rounding', 10000),
    note: document.getElementById('inst_note')?.value.trim() || ''
  };
}

function updateInstallmentSimulator(syncSliderToDefault = false) {
  const box = document.getElementById('instSimMonths');
  if (!box) return;
  const cfg = getInstallmentFormConfig();
  const hint = document.getElementById('instFormulaHint');
  if (hint) {
    hint.textContent = cfg.formula === 'compound'
      ? 'فرمول بانکی (PMT): قسط ماهانه بر اساس سود مرکب کاهنده محاسبه می‌شود و مبلغ سود کل نسبت به روش ساده کمتر است.'
      : 'فرمول ساده ماهانه: سود = مبلغ تسهیلات × (درصد ماهانه ÷ ۱۰۰) × تعداد ماه‌ها. این روش رایج‌ترین فرمول بازار اقساطی است.';
  }

  const slider = document.getElementById('instSimSlider');
  if (slider) {
    slider.min = String(cfg.minDown);
    slider.max = String(cfg.maxDown);
    if (syncSliderToDefault || Number(slider.value) < cfg.minDown || Number(slider.value) > cfg.maxDown) {
      slider.value = String(cfg.defaultDown);
    }
  }
  const downPct = Number(slider?.value ?? cfg.defaultDown);
  if (!cfg.months.includes(instSimSelectedMonth)) {
    instSimSelectedMonth = cfg.months[1] || cfg.months[0];
  }
  box.innerHTML = cfg.months.map((m) => `<button type="button" class="${m === instSimSelectedMonth ? 'active' : ''}" data-m="${m}">${fa(m)} ماه</button>`).join('');
  box.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      instSimSelectedMonth = Number(b.dataset.m);
      updateInstallmentSimulator(false);
    });
  });

  const testPrice = Math.max(0, Number(document.getElementById('inst_testPrice')?.value) || 50000000);
  const res = calcAdminInstallment(testPrice, downPct, instSimSelectedMonth, cfg);
  document.getElementById('instSimDownPct').textContent = `${fa(downPct)}٪`;
  document.getElementById('instSimMonthly').textContent = `${fa(res.monthly)} تومان`;
  document.getElementById('instSimDownVal').textContent = `${fa(res.downPayment)} تومان`;
  document.getElementById('instSimPrincipal').textContent = `${fa(res.principal)} تومان`;
  document.getElementById('instSimProfit').textContent = `${fa(res.totalProfit)} تومان`;
  document.getElementById('instSimTotal').textContent = `${fa(res.totalPayable)} تومان`;
  document.getElementById('instSimNotePreview').textContent = cfg.enabled
    ? (cfg.note || 'بدون توضیح اضافه')
    : 'ماشین حساب در حال حاضر برای کاربران سایت غیرفعال است.';
}

document.getElementById('installmentForm')?.addEventListener('input', () => updateInstallmentSimulator(false));
document.getElementById('installmentForm')?.addEventListener('change', (e) => {
  updateInstallmentSimulator(e.target?.id === 'inst_defaultDown');
});
document.getElementById('inst_testPrice')?.addEventListener('input', () => updateInstallmentSimulator(false));
document.getElementById('instSimSlider')?.addEventListener('input', () => updateInstallmentSimulator(false));

async function loadInstallmentToForm() {
  if (!document.getElementById('inst_enabled')) return;
  try {
    const s = await api('/settings');
    currentSettings = s;
    document.getElementById('inst_enabled').checked = s.installmentEnabled !== false;
    document.getElementById('inst_formula').value = s.installmentFormula === 'compound' ? 'compound' : 'flat';
    document.getElementById('inst_monthlyRate').value = s.installmentMonthlyRate ?? 2.5;
    document.getElementById('inst_feePct').value = s.installmentFeePct ?? 0;
    document.getElementById('inst_minDown').value = s.installmentMinDownPct ?? 20;
    document.getElementById('inst_maxDown').value = s.installmentMaxDownPct ?? 80;
    document.getElementById('inst_defaultDown').value = s.installmentDefaultDownPct ?? 30;
    document.getElementById('inst_monthsList').value = s.installmentMonthsList || '6,12,18,24';
    document.getElementById('inst_minPrice').value = s.installmentMinPrice ?? 0;
    document.getElementById('inst_rounding').value = String(s.installmentRounding ?? 10000);
    document.getElementById('inst_note').value = s.installmentNote || '';
    updateInstallmentSimulator(true);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function saveInstallmentSettings() {
  const payload = {
    installmentEnabled: document.getElementById('inst_enabled').checked,
    installmentFormula: document.getElementById('inst_formula').value,
    installmentMonthlyRate: Number(document.getElementById('inst_monthlyRate').value),
    installmentFeePct: Number(document.getElementById('inst_feePct').value),
    installmentMinDownPct: Number(document.getElementById('inst_minDown').value),
    installmentMaxDownPct: Number(document.getElementById('inst_maxDown').value),
    installmentDefaultDownPct: Number(document.getElementById('inst_defaultDown').value),
    installmentMonthsList: document.getElementById('inst_monthsList').value.trim(),
    installmentMinPrice: Number(document.getElementById('inst_minPrice').value),
    installmentRounding: Number(document.getElementById('inst_rounding').value),
    installmentNote: document.getElementById('inst_note').value.trim()
  };
  try {
    currentSettings = await api('/settings', { method: 'PUT', body: JSON.stringify(payload) });
    document.getElementById('inst_minDown').value = currentSettings.installmentMinDownPct;
    document.getElementById('inst_maxDown').value = currentSettings.installmentMaxDownPct;
    document.getElementById('inst_defaultDown').value = currentSettings.installmentDefaultDownPct;
    document.getElementById('inst_monthsList').value = currentSettings.installmentMonthsList;
    updateInstallmentSimulator(true);
    showToast('تنظیمات و فرمول اقساط ذخیره و روی سایت اعمال شد');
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

// ---------- راهنمای خرید و مقالات مقایسه‌ای ----------
const ARTICLE_CATS_FA = {
  guide: 'راهنمای خرید',
  comparison: 'مقایسه تخصصی',
  student: 'دانشجویی',
  gaming: 'گیمینگ',
  engineering: 'مهندسی و برنامه‌نویسی',
  work: 'اداری و اولترابوک'
};
let articles = [];
let artCoverUploaded = '';

async function refreshArticles() {
  const tb = document.getElementById('articlesTable');
  if (!tb) return;
  try {
    const data = await api('/articles/admin');
    articles = Array.isArray(data.items) ? data.items : [];
    const cnt = document.getElementById('articleCountTxt');
    if (cnt) cnt.innerText = `${fa(articles.length)} مقاله`;
    tb.innerHTML = articles.length
      ? articles.map((a) => `<tr>
        <td><b>${esc(a.title)}</b><br><small style="color:var(--muted);direction:ltr;display:inline-block">/blog/${esc(a.slug)}</small></td>
        <td><span class="pill cat">${esc(ARTICLE_CATS_FA[a.category] || a.category)}</span></td>
        <td>${fa((a.product_ids || []).length)} محصول</td>
        <td>${fa(a.read_time_min || 5)} دقیقه</td>
        <td><span class="pill ${a.status === 'published' ? 'on' : 'off'}">${a.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</span></td>
        <td style="white-space:nowrap">
          ${a.status === 'published' ? `<a class="act-btn" href="/blog/${encodeURIComponent(a.slug)}" target="_blank" rel="noopener">مشاهده</a> ` : ''}
          <button type="button" class="act-btn" onclick="openArticleModal(${a.id})">${svgIcon('edit', 'ui-ic ui-ic-xs')}<span>ویرایش</span></button>
          <button type="button" class="act-btn danger" onclick="deleteArticle(${a.id})">${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button>
        </td>
      </tr>`).join('')
      : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:28px">هنوز مقاله‌ای ثبت نشده است.</td></tr>`;
  } catch (err) {
    showToast(err.message, true);
  }
}

function setArticleCoverPreview(src) {
  const box = document.getElementById('aCoverBox');
  const img = document.getElementById('aCoverPreview');
  if (!box || !img) return;
  const val = String(src || '').trim();
  const safe = val && (val.startsWith('data:image/') || val.startsWith('/images/') || /^https:\/\//i.test(val));
  box.style.display = safe ? '' : 'none';
  if (safe) img.src = val;
  else img.removeAttribute('src');
}

function renderArticleProductChecks(selectedIds = []) {
  const wrap = document.getElementById('artProductChecks');
  if (!wrap) return;
  const selSet = new Set(selectedIds.map(Number));
  if (!products.length) {
    wrap.innerHTML = '<p class="variant-empty">ابتدا محصولی ثبت کنید.</p>';
    return;
  }
  wrap.innerHTML = products.map((p) => `
    <label class="art-prod-check">
      <input type="checkbox" value="${p.id}" ${selSet.has(p.id) ? 'checked' : ''}>
      <span><b>${esc(p.name)}</b><small>${esc(p.brand)} · ${fa(p.price)} تومان</small></span>
    </label>`).join('');
  wrap.querySelectorAll('input[type=checkbox]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const checkedCount = wrap.querySelectorAll('input[type=checkbox]:checked').length;
      if (checkedCount > 8) {
        cb.checked = false;
        showToast('حداکثر ۸ محصول می‌تواند به هر مقاله متصل شود', true);
      }
    });
  });
}

function openArticleModal(id) {
  const set = (k, v) => { const el = document.getElementById(k); if (el) el.value = v; };
  artCoverUploaded = '';
  set('aCoverPreset', '');
  const f = document.getElementById('aCoverFile');
  if (f) f.value = '';
  if (id) {
    const a = articles.find((x) => x.id === id);
    if (!a) return;
    document.getElementById('artModalTitle').innerText = 'ویرایش مقاله راهنمای خرید';
    set('aId', a.id);
    set('aTitle', a.title || '');
    set('aSlug', a.slug || '');
    set('aCat', a.category || 'guide');
    set('aStatus', a.status || 'published');
    set('aAuthor', a.author_name || '');
    set('aReadTime', a.read_time_min || 5);
    set('aCoverUrl', a.cover_image && a.cover_image.startsWith('data:') ? '' : (a.cover_image || ''));
    if (a.cover_image && a.cover_image.startsWith('data:')) artCoverUploaded = a.cover_image;
    setArticleCoverPreview(a.cover_image || '');
    set('aExcerpt', a.excerpt || '');
    set('aContent', a.content || '');
    renderArticleProductChecks(a.product_ids || []);
  } else {
    document.getElementById('artModalTitle').innerText = 'افزودن مقاله راهنمای خرید';
    set('aId', ''); set('aTitle', ''); set('aSlug', ''); set('aCat', 'guide'); set('aStatus', 'published');
    set('aAuthor', 'تحریریه لپ تاپ خانه'); set('aReadTime', 5); set('aCoverUrl', '/images/rooms/student-day.webp');
    setArticleCoverPreview('/images/rooms/student-day.webp');
    set('aExcerpt', ''); set('aContent', '');
    renderArticleProductChecks([]);
  }
  document.getElementById('articleModal').classList.add('open');
}

function closeArticleModal() {
  document.getElementById('articleModal')?.classList.remove('open');
}

document.getElementById('articleModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeArticleModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('articleModal')?.classList.contains('open')) closeArticleModal();
});
document.getElementById('aCoverPreset')?.addEventListener('change', (e) => {
  if (e.target.value) {
    artCoverUploaded = '';
    const f = document.getElementById('aCoverFile');
    if (f) f.value = '';
    document.getElementById('aCoverUrl').value = e.target.value;
    setArticleCoverPreview(e.target.value);
  }
});
document.getElementById('aCoverUrl')?.addEventListener('input', (e) => {
  artCoverUploaded = '';
  const f = document.getElementById('aCoverFile');
  if (f) f.value = '';
  setArticleCoverPreview(e.target.value.trim());
});
document.getElementById('aCoverFile')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    artCoverUploaded = await shrinkImage(file);
    document.getElementById('aCoverUrl').value = '';
    document.getElementById('aCoverPreset').value = '';
    setArticleCoverPreview(artCoverUploaded);
    showToast('تصویر کاور بارگذاری شد');
  } catch {
    showToast('این فایل عکس قابل خواندن نیست', true);
    e.target.value = '';
  }
});
document.getElementById('aCoverRemove')?.addEventListener('click', () => {
  artCoverUploaded = '';
  const f = document.getElementById('aCoverFile');
  if (f) f.value = '';
  document.getElementById('aCoverUrl').value = '';
  document.getElementById('aCoverPreset').value = '';
  setArticleCoverPreview('');
});

document.getElementById('articleForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('aId').value;
  const checked = Array.from(document.querySelectorAll('#artProductChecks input[type=checkbox]:checked')).map((c) => Number(c.value)).slice(0, 8);
  const payload = {
    title: document.getElementById('aTitle').value.trim(),
    slug: document.getElementById('aSlug').value.trim(),
    category: document.getElementById('aCat').value,
    status: document.getElementById('aStatus').value,
    author_name: document.getElementById('aAuthor').value.trim(),
    read_time_min: Number(document.getElementById('aReadTime').value) || 5,
    cover_image: document.getElementById('aCoverUrl').value.trim() || artCoverUploaded,
    excerpt: document.getElementById('aExcerpt').value.trim(),
    content: document.getElementById('aContent').value.trim(),
    product_ids: checked
  };
  try {
    if (id) {
      await api(`/articles/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      showToast('مقاله با موفقیت ویرایش شد');
    } else {
      await api('/articles', { method: 'POST', body: JSON.stringify(payload) });
      showToast('مقاله جدید منتشر شد');
    }
    closeArticleModal();
    refreshArticles();
  } catch (err) {
    showToast(err.message, true);
  }
});

async function deleteArticle(id) {
  const a = articles.find((x) => x.id === id);
  if (!a || !confirm('حذف مقاله «' + a.title + '» قطعی است؟')) return;
  try {
    await api(`/articles/${id}`, { method: 'DELETE' });
    showToast('مقاله حذف شد');
    refreshArticles();
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- ورود گروهی CSV و پوشه عکس‌ها (ZIP) ----------
let bulkCsvFileObj = null;
let bulkZipFileObj = null;
let bulkLastImportedIds = [];

async function apiBlobDownload(path, fallbackFileName) {
  const headers = {};
  if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;
  const res = await fetch(API + path, { headers });
  if (res.status === 401) {
    logout();
    throw new Error('نشست شما منقضی شده، دوباره وارد شوید.');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'دانلود فایل ناموفق بود.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

async function apiUpload(path, formData) {
  const headers = {};
  if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;
  const res = await fetch(API + path, { method: 'POST', headers, body: formData });
  if (res.status === 401) {
    logout();
    throw new Error('نشست شما منقضی شده، دوباره وارد شوید.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطا در پردازش فایل');
  return data;
}

function openBulkModal(tab = 'csv') {
  const modal = document.getElementById('bulkModal');
  if (!modal) return;
  switchBulkTab(tab);
  const lastBtn = document.getElementById('bulkDownloadLastBtn');
  if (lastBtn) lastBtn.style.display = bulkLastImportedIds.length ? '' : 'none';
  modal.classList.add('open');
}

function closeBulkModal() {
  document.getElementById('bulkModal')?.classList.remove('open');
}

function switchBulkTab(tab) {
  const map = { csv: 'bulkPaneCsv', folders: 'bulkPaneFolders', photos: 'bulkPanePhotos' };
  document.querySelectorAll('.bulk-tab').forEach((b) => b.classList.toggle('active', b.dataset.btab === tab));
  Object.entries(map).forEach(([k, id]) => {
    document.getElementById(id)?.classList.toggle('active', k === tab);
  });
}

document.getElementById('bulkModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeBulkModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('bulkModal')?.classList.contains('open')) closeBulkModal();
});

async function downloadCsvTemplate() {
  try {
    await apiBlobDownload('/bulk/template', 'products-template.csv');
    showToast('قالب آماده CSV دانلود شد');
  } catch (err) {
    showToast(err.message, true);
  }
}

async function downloadFoldersZip(onlyLastImported = false) {
  try {
    let url = '/bulk/folders-zip';
    if (onlyLastImported && bulkLastImportedIds.length) {
      url += '?ids=' + encodeURIComponent(bulkLastImportedIds.join(','));
    }
    await apiBlobDownload(url, 'laptop-photo-folders.zip');
    showToast('پوشه ZIP محصولات دانلود شد');
  } catch (err) {
    showToast(err.message, true);
  }
}

function setupDropZone(zoneId, onFile) {
  const zone = document.getElementById(zoneId);
  if (!zone) return;
  ['dragenter', 'dragover'].forEach((ev) => {
    zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('dragover'); });
  });
  zone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) onFile(file);
  });
}

async function handleBulkCsvFile(file) {
  bulkCsvFileObj = file;
  document.getElementById('bulkCsvFileName').innerText = file.name;
  document.getElementById('bulkCsvDoneBox').style.display = 'none';
  const wrap = document.getElementById('bulkCsvPreviewWrap');
  const stats = document.getElementById('bulkCsvStats');
  const tbody = document.getElementById('bulkCsvTable');
  const btn = document.getElementById('bulkCsvImportBtn');
  try {
    const fd = new FormData();
    fd.append('file', file);
    const data = await apiUpload('/bulk/csv/preview', fd);
    wrap.style.display = '';
    stats.innerHTML = `
      <span class="bulk-stat">کل ردیف‌ها: ${fa(data.totalRows)}</span>
      <span class="bulk-stat ok">جدید: ${fa(data.createCount)}</span>
      <span class="bulk-stat warn">تکراری (قابل به‌روزرسانی): ${fa(data.updateCount)}</span>
      ${data.errorCount ? `<span class="bulk-stat err">خطادار: ${fa(data.errorCount)}</span>` : ''}`;
    tbody.innerHTML = data.rows.map((r) => {
      let badge = '';
      if (r.action === 'error') badge = `<span class="pill off">خطا: ${esc(r.errors.join('، '))}</span>`;
      else if (r.action === 'update') badge = `<span class="pill cat">تکراری (ID ${fa(r.existingId)})</span>`;
      else badge = `<span class="pill on">جدید</span>`;
      const warn = r.warnings?.length ? `<br><small style="color:var(--amber)">${esc(r.warnings.join('، '))}</small>` : '';
      return `<tr>
        <td>${fa(r.rowNum)}</td>
        <td dir="ltr">${esc(r.data.sku || '—')}</td>
        <td><b>${esc(r.data.name || '—')}</b><br><small style="color:var(--muted)">${esc(r.data.brand || '')}</small>${warn}</td>
        <td>${fa(r.data.price)} تومان</td>
        <td>${badge}</td>
      </tr>`;
    }).join('');
    btn.disabled = data.validCount === 0;
  } catch (err) {
    wrap.style.display = 'none';
    bulkCsvFileObj = null;
    document.getElementById('bulkCsvFileName').innerText = 'فایل CSV را اینجا بکشید یا کلیک کنید';
    showToast(err.message, true);
  }
}

async function submitBulkCsvImport() {
  if (!bulkCsvFileObj) return;
  const btn = document.getElementById('bulkCsvImportBtn');
  btn.disabled = true;
  try {
    const fd = new FormData();
    fd.append('file', bulkCsvFileObj);
    fd.append('duplicateMode', document.getElementById('bulkDuplicateMode').value);
    const res = await apiUpload('/bulk/csv/import', fd);
    bulkLastImportedIds = (res.products || []).map((p) => p.id);
    const lastBtn = document.getElementById('bulkDownloadLastBtn');
    if (lastBtn) lastBtn.style.display = bulkLastImportedIds.length ? '' : 'none';

    const doneBox = document.getElementById('bulkCsvDoneBox');
    const folderRows = (res.products || []).slice(0, 60).map((p) => `<code>${esc(p.folderName)}</code>`).join('');
    doneBox.innerHTML = `
      <h4>ورود گروهی با موفقیت انجام شد</h4>
      <p>${fa(res.createdCount)} محصول جدید ساخته شد${res.updatedCount ? `، ${fa(res.updatedCount)} محصول به‌روزرسانی شد` : ''}${res.skippedCount ? `، ${fa(res.skippedCount)} ردیف رد شد` : ''}${res.errorCount ? ` و ${fa(res.errorCount)} ردیف خطا داشت` : ''}.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${bulkLastImportedIds.length ? `<button type="button" class="btn btn-primary btn-auto" onclick="downloadFoldersZip(true)">${svgIcon('folder', 'ui-ic ui-ic-sm')}<span>دانلود پوشه عکس همین محصولات (ZIP)</span></button>` : ''}
        <button type="button" class="btn btn-ghost" onclick="switchBulkTab('photos')">رفتن به آپلود پوشه عکس‌ها</button>
      </div>
      ${folderRows ? `<div class="bulk-folders-list">${folderRows}</div>` : ''}`;
    doneBox.style.display = '';
    document.getElementById('bulkCsvPreviewWrap').style.display = 'none';
    showToast('محصولات با موفقیت ثبت شدند');
    await Promise.all([refreshProducts(), loadStats()]);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

async function handleBulkZipFile(file) {
  bulkZipFileObj = file;
  document.getElementById('bulkZipFileName').innerText = file.name;
  document.getElementById('bulkZipDoneBox').style.display = 'none';
  const wrap = document.getElementById('bulkZipPreviewWrap');
  const stats = document.getElementById('bulkZipStats');
  const tbody = document.getElementById('bulkZipTable');
  const warnBox = document.getElementById('bulkZipWarnings');
  const btn = document.getElementById('bulkZipImportBtn');
  try {
    const fd = new FormData();
    fd.append('file', file);
    const data = await apiUpload('/bulk/photos/preview', fd);
    wrap.style.display = '';
    stats.innerHTML = `
      <span class="bulk-stat ok">پوشه‌های منطبق: ${fa(data.matched.length)}</span>
      <span class="bulk-stat">مجموع عکس‌های معتبر: ${fa(data.totalMatchedImages)}</span>
      ${data.unmatched.length ? `<span class="bulk-stat warn">بدون تطابق: ${fa(data.unmatched.length)}</span>` : ''}
      ${data.ignoredCount ? `<span class="bulk-stat err">فایل نادیده‌گرفته‌شده: ${fa(data.ignoredCount)}</span>` : ''}`;
    tbody.innerHTML = data.matched.length
      ? data.matched.map((m) => `<tr>
          <td dir="ltr">${esc(m.folderName)}</td>
          <td><b>${esc(m.productName)}</b>${m.sku ? ` <small style="color:var(--muted)">(${esc(m.sku)})</small>` : ''}</td>
          <td dir="ltr">${esc(m.mainFile)}</td>
          <td>${fa(m.galleryCount)} تصویر${m.extraDropped ? ` <small style="color:var(--amber)">(+${fa(m.extraDropped)} اضافه)</small>` : ''}</td>
        </tr>`).join('')
      : `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px">هیچ پوشه‌ای با محصولات فروشگاه مطابقت نداشت.</td></tr>`;

    const warns = [];
    if (data.unmatched.length) warns.push('پوشه‌های بدون تطابق: ' + data.unmatched.map((u) => u.folderName).join('، '));
    if (data.ignoredCount) warns.push(`${fa(data.ignoredCount)} فایل نامعتبر یا حجیم‌تر از ۳ مگابایت نادیده گرفته شد.`);
    warnBox.innerText = warns.join(' | ');
    btn.disabled = data.matched.length === 0;
  } catch (err) {
    wrap.style.display = 'none';
    bulkZipFileObj = null;
    document.getElementById('bulkZipFileName').innerText = 'فایل ZIP پوشه‌های عکس را اینجا بکشید یا کلیک کنید';
    showToast(err.message, true);
  }
}

async function submitBulkZipImport() {
  if (!bulkZipFileObj) return;
  const btn = document.getElementById('bulkZipImportBtn');
  btn.disabled = true;
  try {
    const fd = new FormData();
    fd.append('file', bulkZipFileObj);
    fd.append('galleryMode', document.getElementById('bulkGalleryMode').value);
    const res = await apiUpload('/bulk/photos/import', fd);
    const doneBox = document.getElementById('bulkZipDoneBox');
    doneBox.innerHTML = `
      <h4>عکس‌ها با موفقیت به محصولات متصل شدند</h4>
      <p>برای ${fa(res.updatedProducts)} محصول مجموعاً ${fa(res.totalImagesSaved)} تصویر ذخیره و متصل شد.${res.unmatched?.length ? ` (${fa(res.unmatched.length)} پوشه بدون تطابق رد شد.)` : ''}</p>`;
    doneBox.style.display = '';
    document.getElementById('bulkZipPreviewWrap').style.display = 'none';
    bulkZipFileObj = null;
    document.getElementById('bulkZipFile').value = '';
    document.getElementById('bulkZipFileName').innerText = 'فایل ZIP پوشه‌های عکس را اینجا بکشید یا کلیک کنید';
    showToast('عکس‌های محصولات با موفقیت ذخیره شدند');
    await refreshProducts();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

document.getElementById('bulkCsvFile')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleBulkCsvFile(file);
});
document.getElementById('bulkZipFile')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleBulkZipFile(file);
});
setupDropZone('bulkCsvDrop', handleBulkCsvFile);
setupDropZone('bulkZipDrop', handleBulkZipFile);

// =====================================================================
// مدیریت همکاران، سطوح همکاری و قیمت‌گذاری اختصاصی (B2B)
// =====================================================================
let partnerActiveTab = 'list';
let partnerTiers = [];
let partnersList = [];
let partnerMatrixData = { tiers: [], products: [] };
let partnerMatrixDraft = new Map();

const partnerStatusLabel = {
  pending: 'در انتظار تایید',
  approved: 'تایید شده',
  rejected: 'رد شده',
  suspended: 'معلق'
};

function partnerStatusPill(status) {
  if (status === 'approved') return 'on';
  if (status === 'rejected' || status === 'suspended') return 'off';
  return 'cat';
}

function switchPartnerTab(tab) {
  partnerActiveTab = tab;
  document.querySelectorAll('#partnersPage .bulk-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.ptab === tab);
  });
  document.getElementById('partnerPaneList')?.classList.toggle('active', tab === 'list');
  document.getElementById('partnerPaneTiers')?.classList.toggle('active', tab === 'tiers');
  document.getElementById('partnerPaneMatrix')?.classList.toggle('active', tab === 'matrix');
  if (tab === 'list') { refreshPartnerTiers(); refreshPartners(); }
  if (tab === 'tiers') refreshPartnerTiers();
  if (tab === 'matrix') refreshPartnerMatrix();
}

async function refreshPartnerTiers() {
  try {
    const res = await api('/partners/admin/tiers');
    partnerTiers = Array.isArray(res.items) ? res.items : [];
    renderPartnerTiersTable();
    return partnerTiers;
  } catch (err) {
    showToast(err.message, true);
    return [];
  }
}

function renderPartnerTiersTable() {
  const tbody = document.getElementById('partnerTiersTable');
  if (!tbody) return;
  if (!partnerTiers.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:24px">سطح همکاری ثبت نشده است.</td></tr>';
    return;
  }
  tbody.innerHTML = partnerTiers.map((t) => `
    <tr>
      <td><b>${esc(t.name)}</b></td>
      <td>${fa(t.partner_count || 0)} همکار</td>
      <td>${fa(t.priced_count || 0)} محصول</td>
      <td style="white-space:nowrap">
        <button type="button" class="act-btn" data-tier-edit="${t.id}">${svgIcon('edit', 'ui-ic ui-ic-xs')}<span>ویرایش نام</span></button>
        <button type="button" class="act-btn danger" data-tier-del="${t.id}" ${Number(t.partner_count) > 0 || partnerTiers.length <= 1 ? 'disabled title="امکان حذف سطح دارای همکار یا تنها سطح وجود ندارد"' : ''}>${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button>
      </td>
    </tr>`).join('');
  tbody.querySelectorAll('[data-tier-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.tierEdit);
      const tier = partnerTiers.find((x) => x.id === id);
      if (tier) renamePartnerTier(id, tier.name);
    });
  });
  tbody.querySelectorAll('[data-tier-del]').forEach((btn) => {
    btn.addEventListener('click', () => deletePartnerTier(Number(btn.dataset.tierDel)));
  });
}

async function addPartnerTier() {
  const inp = document.getElementById('newTierName');
  const name = (inp?.value || '').trim();
  if (name.length < 2) { showToast('نام سطح همکاری حداقل ۲ کاراکتر باشد', true); return; }
  try {
    await api('/partners/admin/tiers', { method: 'POST', body: JSON.stringify({ name }) });
    if (inp) inp.value = '';
    showToast('سطح همکاری جدید اضافه شد');
    await refreshPartnerTiers();
    if (partnersList.length) renderPartnersList();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function renamePartnerTier(id, oldName) {
  const next = prompt('نام جدید سطح همکاری را وارد کنید:', oldName || '');
  if (next === null) return;
  const trimmed = next.trim();
  if (trimmed.length < 2) { showToast('نام سطح همکاری باید حداقل ۲ کاراکتر باشد', true); return; }
  try {
    await api(`/partners/admin/tiers/${id}`, { method: 'PUT', body: JSON.stringify({ name: trimmed }) });
    showToast('نام سطح همکاری به‌روزرسانی شد');
    await refreshPartnerTiers();
    if (partnersList.length) refreshPartners();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deletePartnerTier(id) {
  const tier = partnerTiers.find((x) => x.id === id);
  if (!tier || !confirm(`حذف سطح همکاری «${tier.name}» قطعی است؟`)) return;
  try {
    await api(`/partners/admin/tiers/${id}`, { method: 'DELETE' });
    showToast('سطح همکاری حذف شد');
    await refreshPartnerTiers();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function refreshPartners() {
  const status = document.getElementById('partnerStatusFilter')?.value || 'all';
  try {
    if (!partnerTiers.length) {
      const tr = await api('/partners/admin/tiers');
      partnerTiers = Array.isArray(tr.items) ? tr.items : [];
      renderPartnerTiersTable();
    }
    const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    const res = await api('/partners/admin/list' + qs);
    partnersList = Array.isArray(res.items) ? res.items : [];
    const pendingCount = Number(res.pendingCount || 0);
    const badge = document.getElementById('sidePartnerBadge');
    if (badge) {
      badge.innerText = fa(pendingCount);
      badge.style.display = pendingCount > 0 ? '' : 'none';
    }
    const countTxt = document.getElementById('partnerCountTxt');
    if (countTxt) countTxt.innerText = `${fa(partnersList.length)} همکار (${fa(pendingCount)} در انتظار تایید)`;
    renderPartnersList();
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderPartnersList() {
  const wrap = document.getElementById('partnersAdminList');
  if (!wrap) return;
  if (!partnersList.length) {
    wrap.innerHTML = '<div class="variant-empty" style="text-align:center;padding:28px">همکار یا درخواست جدیدی با این فیلتر پیدا نشد.</div>';
    return;
  }
  wrap.innerHTML = partnersList.map((p) => `
    <div class="qa-admin-card" data-partner-card="${p.id}">
      <div class="qa-admin-head">
        <div>
          <b>${esc(p.store_name)}</b>
          <span style="color:var(--muted);font-size:12.5px;margin-right:8px">${esc(p.contact_name)}</span>
          <span class="pill ${partnerStatusPill(p.status)}" style="margin-right:6px">${esc(partnerStatusLabel[p.status] || p.status)}</span>
        </div>
        <small style="color:var(--muted)">${fmtDate(p.created_at)}</small>
      </div>
      <div class="partner-card-grid">
        <div><span>تلفن تماس</span><b dir="ltr" style="text-align:right">${esc(p.phone)}</b></div>
        <div><span>شهر</span><b>${esc(p.city || '—')}</b></div>
        <div><span>سفارش‌ها / حجم خرید</span><b>${fa(p.order_count || 0)} سفارش · ${fa(p.total_spent || 0)} تومان</b></div>
        <div><span>سطح فعلی</span><b>${esc(p.tier_name || 'تعیین نشده')}</b></div>
      </div>
      ${p.address ? `<div style="font-size:12.5px;color:var(--muted)">آدرس: ${esc(p.address)}</div>` : ''}
      ${p.note ? `<div style="font-size:12.5px;color:var(--text);background:var(--panel2);padding:8px 10px;border-radius:8px;border:1px solid var(--border)">توضیحات درخواست: ${esc(p.note)}</div>` : ''}
      <div class="partner-card-controls">
        <select data-p-tier="${p.id}" aria-label="سطح همکاری">
          ${partnerTiers.map((t) => `<option value="${t.id}" ${Number(t.id) === Number(p.tier_id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
        </select>
        <input data-p-note="${p.id}" type="text" maxlength="400" value="${esc(p.admin_note || '')}" placeholder="یادداشت داخلی مدیر (اختیاری)">
        ${p.status !== 'approved' ? `<button type="button" class="act-btn ok" data-p-act="approved" data-p-id="${p.id}">${svgIcon('check', 'ui-ic ui-ic-xs')}<span>تایید</span></button>` : ''}
        ${p.status === 'approved' ? `<button type="button" class="act-btn" data-p-act="save" data-p-id="${p.id}">${svgIcon('save', 'ui-ic ui-ic-xs')}<span>ذخیره سطح</span></button>` : ''}
        ${p.status === 'approved' ? `<button type="button" class="act-btn" data-p-act="suspended" data-p-id="${p.id}">تعلیق</button>` : ''}
        ${p.status === 'pending' ? `<button type="button" class="act-btn danger" data-p-act="rejected" data-p-id="${p.id}">رد درخواست</button>` : ''}
        <button type="button" class="act-btn" data-p-pass="${p.id}">${svgIcon('lock', 'ui-ic ui-ic-xs')}<span>تغییر رمز</span></button>
        <button type="button" class="act-btn danger" data-p-del="${p.id}">${svgIcon('trash', 'ui-ic ui-ic-xs')}<span>حذف</span></button>
      </div>
    </div>`).join('');

  wrap.querySelectorAll('[data-p-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.pId);
      const act = btn.dataset.pAct;
      savePartnerRow(id, act === 'save' ? undefined : act);
    });
  });
  wrap.querySelectorAll('[data-p-pass]').forEach((btn) => {
    btn.addEventListener('click', () => openPartnerPassModal(Number(btn.dataset.pPass)));
  });
  wrap.querySelectorAll('[data-p-del]').forEach((btn) => {
    btn.addEventListener('click', () => deletePartner(Number(btn.dataset.pDel)));
  });
}

function openPartnerPassModal(id) {
  const p = partnersList.find((x) => x.id === id);
  if (!p) return;
  document.getElementById('ppPartnerId').value = String(p.id);
  document.getElementById('partnerPassSub').innerText = `تنظیم رمز عبور جدید برای «${p.store_name}» (${p.phone})`;
  document.getElementById('ppNewPassword').value = '';
  document.getElementById('partnerPassModal')?.classList.add('open');
  document.getElementById('ppNewPassword')?.focus();
}

function closePartnerPassModal() {
  document.getElementById('partnerPassModal')?.classList.remove('open');
  const inp = document.getElementById('ppNewPassword');
  if (inp) inp.value = '';
}

document.getElementById('partnerPassModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closePartnerPassModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('partnerPassModal')?.classList.contains('open')) closePartnerPassModal();
});
document.getElementById('partnerPassForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = Number(document.getElementById('ppPartnerId').value);
  const password = document.getElementById('ppNewPassword').value;
  if (!id || password.length < 8) {
    showToast('رمز عبور جدید باید حداقل ۸ کاراکتر باشد', true);
    return;
  }
  try {
    await api(`/partners/admin/${id}/password`, {
      method: 'PATCH',
      body: JSON.stringify({ password })
    });
    closePartnerPassModal();
    showToast('رمز عبور همکار با موفقیت تغییر یافت');
  } catch (err) {
    showToast(err.message, true);
  }
});

async function savePartnerRow(id, nextStatus) {
  const tierEl = document.querySelector(`[data-p-tier="${id}"]`);
  const noteEl = document.querySelector(`[data-p-note="${id}"]`);
  const payload = {
    tier_id: tierEl ? Number(tierEl.value) : undefined,
    admin_note: noteEl ? noteEl.value.trim() : ''
  };
  if (nextStatus) payload.status = nextStatus;
  try {
    await api(`/partners/admin/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    const msg = nextStatus === 'approved'
      ? 'همکار تایید شد و اکنون می‌تواند وارد پنل همکاران شود'
      : nextStatus === 'rejected'
        ? 'درخواست همکاری رد شد'
        : nextStatus === 'suspended'
          ? 'حساب همکار موقتاً معلق شد'
          : 'تغییرات سطح همکاری ذخیره شد';
    showToast(msg);
    await refreshPartners();
    await refreshPartnerTiers();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deletePartner(id) {
  const p = partnersList.find((x) => x.id === id);
  if (!p || !confirm(`حذف همکار «${p.store_name}» قطعی است؟`)) return;
  try {
    const res = await api(`/partners/admin/${id}`, { method: 'DELETE' });
    showToast(res.suspendedInstead ? 'به‌دلیل داشتن سفارش قبلی، حساب همکار برای حفظ سوابق معلق شد' : 'همکار حذف شد');
    await refreshPartners();
    await refreshPartnerTiers();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function refreshPartnerMatrix() {
  const wrap = document.getElementById('partnerMatrixWrap');
  if (wrap) wrap.innerHTML = '<p class="variant-empty" style="text-align:center;padding:24px">در حال بارگذاری لیست قیمت‌ها...</p>';
  try {
    const res = await api('/partners/admin/matrix');
    partnerMatrixData = {
      tiers: Array.isArray(res.tiers) ? res.tiers : [],
      products: Array.isArray(res.products) ? res.products : []
    };
    partnerMatrixDraft = new Map();
    renderPartnerMatrix();
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderPartnerMatrix() {
  const wrap = document.getElementById('partnerMatrixWrap');
  if (!wrap) return;
  const q = (document.getElementById('partnerMatrixSearch')?.value || '').trim().toLowerCase();
  const tiers = partnerMatrixData.tiers;
  if (!tiers.length) {
    wrap.innerHTML = '<p class="variant-empty" style="text-align:center;padding:24px">ابتدا حداقل یک سطح همکاری تعریف کنید.</p>';
    return;
  }
  const filtered = partnerMatrixData.products.filter((p) => {
    if (!q) return true;
    return [p.name, p.brand, p.sku, catNames[p.category] || p.category]
      .some((f) => String(f || '').toLowerCase().includes(q));
  });
  if (!filtered.length) {
    wrap.innerHTML = '<p class="variant-empty" style="text-align:center;padding:24px">محصولی با این جستجو پیدا نشد.</p>';
    return;
  }

  wrap.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>محصول</th>
          <th>قیمت عادی (تومان)</th>
          ${tiers.map((t) => `<th>${esc(t.name)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${filtered.map((p) => `
          <tr>
            <td style="min-width:210px">
              <b>${esc(p.name)}</b><br>
              <small style="color:var(--muted)">${esc(p.brand)}${p.sku ? ` · <span dir="ltr">${esc(p.sku)}</span>` : ''}</small>
            </td>
            <td style="white-space:nowrap"><b>${fa(p.price)}</b></td>
            ${tiers.map((t) => {
              const key = `${p.id}:${t.id}`;
              const val = partnerMatrixDraft.has(key)
                ? partnerMatrixDraft.get(key)
                : (p.prices && p.prices[t.id] !== undefined ? p.prices[t.id] : '');
              return `<td><input class="partner-matrix-inp" type="number" min="0" step="10000" data-mx-prod="${p.id}" data-mx-tier="${t.id}" value="${esc(val)}" placeholder="قیمت عادی"></td>`;
            }).join('')}
          </tr>`).join('')}
      </tbody>
    </table>`;

  wrap.querySelectorAll('.partner-matrix-inp').forEach((inp) => {
    inp.addEventListener('input', () => {
      const key = `${inp.dataset.mxProd}:${inp.dataset.mxTier}`;
      const raw = enDigits(inp.value).replace(/[,٬\s]/g, '').trim();
      partnerMatrixDraft.set(key, raw);
    });
  });
}

async function savePartnerMatrix() {
  const entries = [];
  if (partnerMatrixDraft.size) {
    for (const [key, val] of partnerMatrixDraft.entries()) {
      const [pid, tid] = key.split(':').map(Number);
      entries.push({
        product_id: pid,
        tier_id: tid,
        price: val === '' ? '' : Math.max(0, Math.round(Number(val) || 0))
      });
    }
  } else {
    document.querySelectorAll('#partnerMatrixWrap .partner-matrix-inp').forEach((inp) => {
      const raw = enDigits(inp.value).replace(/[,٬\s]/g, '').trim();
      entries.push({
        product_id: Number(inp.dataset.mxProd),
        tier_id: Number(inp.dataset.mxTier),
        price: raw === '' ? '' : Math.max(0, Math.round(Number(raw) || 0))
      });
    });
  }
  if (!entries.length) {
    showToast('تغییری برای ذخیره وجود ندارد', true);
    return;
  }
  const btn = document.getElementById('savePartnerMatrixBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await api('/partners/admin/prices/bulk', {
      method: 'PUT',
      body: JSON.stringify({ entries })
    });
    showToast(`قیمت‌های همکار ذخیره شد (${fa(res.updated || 0)} ثبت، ${fa(res.cleared || 0)} بازگشت به قیمت عادی)`);
    await refreshPartnerMatrix();
    await refreshPartnerTiers();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadProductPartnerPrices(productId) {
  const box = document.getElementById('fPartnerPrices');
  if (!box) return;
  box.innerHTML = '<div class="variant-empty" style="grid-column:1/-1">در حال بارگذاری سطوح همکاری...</div>';
  try {
    let rows = [];
    if (productId) {
      const res = await api(`/partners/admin/prices/${productId}`);
      rows = Array.isArray(res.items) ? res.items : [];
    } else {
      const res = await api('/partners/admin/tiers');
      const list = Array.isArray(res.items) ? res.items : [];
      rows = list.map((t) => ({ tier_id: t.id, tier_name: t.name, price: '' }));
    }
    if (!rows.length) {
      box.innerHTML = '<div class="variant-empty" style="grid-column:1/-1">هنوز سطح همکاری تعریف نشده است.</div>';
      return;
    }
    box.innerHTML = rows.map((r) => `
      <div class="field">
        <label>قیمت همکار ${esc(r.tier_name)} (تومان)</label>
        <input type="number" min="0" step="10000" dir="ltr" data-tier-id="${Number(r.tier_id)}" value="${r.price !== null && r.price !== undefined && r.price !== '' ? esc(r.price) : ''}" placeholder="خالی = قیمت عادی">
      </div>`).join('');
  } catch (err) {
    box.innerHTML = '<div class="variant-empty" style="grid-column:1/-1">خطا در دریافت قیمت‌های همکاری</div>';
  }
}



