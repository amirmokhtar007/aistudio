// public/js/site.js
// سایت اصلی حالا داده‌ها (محصولات و تنظیمات) را از API سرور می‌گیرد،
// نه از آرایه‌های ثابت داخل کد. برای دیدن تغییرات پنل ادمین روی این صفحه،
// کافی است صفحه را رفرش کنید.

const API = '/api';

let products = [];
let settings = null;
let cart = {};
let currentFilter = 'all';
let toastTimer;

const fa = (n) => Number(n || 0).toLocaleString('fa-IR');

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطا در ارتباط با سرور');
  return data;
}

function svgIcon(name, cls = 'ui-ic') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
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
function toggleTheme() { applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); }
function openSearch() { document.getElementById('searchInput').focus(); }

function applySettingsToPage() {
  const s = settings;
  const r = document.documentElement;
  r.style.setProperty('--green', s.primaryColor);
  r.style.setProperty('--blue', s.accentColor);
  r.style.setProperty('--radius', (s.cardRadius || 22) + 'px');
  r.style.setProperty('--header-custom', s.headerBg || '#ffffff');
  document.title = s.siteName + ' | فروشگاه تخصصی لپ‌تاپ';
  document.querySelectorAll('.js-site-name').forEach((el) => (el.innerText = s.siteName));
  document.querySelectorAll('.js-phone').forEach((el) => (el.innerText = s.phone));
  document.querySelectorAll('.js-email').forEach((el) => (el.innerText = s.email));
  document.querySelectorAll('.js-address').forEach((el) => (el.innerText = s.address || ''));
  document.getElementById('heroBadgeText').innerText = s.heroBadge;
  document.getElementById('heroTitleA').innerText = s.heroTitleA;
  document.getElementById('heroTitleB').innerText = s.heroTitleB;
  document.getElementById('heroTitleC').innerText = s.heroTitleC;
  document.getElementById('heroText').innerText = s.heroText;
  const heroBtn1 = document.getElementById('heroBtn1');
  const heroBtn2 = document.getElementById('heroBtn2');
  if (heroBtn1) {
    heroBtn1.innerText = s.heroBtn1 || 'مشاهده محصولات';
    heroBtn1.style.display = s.showHeroBtn1 !== false && s.heroBtn1 ? '' : 'none';
  }
  if (heroBtn2) {
    heroBtn2.innerText = s.heroBtn2 || 'چرا ما؟';
    heroBtn2.style.display = s.showFeatures && s.heroBtn2 ? '' : 'none';
  }
  const statsRow = document.getElementById('statsRow');
  if (statsRow) statsRow.style.display = s.showStats ? '' : 'none';
  const sellBtn = document.getElementById('sellBtn');
  if (sellBtn) sellBtn.style.display = s.showSellButton ? '' : 'none';
  document.getElementById('brandsSection').style.display = s.showBrands ? '' : 'none';
  document.getElementById('featuresSection').style.display = s.showFeatures ? '' : 'none';

  let savedTheme = null;
  try { savedTheme = localStorage.getItem('lk-theme'); } catch (e) {}
  applyTheme(savedTheme || s.defaultTheme || 'light', false);
}

function setCat(c) {
  currentFilter = c;
  document.querySelectorAll('#filters button').forEach((b) => b.classList.toggle('active', b.dataset.filter === c));
  render();
}

const brands = ['Apple', 'ASUS', 'Lenovo', 'HP', 'Dell', 'MSI', 'Acer', 'Microsoft', 'Gigabyte', 'Razer'];

function render() {
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  const sort = document.getElementById('sortSelect').value;
  let list = products.filter(
    (p) =>
      (currentFilter === 'all' || p.category === currentFilter) &&
      (p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.specs.toLowerCase().includes(q))
  );
  if (sort === 'cheap') list.sort((a, b) => a.price - b.price);
  if (sort === 'expensive') list.sort((a, b) => b.price - a.price);
  if (sort === 'popular') list.sort((a, b) => b.rate - a.rate);

  document.getElementById('productGrid').innerHTML = list.map(productCard).join('');
  document.getElementById('emptyMsg').classList.toggle('hidden', list.length > 0);
}

function categoryColor(cat) {
  const map = {
    gaming: 'linear-gradient(135deg,#7f1d1d,#dc2626)',
    work: 'linear-gradient(135deg,#0f172a,#2563eb)',
    ultrabook: 'linear-gradient(135deg,#7c3aed,#ec4899)',
    student: 'linear-gradient(135deg,#0369a1,#38bdf8)',
    engineering: 'linear-gradient(135deg,#064e3b,#0891b2)'
  };
  return map[cat] || map.work;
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

// تنها قالب کارت محصول؛ صفحه‌ی اصلی و صفحه‌ی اتاق‌ها هر دو از همین استفاده می‌کنند
function priceHtml(p) {
  return `<div class="price-row"><div>${p.old_price > p.price ? `<div class="old">${fa(p.old_price)} تومان</div>` : ''}<div class="new">${fa(p.price)} تومان</div></div></div>`;
}
function pictureHtml(p) {
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const badge = p.stock <= 0 ? '<span class="off" style="background:#667085">ناموجود</span>' : off > 0 ? `<span class="off">${fa(off)}٪ تخفیف</span>` : '';
  return `<div class="card-img" data-room="${roomOf(p.category)}">${badge}${p.image ? `<img class="photo" src="${esc(p.image)}" alt="${esc(p.name)}">` : ''}</div>`;
}
function addButtonHtml(p) {
  return `<button type="button" class="add-btn" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart(${p.id},false)">${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد</span>`}</button>`;
}
const roomOf = (cat) => ({ gaming: 'gaming', student: 'student', engineering: 'eng' }[cat] || 'office');

function productCard(p, i) {
  return `<article class="card flip-card" data-id="${p.id}" data-room="${roomOf(p.category)}" style="animation-delay:${i * 0.07}s"><div class="flip">
    <div class="face front">${pictureHtml(p)}
      <div class="card-body">
        <h3><a href="#product-${p.id}">${esc(p.name)}</a></h3>
        ${priceHtml(p)}
        <div class="card-actions">${addButtonHtml(p)}<button type="button" class="detail-btn" onclick="flipCard(this)">${svgIcon('sliders', 'ui-ic ui-ic-sm')}<span>مشخصات</span></button></div>
      </div>
    </div>${cardBack(p, addButtonHtml(p))}</div></article>`;
}

// صفحه‌ی اختصاصی هر محصول با آدرس #product-شناسه
function renderProductPage() {
  const page = document.getElementById('productPage');
  const m = location.hash.match(/^#product-(\d+)$/);
  const p = m && products.find((x) => x.id === Number(m[1]));
  const wasOpen = page.classList.contains('open');
  page.classList.toggle('open', !!p);
  const shopOpen = document.getElementById('shop').classList.contains('open');
  if (!p) {
    if (wasOpen && !shopOpen) document.documentElement.style.overflow = '';
    return;
  }
  document.documentElement.style.overflow = 'hidden';
  const specs = String(p.specs || '').split('|').map((x) => x.trim()).filter(Boolean);
  page.innerHTML = `<div class="pp-bar"><button type="button" class="pp-btn" onclick="closeProduct()">${svgIcon('arrow-right', 'ui-ic ui-ic-sm')}<span>برگشت</span></button>
      <button type="button" class="pp-btn" onclick="toggleCart(true)">${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>سبد خرید</span></button></div>
    <div class="pp-body">
      <div class="pp-pic">${pictureHtml(p)}</div>
      <div class="pp-info">
        <h2 tabindex="-1">${esc(p.name)}</h2>
        <div class="rate">${svgIcon('star', 'ui-ic')}<span>${fa(p.rate)} از ۵</span></div>
        <p>${esc(p.description)}</p>
        <h3>مشخصات</h3>
        <ul>${specs.map((x) => `<li>${esc(x)}</li>`).join('')}<li>برند: ${esc(p.brand)}</li><li>وضعیت: ${p.stock > 0 ? 'موجود' : 'ناموجود'}</li></ul>
        ${priceHtml(p)}
        ${addButtonHtml(p)}
      </div>
    </div>`;
  if (!wasOpen) { page.scrollTop = 0; page.querySelector('h2').focus({ preventScroll: true }); }
}
function openProduct(id) {
  history.pushState({ product: id }, '', '#product-' + id);
  renderProductPage();
}
function closeProduct() {
  if (history.state && history.state.product) return history.back();
  history.replaceState(null, '', location.pathname + location.search);
  renderProductPage();
}

// پشت کارت: مشخصات کالا
function cardBack(p, addButton) {
  const rows = String(p.specs || '').split('|').map((x) => x.trim()).filter(Boolean);
  return `<div class="face back" inert>
    <h3>${esc(p.name)}</h3>
    <ul>${rows.map((x) => `<li>${esc(x)}</li>`).join('')}<li>برند: ${esc(p.brand)}</li></ul>
    <p>${esc(p.description)}</p>
    <div class="back-actions">${addButton}<button type="button" class="flip-back" onclick="flipCard(this)">${svgIcon('rotate', 'ui-ic ui-ic-sm')}<span>برگشت</span></button></div>
  </div>`;
}
function flipCard(btn) {
  const card = btn.closest('.flip-card');
  const flipped = card.classList.toggle('flipped');
  card.querySelector('.front').inert = flipped;
  card.querySelector('.back').inert = !flipped;
  card.querySelector(flipped ? '.back .flip-back' : '.front [onclick^="flipCard"]').focus({ preventScroll: true });
}

function addToCart(id, open = true) {
  const product = products.find((p) => p.id === id);
  if (!product || product.stock <= 0) return;
  if ((cart[id] || 0) >= product.stock) { showToast('بیشتر از موجودی انبار نمی‌شود'); return; }
  cart[id] = (cart[id] || 0) + 1;
  updateCart();
  showToast('به سبد خرید اضافه شد');
  if (open) setTimeout(() => toggleCart(true), 320);
}
function changeQty(id, d) {
  const p = products.find((x) => x.id == id);
  if (d > 0 && p && cart[id] >= p.stock) { showToast('بیشتر از موجودی انبار نمی‌شود'); return; }
  cart[id] += d;
  if (cart[id] <= 0) delete cart[id];
  updateCart();
}
function removeItem(id) { delete cart[id]; updateCart(); }

function updateCart() {
  const ids = Object.keys(cart);
  let total = 0;
  document.getElementById('cartCount').innerText = fa(ids.reduce((s, id) => s + cart[id], 0));
  document.getElementById('cartItems').innerHTML = ids.length
    ? ids
        .map((id) => {
          const p = products.find((x) => x.id == id);
          if (!p) return '';
          total += p.price * cart[id];
          return `<div class="cart-item"><div><b>${esc(p.name)}</b><br><small>${fa(p.price)} تومان</small>
            <div class="qty"><button type="button" onclick="changeQty(${id},1)" aria-label="افزایش تعداد">${svgIcon('plus', 'ui-ic ui-ic-xs')}</button><span>${fa(cart[id])}</span><button type="button" onclick="changeQty(${id},-1)" aria-label="کاهش تعداد">${svgIcon('minus', 'ui-ic ui-ic-xs')}</button></div>
          </div><button type="button" class="del-btn" onclick="removeItem(${id})" aria-label="حذف از سبد">${svgIcon('trash', 'ui-ic ui-ic-sm')}</button></div>`;
        })
        .join('')
    : '<p style="color:var(--muted)">سبد خرید شما خالی است.</p>';
  document.getElementById('cartTotal').innerText = fa(total) + ' تومان';
  document.getElementById('checkoutForm').classList.toggle('hidden', ids.length === 0);
  document.getElementById('checkoutBtn').style.display = ids.length === 0 ? 'none' : '';
}

function toggleCart(o) {
  document.getElementById('cartDrawer').classList.toggle('open', o);
  document.getElementById('overlay').style.display = o ? 'block' : 'none';
}

async function submitOrder() {
  const ids = Object.keys(cart);
  if (!ids.length) return;
  const name = document.getElementById('checkoutName').value.trim();
  const phone = document.getElementById('checkoutPhone').value.trim();
  if (!name || !phone) {
    showToast('نام و شماره تماس را وارد کنید');
    return;
  }
  try {
    const items = ids.map((id) => ({ productId: Number(id), quantity: cart[id] }));
    const order = await api('/orders', { method: 'POST', body: JSON.stringify({ customer: { name, phone }, items }) });
    cart = {};
    updateCart();
    document.getElementById('checkoutName').value = '';
    document.getElementById('checkoutPhone').value = '';
    toggleCart(false);
    products = await api('/products?onlyActive=1').catch(() => products);
    render();
    window.houseRefresh?.();
    renderProductPage();
    showToast(`سفارش ${order.order_number} ثبت شد — به‌زودی با شما تماس می‌گیریم`);
  } catch (err) {
    showToast(err.message || 'ثبت سفارش ناموفق بود');
  }
}

function closeModal() {
  document.getElementById('modal').classList.remove('open');
  if (!document.getElementById('cartDrawer').classList.contains('open')) document.getElementById('overlay').style.display = 'none';
}

function phoneHref(v) {
  const d = String(v || '')
    .replace(/[۰-۹]/g, (x) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(x))
    .replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x))
    .replace(/[^\d+]/g, '');
  return d ? 'tel:' + d : '#support';
}
// دکمه‌ی «فروش لپ‌تاپ» هدر (quickbar) — از تنظیمات پنل قابل نمایش/مخفی شدن است
function openSellModal() {
  const phone = (settings && settings.phone) || '۰۲۱-۹۱۰۰۰۰۰۰';
  document.getElementById('modalContent').innerHTML = `
    <h2>${svgIcon('laptop', 'ui-ic ui-ic-lg')}<span>لپ‌تاپ خودت را بفروش</span></h2>
    <p>لپ‌تاپ فعلی‌ات را به ما بفروش یا معاوضه کن؛ کارشناسان ما قیمت را رایگان اعلام می‌کنند.</p>
    <p style="margin-top:16px">تماس مستقیم: <a class="modal-phone-btn" href="${phoneHref(phone)}">${svgIcon('phone', 'ui-ic ui-ic-sm')}<span>${esc(phone)}</span></a></p>`;
  document.getElementById('modal').classList.add('open');
  document.getElementById('overlay').style.display = 'block';
}
function filterByBrand(b) {
  document.getElementById('searchInput').value = b;
  currentFilter = 'all';
  document.querySelectorAll('#filters button').forEach((x) => x.classList.toggle('active', x.dataset.filter === 'all'));
  render();
  document.getElementById('products').scrollIntoView({ behavior: 'smooth' });
}

function initInteractions() {
  document.getElementById('brandTrack').innerHTML = [...brands, ...brands]
    .map((b) => `<button class="brand-chip" onclick="filterByBrand('${b}')">${b}</button>`)
    .join('');
  document.getElementById('filters').addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') setCat(e.target.dataset.filter); });
  document.getElementById('searchInput').addEventListener('input', render);
  document.getElementById('sortSelect').addEventListener('change', render);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const drawerOpen = document.getElementById('cartDrawer').classList.contains('open');
    closeModal();
    toggleCart(false);
    if (!drawerOpen && document.getElementById('productPage').classList.contains('open')) closeProduct();
  });
  // کلیک روی هر جای کارت صفحه‌ی محصول را باز می‌کند؛ دکمه‌ها کار خودشان را می‌کنند
  document.addEventListener('click', (e) => {
    const card = e.target.closest('.card[data-id]');
    if (!card || e.target.closest('button') || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    openProduct(Number(card.dataset.id));
  });
  window.addEventListener('popstate', renderProductPage);

  const ro = new IntersectionObserver(
    (es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('visible'); ro.unobserve(en.target); } }),
    { threshold: 0.12 }
  );
  document.querySelectorAll('.reveal').forEach((el) => ro.observe(el));

  window.addEventListener('scroll', () => document.getElementById('backTop').classList.toggle('show', scrollY > 600), { passive: true });
}

async function boot() {
  try {
    [settings, products] = await Promise.all([api('/settings'), api('/products?onlyActive=1')]);
  } catch (err) {
    showToast('ارتباط با سرور برقرار نشد');
    settings = {
      siteName: 'لپ تاپ خانه', heroBadge: '', heroTitleA: '', heroTitleB: '', heroTitleC: '',
      heroText: '', heroBtn1: 'مشاهده محصولات', heroBtn2: 'چرا ما؟', phone: '', email: '',
      primaryColor: '#12b76a', accentColor: '#2563eb', headerBg: '#ffffff', cardRadius: 22,
      defaultTheme: 'light', showBrands: true, showFeatures: true, showStats: true, showSellButton: true, showHeroBtn1: true
    };
    products = [];
  }
  applySettingsToPage();
  initInteractions();
  render();
  updateCart();
  window.houseRefresh?.();
  renderProductPage();
  window.houseSign?.(settings.siteName);
}

boot();
