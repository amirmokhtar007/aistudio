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
let ppProductId = null;
let ppQty = 1;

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
  return `<div class="card-img" data-room="${roomOf(p.category)}">${badge}${p.image ? `<img class="photo" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ''}</div>`;
}
function addButtonHtml(p) {
  return `<button type="button" class="add-btn" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart(${p.id},false)">${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد</span>`}</button>`;
}
const roomOf = (cat) => ({ gaming: 'gaming', student: 'student', engineering: 'eng' }[cat] || 'office');

function productCard(p, i) {
  return `<article class="card flip-card" data-id="${p.id}" data-room="${roomOf(p.category)}" style="animation-delay:${i * 0.07}s"><div class="flip">
    <div class="face front">${pictureHtml(p)}
      <div class="card-body">
        <h3><a href="/product/${p.id}">${esc(p.name)}</a></h3>
        ${priceHtml(p)}
        <div class="card-actions">${addButtonHtml(p)}<button type="button" class="detail-btn" onclick="flipCard(this)">${svgIcon('sliders', 'ui-ic ui-ic-sm')}<span>مشخصات</span></button></div>
      </div>
    </div>${cardBack(p, addButtonHtml(p))}</div></article>`;
}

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

function guessSpecLabel(raw) {
  const s = String(raw || '').trim();
  if (s.includes(':')) {
    const idx = s.indexOf(':');
    return { label: s.slice(0, idx).trim(), value: s.slice(idx + 1).trim() };
  }
  if (/رم|ram/i.test(s)) return { label: 'حافظه رم', value: s };
  if (/ssd|hdd|ترابایت|ذخیره|حافظه/i.test(s)) return { label: 'حافظه ذخیره‌سازی', value: s };
  if (/rtx|gtx|radeon|گرافیک/i.test(s)) return { label: 'پردازنده گرافیکی', value: s };
  if (/core|ryzen|m[1-4]|پردازنده|ultra/i.test(s)) return { label: 'پردازنده', value: s };
  if (/نمایشگر|اینچ|oled|2\.5k|4k|fhd|لمسی|refresh|hz/i.test(s)) return { label: 'صفحه‌نمایش', value: s };
  if (/وزن|کیلو|گرم/i.test(s)) return { label: 'وزن دستگاه', value: s };
  if (/بی‌صدا|باتری|شارژ/i.test(s)) return { label: 'طراحی و باتری', value: s };
  return { label: 'ویژگی', value: s };
}

function parseSpecRows(p) {
  return String(p.specs || '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
    .map(guessSpecLabel);
}

function getRelatedProducts(p, limit = 4) {
  const pRoom = roomOf(p.category);
  const pTokens = new Set(
    String(p.specs || '')
      .toLowerCase()
      .split(/[|,\s/]+/)
      .filter((t) => t.length >= 2)
  );
  return products
    .filter((x) => x.id !== p.id)
    .map((x) => {
      let score = 0;
      let reason = 'پیشنهاد فروشگاه';
      const sameCat = x.category === p.category;
      const sameRoom = roomOf(x.category) === pRoom;
      const sameBrand = String(x.brand || '').toLowerCase() === String(p.brand || '').toLowerCase();
      const ratio = p.price > 0 && x.price > 0 ? Math.min(x.price, p.price) / Math.max(x.price, p.price) : 0;

      if (sameCat) {
        score += 40;
        reason = `هم‌دسته · ${catMeta(x.category).label}`;
      } else if (sameRoom) {
        score += 26;
        reason = `مناسب ${catMeta(x.category).room}`;
      }
      if (sameBrand) {
        score += 18;
        if (!sameCat) reason = `از برند ${x.brand}`;
      }
      if (ratio >= 0.65) {
        score += Math.round(ratio * 20);
        if (!sameCat && !sameBrand && !sameRoom) reason = 'در همین بازه قیمتی';
      }
      const xTokens = String(x.specs || '')
        .toLowerCase()
        .split(/[|,\s/]+/)
        .filter((t) => t.length >= 2);
      let shared = 0;
      for (const t of xTokens) {
        if (pTokens.has(t)) shared++;
      }
      score += Math.min(shared * 4, 14);
      if (x.stock > 0) score += 10;
      score += Number(x.rate || 0);
      return { product: x, score, reason };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function getCartQty(id) {
  return cart[id] || 0;
}

function refreshProductPageCartUi(id) {
  const count = Object.keys(cart).reduce((s, k) => s + cart[k], 0);
  const badge = document.getElementById('ppCartCount');
  if (badge) badge.innerText = fa(count);

  const p = products.find((x) => x.id === id);
  const note = document.getElementById('ppInCartNote');
  if (!note || !p) return;
  const inCart = getCartQty(id);
  if (inCart > 0) {
    note.classList.remove('hidden');
    note.innerHTML = `${svgIcon('check', 'ui-ic ui-ic-xs')}<span>${fa(inCart)} عدد از این مدل در سبد خرید شماست.</span><button type="button" class="pp-inline-link" onclick="toggleCart(true)">مشاهده سبد</button>`;
  } else {
    note.classList.add('hidden');
    note.innerHTML = '';
  }
}

function changePpQty(delta) {
  const p = products.find((x) => x.id === ppProductId);
  if (!p || p.stock <= 0) return;
  const maxAdd = Math.max(1, p.stock - getCartQty(p.id));
  ppQty = Math.min(Math.max(1, ppQty + delta), maxAdd);
  const val = document.getElementById('ppQtyVal');
  if (val) val.innerText = fa(ppQty);
  const minus = document.getElementById('ppQtyMinus');
  const plus = document.getElementById('ppQtyPlus');
  if (minus) minus.disabled = ppQty <= 1;
  if (plus) plus.disabled = ppQty >= maxAdd;
}

function addPpToCart(openDrawer = false) {
  const p = products.find((x) => x.id === ppProductId);
  if (!p || p.stock <= 0) return;
  const current = getCartQty(p.id);
  if (current >= p.stock) {
    showToast('بیشتر از موجودی انبار نمی‌شود');
    return;
  }
  const addCount = Math.min(ppQty, p.stock - current);
  cart[p.id] = current + addCount;
  ppQty = 1;
  updateCart();
  const val = document.getElementById('ppQtyVal');
  if (val) val.innerText = fa(1);
  const minus = document.getElementById('ppQtyMinus');
  const plus = document.getElementById('ppQtyPlus');
  const maxAdd = Math.max(1, p.stock - getCartQty(p.id));
  if (minus) minus.disabled = true;
  if (plus) plus.disabled = maxAdd <= 1;
  showToast(addCount > 1 ? `${fa(addCount)} عدد به سبد خرید اضافه شد` : 'به سبد خرید اضافه شد');
  if (openDrawer) setTimeout(() => toggleCart(true), 220);
}

function goToCategoryFromProduct(cat) {
  history.replaceState(null, '', location.pathname + location.search);
  renderProductPage();
  const shop = document.getElementById('shop');
  if (shop && shop.classList.contains('open')) {
    shop.querySelector('[data-back]')?.click();
  }
  setCat(cat || 'all');
  setTimeout(() => {
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
  }, 100);
}

function relatedCardHtml(item) {
  const r = item.product;
  const off = r.old_price > r.price ? Math.round((1 - r.price / r.old_price) * 100) : 0;
  const tag = r.stock <= 0 ? '<span class="off pp-rel-off" style="background:#667085">ناموجود</span>' : off > 0 ? `<span class="off pp-rel-off">${fa(off)}٪ تخفیف</span>` : '';
  return `<article class="pp-rel-card" data-id="${r.id}" data-room="${roomOf(r.category)}">
    <div class="pp-rel-media" data-room="${roomOf(r.category)}">
      ${tag}
      ${r.image ? `<img class="photo" src="${esc(r.image)}" alt="${esc(r.name)}" loading="lazy" decoding="async">` : ''}
    </div>
    <div class="pp-rel-body">
      <div class="pp-rel-reason">${esc(item.reason)}</div>
      <h4><a href="/product/${r.id}">${esc(r.name)}</a></h4>
      <div class="pp-rel-meta">${esc(r.brand)} <span aria-hidden="true">·</span> ${svgIcon('star', 'ui-ic ui-ic-xs')}<span>${fa(r.rate)}</span></div>
      <div class="pp-rel-foot">
        <div class="pp-rel-price">
          ${r.old_price > r.price ? `<span class="old">${fa(r.old_price)}</span>` : ''}
          <span class="new">${fa(r.price)} <small>تومان</small></span>
        </div>
        <button type="button" class="pp-rel-add" ${r.stock <= 0 ? 'disabled' : ''} onclick="event.stopPropagation();addToCart(${r.id},false)" aria-label="افزودن ${esc(r.name)} به سبد">
          ${r.stock <= 0 ? 'ناموجود' : `${svgIcon('plus', 'ui-ic ui-ic-xs')}<span>افزودن</span>`}
        </button>
      </div>
    </div>
  </article>`;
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
    ppProductId = null;
    if (settings && settings.siteName) document.title = settings.siteName + ' | فروشگاه تخصصی لپ‌تاپ';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && metaDesc.dataset.homeDesc) metaDesc.setAttribute('content', metaDesc.dataset.homeDesc);
    const oldSchema = document.getElementById('dynamicProductSchema');
    if (oldSchema) oldSchema.remove();
    if (wasOpen && !shopOpen) document.documentElement.style.overflow = '';
    return;
  }

  const changedProduct = ppProductId !== p.id;
  if (changedProduct) {
    ppProductId = p.id;
    ppQty = 1;
  }
  const room = roomOf(p.category);
  const cm = catMeta(p.category);
  const specRows = parseSpecRows(p);
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const savings = p.old_price > p.price ? p.old_price - p.price : 0;
  const related = getRelatedProducts(p, 4);
  const inCart = getCartQty(p.id);
  const maxAdd = Math.max(1, p.stock - inCart);
  if (ppQty > maxAdd) ppQty = maxAdd;
  const cartCount = Object.keys(cart).reduce((s, k) => s + cart[k], 0);
  const code = 'LP-' + String(p.id).padStart(4, '0');
  const phone = (settings && settings.phone) || '۰۲۱-۹۱۰۰۰۰۰۰';
  const stockHtml = p.stock <= 0
    ? `<span class="pp-stock out">${svgIcon('x', 'ui-ic ui-ic-xs')}<span>ناموجود</span></span>`
    : p.stock <= 3
      ? `<span class="pp-stock low">${svgIcon('tag', 'ui-ic ui-ic-xs')}<span>موجود — تنها ${fa(p.stock)} عدد در انبار</span></span>`
      : `<span class="pp-stock in">${svgIcon('check', 'ui-ic ui-ic-xs')}<span>موجود در انبار (${fa(p.stock)} عدد)</span></span>`;

  document.documentElement.style.overflow = 'hidden';
  page.dataset.room = room;
  page.innerHTML = `
    <div class="pp-bar">
      <div class="pp-bar-inner">
        <button type="button" class="pp-btn" onclick="closeProduct()">${svgIcon('arrow-right', 'ui-ic ui-ic-sm')}<span>بازگشت</span></button>
        <div class="pp-crumb" aria-label="مسیر صفحه">
          <button type="button" onclick="goToCategoryFromProduct('all')">فروشگاه</button>
          <span aria-hidden="true">/</span>
          <button type="button" onclick="goToCategoryFromProduct('${esc(p.category)}')">${esc(cm.label)}</button>
          <span aria-hidden="true">/</span>
          <span class="pp-crumb-cur">${esc(p.brand)}</span>
        </div>
        <button type="button" class="pp-btn pp-cart-trigger" onclick="toggleCart(true)">
          ${svgIcon('bag', 'ui-ic ui-ic-sm')}
          <span>سبد خرید</span>
          <span class="pp-cart-badge" id="ppCartCount">${fa(cartCount)}</span>
        </button>
      </div>
    </div>

    <div class="pp-wrap">
      <div class="pp-hero">
        <div class="pp-gallery">
          <div class="pp-stage" data-room="${room}">
            ${p.stock <= 0 ? '<span class="off pp-tag" style="background:#667085">ناموجود</span>' : off > 0 ? `<span class="off pp-tag">${fa(off)}٪ تخفیف</span>` : ''}
            ${p.image ? `<img class="photo" src="${esc(p.image)}" alt="${esc(p.name)}">` : ''}
            <div class="pp-stage-scrim"></div>
            <div class="pp-stage-caption">
              <span class="pp-stage-room">${svgIcon(cm.icon, 'ui-ic ui-ic-sm')}<span>${esc(cm.room)}</span></span>
              <span class="pp-stage-code">${esc(code)}</span>
            </div>
          </div>
          ${specRows.length ? `
          <div class="pp-highlights" aria-label="ویژگی‌های کلیدی">
            ${specRows.slice(0, 4).map((r) => `
              <div class="pp-hl-item">
                <span class="pp-hl-k">${esc(r.label)}</span>
                <strong class="pp-hl-v">${esc(r.value)}</strong>
              </div>`).join('')}
          </div>` : ''}
        </div>

        <aside class="pp-buy" aria-label="خرید و مشخصات کلیدی محصول">
          <div class="pp-kicker">
            <span>${esc(p.brand)}</span>
            <span aria-hidden="true">·</span>
            <button type="button" class="pp-inline-link" onclick="goToCategoryFromProduct('${esc(p.category)}')">${esc(cm.label)}</button>
            <span aria-hidden="true">·</span>
            <span class="pp-rating-inline">${svgIcon('star', 'ui-ic ui-ic-xs')}<span>${fa(p.rate)} از ۵</span></span>
          </div>

          <h2 class="pp-title" tabindex="-1">${esc(p.name)}</h2>
          <p class="pp-desc">${esc(p.description || cm.fit)}</p>

          <div class="pp-status-row">${stockHtml}</div>

          <div class="pp-price-box">
            <div class="pp-price-line">
              <strong class="pp-price-now">${fa(p.price)} <span>تومان</span></strong>
              ${p.old_price > p.price ? `<span class="pp-price-old">${fa(p.old_price)} تومان</span>` : ''}
            </div>
            ${savings > 0 ? `<div class="pp-savings">سود شما از این خرید: ${fa(savings)} تومان (${fa(off)}٪)</div>` : ''}
          </div>

          <div class="pp-purchase-row">
            <div class="pp-qty" aria-label="انتخاب تعداد">
              <button type="button" id="ppQtyPlus" ${p.stock <= 0 || ppQty >= maxAdd ? 'disabled' : ''} onclick="changePpQty(1)" aria-label="افزایش تعداد">${svgIcon('plus', 'ui-ic ui-ic-xs')}</button>
              <span id="ppQtyVal">${fa(ppQty)}</span>
              <button type="button" id="ppQtyMinus" ${p.stock <= 0 || ppQty <= 1 ? 'disabled' : ''} onclick="changePpQty(-1)" aria-label="کاهش تعداد">${svgIcon('minus', 'ui-ic ui-ic-xs')}</button>
            </div>
            <button type="button" class="pp-add-primary" ${p.stock <= 0 ? 'disabled' : ''} onclick="addPpToCart(false)">
              ${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد خرید</span>`}
            </button>
          </div>

          <button type="button" class="pp-buy-now" ${p.stock <= 0 ? 'disabled' : ''} onclick="addPpToCart(true)">
            <span>خرید و ثبت سفارش</span>
            ${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}
          </button>

          <div id="ppInCartNote" class="pp-incart-note ${inCart > 0 ? '' : 'hidden'}">
            ${inCart > 0 ? `${svgIcon('check', 'ui-ic ui-ic-xs')}<span>${fa(inCart)} عدد از این مدل در سبد خرید شماست.</span><button type="button" class="pp-inline-link" onclick="toggleCart(true)">مشاهده سبد</button>` : ''}
          </div>

          <div class="pp-assurances">
            <div>${svgIcon('shield', 'ui-ic ui-ic-sm')}<span>گارانتی معتبر ۱۸ ماهه و تضمین اصالت</span></div>
            <div>${svgIcon('truck', 'ui-ic ui-ic-sm')}<span>ارسال سریع و ایمن به سراسر کشور</span></div>
            <div>${svgIcon('card', 'ui-ic ui-ic-sm')}<span>امکان پرداخت امن آنلاین و اقساطی</span></div>
            <div>${svgIcon('headset', 'ui-ic ui-ic-sm')}<span>مشاوره پیش از خرید: <a href="${phoneHref(phone)}" class="pp-inline-link" style="direction:ltr;display:inline-block">${esc(phone)}</a></span></div>
          </div>
        </aside>
      </div>

      <section class="pp-section pp-specs-grid" aria-label="مشخصات فنی">
        <div class="pp-specs-main">
          <div class="pp-section-head">
            <h3>مشخصات فنی</h3>
            <span class="pp-section-sub">کد محصول: ${esc(code)}</span>
          </div>
          <dl class="pp-spec-list">
            ${specRows.map((r) => `<div class="pp-spec-row"><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join('')}
            <div class="pp-spec-row"><dt>برند سازنده</dt><dd>${esc(p.brand)}</dd></div>
            <div class="pp-spec-row"><dt>کاربری پیشنهادی</dt><dd>${esc(cm.label)} (${esc(cm.room)})</dd></div>
            <div class="pp-spec-row"><dt>امتیاز کاربران</dt><dd>${fa(p.rate)} از ۵</dd></div>
            <div class="pp-spec-row"><dt>وضعیت موجودی</dt><dd>${p.stock > 0 ? `موجود (${fa(p.stock)} عدد)` : 'ناموجود'}</dd></div>
          </dl>
        </div>
        <div class="pp-fit-note">
          <div class="pp-section-head">
            <h3>این لپ‌تاپ برای چه کسانی مناسب است؟</h3>
          </div>
          <p>${esc(cm.fit)}</p>
          <p class="pp-fit-sub">${esc(p.description || '')}</p>
          <button type="button" class="pp-btn" onclick="goToCategoryFromProduct('${esc(p.category)}')">
            ${svgIcon(cm.icon, 'ui-ic ui-ic-sm')}
            <span>مشاهده همه مدل‌های ${esc(cm.label)}</span>
          </button>
        </div>
      </section>

      ${related.length ? `
      <section class="pp-section pp-related" aria-label="محصولات مرتبط و پیشنهادی">
        <div class="pp-section-head">
          <div>
            <h3>محصولات مرتبط و پیشنهادی</h3>
            <p class="pp-section-desc">انتخاب‌شده بر اساس کاربری، برند و بازه قیمتی نزدیک به این مدل.</p>
          </div>
          <button type="button" class="pp-inline-link pp-see-all" onclick="goToCategoryFromProduct('all')">
            <span>مشاهده همه محصولات</span>
            ${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}
          </button>
        </div>
        <div class="pp-rel-grid">
          ${related.map(relatedCardHtml).join('')}
        </div>
      </section>` : ''}
    </div>

    <div class="pp-mobile-bar" aria-label="نوار خرید سریع">
      <div class="pp-mobile-price">
        ${p.old_price > p.price ? `<span class="old">${fa(p.old_price)}</span>` : ''}
        <strong>${fa(p.price)} <small>تومان</small></strong>
      </div>
      <button type="button" class="pp-add-primary" ${p.stock <= 0 ? 'disabled' : ''} onclick="addPpToCart(false)">
        ${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد</span>`}
      </button>
    </div>`;

  const siteTitle = (settings && settings.siteName) || 'لپ تاپ خانه';
  document.title = `خرید ${p.name} | ${siteTitle}`;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', `${p.name} (${p.brand}) — ${p.description || cm.fit} قیمت ${fa(p.price)} تومان در ${siteTitle}.`);
  let schemaEl = document.getElementById('dynamicProductSchema');
  if (!schemaEl) {
    schemaEl = document.createElement('script');
    schemaEl.id = 'dynamicProductSchema';
    schemaEl.type = 'application/ld+json';
    document.head.appendChild(schemaEl);
  }
  schemaEl.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description || cm.fit,
    sku: code,
    brand: { '@type': 'Brand', name: p.brand },
    offers: {
      '@type': 'Offer',
      url: `${location.origin}/product/${p.id}`,
      priceCurrency: 'IRR',
      price: String(Math.round(Number(p.price || 0) * 10)),
      availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
    },
    aggregateRating: { '@type': 'AggregateRating', ratingValue: String(p.rate || 4.8), bestRating: '5', ratingCount: '12' }
  });

  if (!wasOpen || changedProduct) {
    page.scrollTop = 0;
    const h = page.querySelector('.pp-title');
    if (h) h.focus({ preventScroll: true });
  }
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
  try { localStorage.setItem('lk-cart', JSON.stringify(cart)); } catch (e) {}
  const ids = Object.keys(cart).filter((id) => cart[id] > 0);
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
  if (ppProductId !== null) refreshProductPageCartUi(ppProductId);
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
    const card = e.target.closest('.card[data-id], .pp-rel-card[data-id]');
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
  try {
    const savedCart = JSON.parse(localStorage.getItem('lk-cart') || '{}');
    if (savedCart && typeof savedCart === 'object') cart = savedCart;
  } catch (e) {}
  applySettingsToPage();
  initInteractions();
  const qCat = new URLSearchParams(location.search).get('cat');
  if (qCat && ['all', 'gaming', 'work', 'engineering', 'ultrabook', 'student'].includes(qCat)) {
    setCat(qCat);
    if (location.hash === '#products') {
      setTimeout(() => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' }), 150);
    }
  } else {
    render();
  }
  updateCart();
  window.houseRefresh?.();
  renderProductPage();
  window.houseSign?.(settings.siteName);
  if (location.hash === '#advice') {
    window.location.replace('/advice');
  }
}

boot();
