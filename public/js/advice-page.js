// public/js/advice-page.js
// اسکریپت سبک و مستقل برای صفحه‌ی /advice (بدون بارگذاری بوم خانه و کدهای اضافه)
const API = '/api';
const CART_KEY = 'lk-cart';

let products = [];
let settings = null;
let cart = {};
let toastTimer;

const fa = (n) => Number(n || 0).toLocaleString('fa-IR');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function svgIcon(name, cls = 'ui-ic') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
}

const roomOf = (cat) => ({ gaming: 'gaming', student: 'student', engineering: 'eng' }[cat] || 'office');

const CATEGORY_META = {
  gaming: { label: 'گیمینگ', icon: 'gamepad', room: 'اتاق گیمینگ', fit: 'مناسب بازی‌های سنگین، استریم و کارهای گرافیکی با نرخ فریم بالا و سیستم خنک‌کننده قوی.' },
  work: { label: 'اداری و حرفه‌ای', icon: 'briefcase', room: 'اتاق اداری', fit: 'مناسب کارهای مدیریتی، جلسات روزانه، جابه‌جایی آسان و دوام باتری بالا.' },
  engineering: { label: 'مهندسی و طراحی', icon: 'compass', room: 'اتاق مهندسی', fit: 'مناسب نرم‌افزارهای مهندسی، رندرینگ، برنامه‌نویسی سنگین و پردازش‌های چندرشته‌ای.' },
  ultrabook: { label: 'اولترابوک', icon: 'feather', room: 'اتاق اداری', fit: 'بدنه باریک و سبک برای همراهی همیشگی، مناسب کاربرانی که ظرافت و شارژدهی بالا می‌خواهند.' },
  student: { label: 'دانشجویی', icon: 'cap', room: 'اتاق دانشجویی', fit: 'تعادل عالی بین قیمت، سرعت و وزن کم برای کلاس، تحقیق، وب‌گردی و استفاده روزمره.' }
};

function catMeta(cat) {
  return CATEGORY_META[cat] || { label: cat || 'عمومی', icon: 'laptop', room: 'فروشگاه', fit: 'انتخابی مطمئن برای استفاده روزانه و حرفه‌ای با ضمانت اصالت کالا.' };
}

async function api(path, options = {}) {
  const res = await fetch(API + path, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطا در ارتباط با سرور');
  return data;
}

function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '{}');
    if (raw && typeof raw === 'object') cart = raw;
  } catch (e) {
    cart = {};
  }
}

function saveCart() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch (e) {}
}

function applyTheme(t, save = true) {
  document.documentElement.dataset.theme = t;
  const ic = document.getElementById('themeIcon');
  if (ic) {
    const use = ic.querySelector('use');
    if (use) use.setAttribute('href', t === 'dark' ? '#ic-sun' : '#ic-moon');
  }
  if (save) { try { localStorage.setItem('lk-theme', t); } catch (e) {} }
}

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

function showToast(m) {
  const t = document.getElementById('toast');
  if (m) {
    const span = t.querySelector('span');
    if (span) span.innerText = m;
    else t.innerText = m;
  }
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function applySettings() {
  if (!settings) return;
  const r = document.documentElement;
  r.style.setProperty('--green', settings.primaryColor || '#12b76a');
  r.style.setProperty('--blue', settings.accentColor || '#2563eb');
  r.style.setProperty('--radius', (settings.cardRadius || 22) + 'px');
  document.title = `مشاوره تخصصی خرید لپ‌تاپ | ${settings.siteName || 'لپ تاپ خانه'}`;
  document.querySelectorAll('.js-site-name').forEach((el) => (el.innerText = settings.siteName || 'لپ تاپ خانه'));
  document.querySelectorAll('.js-phone').forEach((el) => (el.innerText = settings.phone || ''));
  document.querySelectorAll('.js-email').forEach((el) => (el.innerText = settings.email || ''));
  document.querySelectorAll('.js-address').forEach((el) => (el.innerText = settings.address || ''));
  let saved = null;
  try { saved = localStorage.getItem('lk-theme'); } catch (e) {}
  applyTheme(saved || settings.defaultTheme || 'light', false);
}

function addToCart(id, open = true) {
  const p = products.find((x) => x.id === id);
  if (!p || p.stock <= 0) return;
  if ((cart[id] || 0) >= p.stock) { showToast('بیشتر از موجودی انبار نمی‌شود'); return; }
  cart[id] = (cart[id] || 0) + 1;
  updateCart();
  showToast('به سبد خرید اضافه شد');
  if (open) setTimeout(() => toggleCart(true), 240);
}

function changeQty(id, d) {
  const p = products.find((x) => x.id == id);
  if (d > 0 && p && cart[id] >= p.stock) { showToast('بیشتر از موجودی انبار نمی‌شود'); return; }
  cart[id] = (cart[id] || 0) + d;
  if (cart[id] <= 0) delete cart[id];
  updateCart();
}

function removeItem(id) {
  delete cart[id];
  updateCart();
}

function updateCart() {
  saveCart();
  const ids = Object.keys(cart).filter((id) => cart[id] > 0);
  let total = 0;
  let qtyTotal = 0;
  const itemsEl = document.getElementById('cartItems');
  const html = ids
    .map((id) => {
      const p = products.find((x) => x.id == id);
      if (!p) return '';
      total += p.price * cart[id];
      qtyTotal += cart[id];
      return `<div class="cart-item"><div><b>${esc(p.name)}</b><br><small>${fa(p.price)} تومان</small>
        <div class="qty"><button type="button" onclick="changeQty(${id},1)" aria-label="افزایش تعداد">${svgIcon('plus', 'ui-ic ui-ic-xs')}</button><span>${fa(cart[id])}</span><button type="button" onclick="changeQty(${id},-1)" aria-label="کاهش تعداد">${svgIcon('minus', 'ui-ic ui-ic-xs')}</button></div>
      </div><button type="button" class="del-btn" onclick="removeItem(${id})" aria-label="حذف از سبد">${svgIcon('trash', 'ui-ic ui-ic-sm')}</button></div>`;
    })
    .join('');

  document.getElementById('cartCount').innerText = fa(qtyTotal);
  itemsEl.innerHTML = html || '<p style="color:var(--muted)">سبد خرید شما خالی است.</p>';
  document.getElementById('cartTotal').innerText = fa(total) + ' تومان';
  document.getElementById('checkoutForm').classList.toggle('hidden', qtyTotal === 0);
  document.getElementById('checkoutBtn').style.display = qtyTotal === 0 ? 'none' : '';
}

function toggleCart(o) {
  document.getElementById('cartDrawer').classList.toggle('open', o);
  document.getElementById('overlay').style.display = o ? 'block' : 'none';
}

async function submitOrder() {
  const ids = Object.keys(cart).filter((id) => cart[id] > 0);
  if (!ids.length) return;
  const name = document.getElementById('checkoutName').value.trim();
  const phone = document.getElementById('checkoutPhone').value.trim();
  const address = (document.getElementById('checkoutAddress')?.value || '').trim();
  const postalCode = (document.getElementById('checkoutPostal')?.value || '').trim();
  const note = (document.getElementById('checkoutNote')?.value || '').trim();
  if (!name || !phone || !address || !postalCode) {
    showToast('نام، شماره تماس، آدرس و کد پستی ۱۰ رقمی را وارد کنید');
    return;
  }
  try {
    const items = ids.map((id) => ({ productId: Number(id), quantity: cart[id] }));
    const order = await api('/orders', {
      method: 'POST',
      body: JSON.stringify({ customer: { name, phone, address, postalCode, note }, items })
    });
    cart = {};
    updateCart();
    ['checkoutName', 'checkoutPhone', 'checkoutAddress', 'checkoutPostal', 'checkoutNote'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    toggleCart(false);
    products = await api('/products?onlyActive=1').catch(() => products);
    window.advisorRefresh?.();
    showToast(`سفارش ${order.order_number} ثبت شد — از صفحه پیگیری قابل مشاهده است`);
  } catch (err) {
    showToast(err.message || 'ثبت سفارش ناموفق بود');
  }
}

function openProduct(id) {
  window.location.href = `/#product-${id}`;
}

function setCat(cat) {
  const c = encodeURIComponent(cat || 'all');
  window.location.href = `/?cat=${c}#products`;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleCart(false);
});

async function bootAdvice() {
  loadCart();
  try {
    [settings, products] = await Promise.all([api('/settings'), api('/products?onlyActive=1')]);
  } catch (e) {
    showToast('ارتباط با سرور برقرار نشد');
    settings = { siteName: 'لپ تاپ خانه', primaryColor: '#12b76a', accentColor: '#2563eb', cardRadius: 22, defaultTheme: 'light' };
    products = [];
  }
  applySettings();
  updateCart();
  window.advisorRefresh?.();
}

bootAdvice();
