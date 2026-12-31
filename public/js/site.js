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
const COMPARE_KEY = 'lk-compare';
const MAX_COMPARE = 3;
let compareIds = [];
let compareOnlyDiff = false;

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
  document.title = s.seoTitle || (s.siteName + ' | فروشگاه تخصصی لپ‌تاپ');
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && s.seoDescription) {
    metaDesc.setAttribute('content', s.seoDescription);
    metaDesc.dataset.homeDesc = s.seoDescription;
  }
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
  const stockFilterBtn = document.getElementById('filterInStock');
  if (stockFilterBtn) {
    stockFilterBtn.style.display = s.showInStockFilter ? '' : 'none';
    if (!s.showInStockFilter) stockFilterBtn.setAttribute('aria-pressed', 'false');
  }

  let savedTheme = null;
  try { savedTheme = localStorage.getItem('lk-theme'); } catch (e) {}
  applyTheme(savedTheme || s.defaultTheme || 'light', false);
}

const DEFAULT_HOUSE_ROOMS = [
  { k: 'game', t: 'گیمینگ', cats: ['gaming'], icon: 'gamepad' },
  { k: 'study', t: 'دانشجویی', cats: ['student'], icon: 'cap' },
  { k: 'office', t: 'اداری', cats: ['work', 'ultrabook'], icon: 'briefcase' },
  { k: 'eng', t: 'مهندسی', cats: ['engineering'], icon: 'compass' }
];
function getHouseRooms() {
  return Array.isArray(window.houseRooms) && window.houseRooms.length ? window.houseRooms : DEFAULT_HOUSE_ROOMS;
}
function normalizeCatFilter(c) {
  if (!c || c === 'all') return 'all';
  const rooms = getHouseRooms();
  if (rooms.some((r) => r.k === c)) return c;
  const owner = rooms.find((r) => r.cats.includes(c));
  return owner ? owner.k : 'all';
}
function renderCategoryFilters() {
  const el = document.getElementById('filters');
  if (!el) return;
  const rooms = getHouseRooms();
  const activeKey = normalizeCatFilter(currentFilter);
  el.innerHTML = `<button type="button" class="${activeKey === 'all' ? 'active' : ''}" data-filter="all">${svgIcon('grid', 'ui-ic')}همه</button>` +
    rooms.map((r) => `<button type="button" class="${activeKey === r.k ? 'active' : ''}" data-filter="${esc(r.k)}">${svgIcon(r.icon || 'laptop', 'ui-ic')}${esc(r.t)}</button>`).join('');
}
window.syncCategoryFilters = renderCategoryFilters;

function setCat(c) {
  currentFilter = normalizeCatFilter(c);
  document.querySelectorAll('#filters button').forEach((b) => b.classList.toggle('active', b.dataset.filter === currentFilter));
  render();
}

const brands = ['Apple', 'ASUS', 'Lenovo', 'HP', 'Dell', 'MSI', 'Acer', 'Microsoft', 'Gigabyte', 'Razer'];

function formatStorageFa(gb) {
  const n = Number(gb || 0);
  if (!n) return '';
  if (n >= 1024 && n % 1024 === 0) return `${fa(n / 1024)} ترابایت SSD`;
  return `${fa(n)} گیگ SSD`;
}

function getStructuredSpecRows(p) {
  const rows = [];
  if (p.cpu) rows.push({ label: 'پردازنده', value: p.cpu });
  if (p.gpu) rows.push({ label: 'کارت گرافیک', value: p.gpu });
  if (Number(p.ram_gb) > 0) rows.push({ label: 'حافظه رم', value: `${fa(p.ram_gb)} گیگابایت` });
  if (Number(p.storage_gb) > 0) rows.push({ label: 'حافظه ذخیره‌سازی', value: formatStorageFa(p.storage_gb) });
  if (p.display) rows.push({ label: 'صفحه‌نمایش', value: p.display });
  if (Number(p.weight_kg) > 0) rows.push({ label: 'وزن دستگاه', value: `${fa(p.weight_kg)} کیلوگرم` });
  return rows;
}

function cardSpecLine(p) {
  const parts = [];
  if (p.cpu) parts.push(p.cpu.replace(/^Intel\s+/i, '').replace(/^AMD\s+/i, ''));
  if (Number(p.ram_gb) > 0) parts.push(`${fa(p.ram_gb)}GB`);
  if (Number(p.storage_gb) > 0) parts.push(Number(p.storage_gb) >= 1024 && Number(p.storage_gb) % 1024 === 0 ? `${fa(Number(p.storage_gb) / 1024)}TB` : `${fa(p.storage_gb)}GB`);
  if (p.dedicated_gpu && p.gpu) parts.push(p.gpu.replace(/^NVIDIA\s+/i, ''));
  else if (Number(p.weight_kg) > 0) parts.push(`${fa(p.weight_kg)} کیلو`);
  if (parts.length) return parts.join(' · ');
  return String(p.specs || '').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 3).join(' · ');
}

function populateBrandFilter() {
  const sel = document.getElementById('filterBrand');
  if (!sel) return;
  const prev = sel.value || 'all';
  const list = [...new Set(products.map((p) => String(p.brand || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  sel.innerHTML = `<option value="all">همه برندها</option>` + list.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
  if (list.includes(prev)) sel.value = prev;
}

function getAdvancedFilterState() {
  const val = (id) => document.getElementById(id)?.value || '';
  const stockBtn = document.getElementById('filterInStock');
  return {
    brand: val('filterBrand') || 'all',
    ramMin: Number(val('filterRam')) || 0,
    gpu: val('filterGpu') || 'all',
    storageMin: Number(val('filterStorage')) || 0,
    maxWeight: Number(val('filterWeight')) || 0,
    maxPrice: Number(val('filterPrice')) || 0,
    inStock: !!(settings && settings.showInStockFilter && stockBtn && stockBtn.getAttribute('aria-pressed') === 'true')
  };
}

function clearAllFilters() {
  const reset = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  reset('searchInput', '');
  reset('filterBrand', 'all');
  reset('filterRam', '0');
  reset('filterGpu', 'all');
  reset('filterStorage', '0');
  reset('filterWeight', '0');
  reset('filterPrice', '0');
  const stockBtn = document.getElementById('filterInStock');
  if (stockBtn) stockBtn.setAttribute('aria-pressed', 'false');
  currentFilter = 'all';
  document.querySelectorAll('#filters button').forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
  render();
}

function render() {
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  const sort = document.getElementById('sortSelect').value;
  const f = getAdvancedFilterState();

  let list = products.filter((p) => {
    if (currentFilter !== 'all') {
      const room = getHouseRooms().find((r) => r.k === currentFilter);
      if (room ? !room.cats.includes(p.category) : p.category !== currentFilter) return false;
    }
    if (f.brand !== 'all' && String(p.brand || '').toLowerCase() !== f.brand.toLowerCase()) return false;
    if (f.ramMin > 0 && Number(p.ram_gb || 0) < f.ramMin) return false;
    if (f.storageMin > 0 && Number(p.storage_gb || 0) < f.storageMin) return false;
    if (f.gpu === 'dedicated' && !Number(p.dedicated_gpu)) return false;
    if (f.gpu === 'integrated' && Number(p.dedicated_gpu)) return false;
    if (f.maxWeight > 0 && (Number(p.weight_kg || 0) <= 0 || Number(p.weight_kg) > f.maxWeight)) return false;
    if (f.maxPrice > 0 && Number(p.price || 0) > f.maxPrice) return false;
    if (f.inStock && Number(p.stock || 0) <= 0) return false;
    if (q) {
      const hay = `${p.name || ''} ${p.brand || ''} ${p.specs || ''} ${p.cpu || ''} ${p.gpu || ''} ${p.display || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sort === 'cheap') list.sort((a, b) => a.price - b.price);
  if (sort === 'expensive') list.sort((a, b) => b.price - a.price);
  if (sort === 'popular') list.sort((a, b) => b.rate - a.rate);

  const hasActiveFilter = currentFilter !== 'all' || q !== '' || f.brand !== 'all' || f.ramMin > 0 || f.gpu !== 'all' || f.storageMin > 0 || f.maxWeight > 0 || f.maxPrice > 0 || f.inStock;
  const clearBtn = document.getElementById('clearFiltersBtn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !hasActiveFilter);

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
  const isCmp = compareIds.includes(p.id);
  const cmpBtn = `<button type="button" class="card-compare-btn ${isCmp ? 'active' : ''}" data-compare-id="${p.id}" aria-pressed="${isCmp}" onclick="event.stopPropagation();toggleCompare(${p.id})" title="مقایسه کنار هم">${svgIcon(isCmp ? 'check' : 'compare', 'ui-ic')}<span>${isCmp ? 'در مقایسه' : 'مقایسه'}</span></button>`;
  return `<div class="card-img" data-room="${roomOf(p.category)}">${badge}${cmpBtn}${p.image ? `<img class="photo" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ''}</div>`;
}
function addButtonHtml(p) {
  return `<button type="button" class="add-btn" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart(${p.id},false)">${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد</span>`}</button>`;
}
const roomOf = (cat) => ({ gaming: 'gaming', student: 'student', engineering: 'eng' }[cat] || 'office');

function productCard(p, i) {
  const specSummary = cardSpecLine(p);
  return `<article class="card flip-card" data-id="${p.id}" data-room="${roomOf(p.category)}" style="animation-delay:${i * 0.07}s"><div class="flip">
    <div class="face front">${pictureHtml(p)}
      <div class="card-body">
        <h3><a href="/product/${p.id}">${esc(p.name)}</a></h3>
        ${specSummary ? `<p class="card-spec-line">${esc(specSummary)}</p>` : ''}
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
  const structured = getStructuredSpecRows(p);
  if (structured.length) return structured;
  return String(p.specs || '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
    .map(guessSpecLabel);
}

function getRelatedProducts(p, limit = 4) {
  const pRoom = roomOf(p.category);
  const pTokens = new Set(
    `${p.cpu || ''} ${p.gpu || ''} ${p.display || ''} ${p.specs || ''}`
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
      const sameGpuType = Boolean(Number(x.dedicated_gpu)) === Boolean(Number(p.dedicated_gpu));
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
      if (sameGpuType) score += 8;
      if (Number(p.ram_gb) > 0 && Number(x.ram_gb) === Number(p.ram_gb)) score += 6;
      if (ratio >= 0.65) {
        score += Math.round(ratio * 20);
        if (!sameCat && !sameBrand && !sameRoom) reason = 'در همین بازه قیمتی';
      }
      const xTokens = `${x.cpu || ''} ${x.gpu || ''} ${x.display || ''} ${x.specs || ''}`
        .toLowerCase()
        .split(/[|,\s/]+/)
        .filter((t) => t.length >= 2);
      let shared = 0;
      for (const t of xTokens) {
        if (pTokens.has(t)) shared++;
      }
      score += Math.min(shared * 3, 12);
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
    if (settings) document.title = settings.seoTitle || (settings.siteName ? settings.siteName + ' | فروشگاه تخصصی لپ‌تاپ' : document.title);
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

          <button type="button" class="pp-compare-btn ${compareIds.includes(p.id) ? 'active' : ''}" data-compare-id="${p.id}" aria-pressed="${compareIds.includes(p.id)}" onclick="toggleCompare(${p.id})">
            ${svgIcon(compareIds.includes(p.id) ? 'check' : 'compare', 'ui-ic ui-ic-sm')}
            <span>${compareIds.includes(p.id) ? 'اضافه‌شده به لیست مقایسه' : 'افزودن به مقایسه کنار هم'}</span>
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

      <section class="pp-section" id="ppReviews" aria-label="نظرات کاربران">
        <div class="pp-section-head">
          <div>
            <h3>نظرات و امتیاز کاربران</h3>
            <p class="pp-section-desc" id="rvSummaryMeta">در حال بارگذاری نظرات…</p>
          </div>
        </div>
        <div class="rv-grid">
          <div id="rvListWrap" class="rv-list">
            <div class="rv-empty">در حال دریافت نظرات…</div>
          </div>
          <form class="rv-form" id="rvForm" onsubmit="submitProductReview(event, ${p.id})">
            <h4>ثبت نظر برای این محصول</h4>
            <div>
              <label for="rvAuthor">نام شما</label>
              <input id="rvAuthor" type="text" maxlength="60" placeholder="مثلاً مریم احمدی" required>
            </div>
            <div>
              <label>امتیاز شما</label>
              <div class="rv-star-picker" role="radiogroup" aria-label="انتخاب امتیاز از ۱ تا ۵">
                ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${n <= 5 ? 'on' : ''}" onclick="setReviewStar(${n})" aria-label="${fa(n)} ستاره" aria-pressed="${n <= 5 ? 'true' : 'false'}">★</button>`).join('')}
              </div>
            </div>
            <div>
              <label for="rvComment">متن نظر</label>
              <textarea id="rvComment" rows="3" maxlength="1000" placeholder="تجربه خودتان درباره کیفیت، سرعت یا باتری را بنویسید…" required></textarea>
            </div>
            <button type="submit" class="btn primary full" id="rvSubmitBtn">ثبت نظر</button>
            <p class="rv-msg hidden" id="rvMsg" role="status"></p>
          </form>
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
  const productSchema = {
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
    }
  };
  schemaEl.textContent = JSON.stringify(productSchema);
  rvRating = 5;
  loadProductReviews(p.id, productSchema);

  if (!wasOpen || changedProduct) {
    page.scrollTop = 0;
    const h = page.querySelector('.pp-title');
    if (h) h.focus({ preventScroll: true });
  }
}

let rvRating = 5;
function rvStarsText(n) {
  const r = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}
function fmtReviewDate(v) {
  if (!v) return '';
  const s = String(v).trim().replace(' ', 'T');
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
}
function setReviewStar(n) {
  rvRating = Math.max(1, Math.min(5, Number(n) || 5));
  document.querySelectorAll('.rv-star-picker button').forEach((btn) => {
    const on = Number(btn.dataset.star) <= rvRating;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
async function loadProductReviews(productId, baseSchema) {
  const wrap = document.getElementById('rvListWrap');
  const meta = document.getElementById('rvSummaryMeta');
  if (!wrap || !meta) return;
  try {
    const data = await api(`/reviews?productId=${encodeURIComponent(productId)}`);
    if (ppProductId !== productId) return;
    const items = Array.isArray(data.items) ? data.items : [];
    const count = Number(data.count || items.length);
    const avg = Number(data.average || 0);
    meta.textContent = count > 0
      ? `میانگین ${fa(avg)} از ۵ بر اساس ${fa(count)} نظر تاییدشده`
      : 'هنوز نظری ثبت نشده است؛ اولین نفری باشید که دیدگاهتان را می‌نویسید.';
    wrap.innerHTML = items.length
      ? items.map((r) => `
          <article class="rv-item">
            <div class="rv-item-head">
              <strong>${esc(r.author_name)}</strong>
              <span class="rv-stars" aria-label="${fa(r.rating)} از ۵">${rvStarsText(r.rating)}</span>
            </div>
            <p>${esc(r.comment)}</p>
            ${r.created_at ? `<small>${esc(fmtReviewDate(r.created_at))}</small>` : ''}
          </article>`).join('')
      : '<div class="rv-empty">هنوز نظر تاییدشده‌ای برای این محصول ثبت نشده است.</div>';
    if (baseSchema && count > 0) {
      const schemaEl = document.getElementById('dynamicProductSchema');
      if (schemaEl) {
        schemaEl.textContent = JSON.stringify({
          ...baseSchema,
          aggregateRating: { '@type': 'AggregateRating', ratingValue: String(avg), bestRating: '5', ratingCount: String(count) }
        });
      }
    }
  } catch (err) {
    if (ppProductId !== productId) return;
    meta.textContent = 'دریافت نظرات انجام نشد.';
    wrap.innerHTML = '<div class="rv-empty">خطا در بارگذاری نظرات. کمی بعد دوباره تلاش کنید.</div>';
  }
}
async function submitProductReview(e, productId) {
  e.preventDefault();
  const authorEl = document.getElementById('rvAuthor');
  const commentEl = document.getElementById('rvComment');
  const msgEl = document.getElementById('rvMsg');
  const btn = document.getElementById('rvSubmitBtn');
  if (!authorEl || !commentEl || !msgEl) return;
  const authorName = authorEl.value.trim();
  const comment = commentEl.value.trim();
  const showMsg = (txt, isErr = false) => {
    msgEl.textContent = txt;
    msgEl.classList.toggle('err', isErr);
    msgEl.classList.remove('hidden');
  };
  if (authorName.length < 2) { showMsg('نام باید حداقل ۲ کاراکتر باشد.', true); return; }
  if (comment.length < 5) { showMsg('متن نظر باید حداقل ۵ کاراکتر باشد.', true); return; }
  if (btn) btn.disabled = true;
  try {
    const res = await api('/reviews', {
      method: 'POST',
      body: JSON.stringify({ productId: Number(productId), authorName, rating: rvRating, comment })
    });
    authorEl.value = '';
    commentEl.value = '';
    setReviewStar(5);
    showMsg(res.message || 'نظر شما ثبت شد و پس از تایید مدیر نمایش داده می‌شود.');
  } catch (err) {
    showMsg(err.message || 'ثبت نظر ناموفق بود.', true);
  } finally {
    if (btn) btn.disabled = false;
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
  const rows = parseSpecRows(p);
  return `<div class="face back" inert>
    <h3>${esc(p.name)}</h3>
    <ul>${rows.map((r) => `<li><strong>${esc(r.label)}:</strong> ${esc(r.value)}</li>`).join('')}<li><strong>برند:</strong> ${esc(p.brand)}</li></ul>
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
  const val = (id) => (document.getElementById(id)?.value || '').trim();
  const name = val('checkoutName');
  const phone = val('checkoutPhone');
  const address = val('checkoutAddress');
  const postalCode = val('checkoutPostal')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/\D/g, '');
  const note = val('checkoutNote');
  if (!name || !phone) {
    showToast('نام و شماره تماس را وارد کنید');
    return;
  }
  if (address.length < 8) {
    showToast('آدرس کامل پستی (حداقل ۸ کاراکتر) را وارد کنید');
    return;
  }
  if (!/^\d{10}$/.test(postalCode)) {
    showToast('کد پستی باید دقیقاً ۱۰ رقم باشد');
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
    render();
    window.houseRefresh?.();
    renderProductPage();
    const mc = document.getElementById('modalContent');
    if (mc) {
      mc.innerHTML = `
        <h3 style="margin-bottom:8px">سفارش شما با موفقیت ثبت شد</h3>
        <p style="color:var(--muted);line-height:1.8;margin-bottom:14px">کد رهگیری سفارش شما:</p>
        <div style="padding:12px 14px;border-radius:10px;background:var(--panel-2);border:1px solid var(--border);font-size:20px;font-weight:900;text-align:center;direction:ltr;margin-bottom:16px">${esc(order.order_number)}</div>
        <p style="color:var(--muted);font-size:13.5px;line-height:1.75;margin-bottom:18px">به‌زودی با شماره تماس شما هماهنگ می‌کنیم. همچنین می‌توانید هر زمان وضعیت سفارش را با کد رهگیری و شماره تماس پیگیری کنید.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn primary" href="/track?code=${encodeURIComponent(order.order_number)}">پیگیری سفارش</a>
          <button type="button" class="btn ghost" onclick="closeModal()">بستن</button>
        </div>`;
      document.getElementById('modal').classList.add('open');
      document.getElementById('overlay').style.display = 'block';
    }
    showToast(`سفارش ${order.order_number} ثبت شد`);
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
  const brandSel = document.getElementById('filterBrand');
  if (brandSel && [...brandSel.options].some((o) => o.value.toLowerCase() === String(b).toLowerCase())) {
    brandSel.value = [...brandSel.options].find((o) => o.value.toLowerCase() === String(b).toLowerCase()).value;
    document.getElementById('searchInput').value = '';
  } else {
    document.getElementById('searchInput').value = b;
  }
  currentFilter = 'all';
  document.querySelectorAll('#filters button').forEach((x) => x.classList.toggle('active', x.dataset.filter === 'all'));
  render();
  document.getElementById('products').scrollIntoView({ behavior: 'smooth' });
}

// ---------- مقایسه کنار هم ۲ تا ۳ لپ‌تاپ ----------
function loadCompare() {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPARE_KEY) || '[]');
    if (Array.isArray(raw)) {
      const validIds = new Set(products.map((p) => p.id));
      compareIds = [...new Set(raw.map(Number).filter((id) => validIds.has(id)))].slice(0, MAX_COMPARE);
    } else {
      compareIds = [];
    }
  } catch (e) {
    compareIds = [];
  }
}

function saveCompare() {
  try { localStorage.setItem(COMPARE_KEY, JSON.stringify(compareIds)); } catch (e) {}
}

function syncCompareButtons() {
  document.querySelectorAll('[data-compare-id]').forEach((btn) => {
    const id = Number(btn.dataset.compareId);
    const active = compareIds.includes(id);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    const use = btn.querySelector('use');
    if (use) use.setAttribute('href', active ? '#ic-check' : '#ic-compare');
    const span = btn.querySelector('span');
    if (span) {
      span.innerText = btn.classList.contains('pp-compare-btn')
        ? (active ? 'اضافه‌شده به لیست مقایسه' : 'افزودن به مقایسه کنار هم')
        : (active ? 'در مقایسه' : 'مقایسه');
    }
  });
}

function renderCompareBar() {
  const bar = document.getElementById('compareBar');
  const itemsEl = document.getElementById('compareBarItems');
  const countEl = document.getElementById('compareBarCount');
  const goBtn = document.getElementById('compareGoBtn');
  if (!bar || !itemsEl || !countEl || !goBtn) return;

  const selected = compareIds.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  bar.classList.toggle('hidden', selected.length === 0);
  if (!selected.length) return;

  itemsEl.innerHTML = selected.map((p) => `
    <div class="compare-chip">
      <span class="compare-chip-thumb" data-room="${roomOf(p.category)}">${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}</span>
      <span class="compare-chip-name">${esc(p.name)}</span>
      <button type="button" class="compare-chip-rm" onclick="toggleCompare(${p.id})" aria-label="حذف ${esc(p.name)} از مقایسه">${svgIcon('x', 'ui-ic ui-ic-xs')}</button>
    </div>`).join('');

  countEl.innerText = `${fa(selected.length)} از ${fa(MAX_COMPARE)} مدل`;
  goBtn.disabled = selected.length < 2;
  const goSpan = goBtn.querySelector('span');
  if (goSpan) goSpan.innerText = selected.length < 2 ? '۱ مدل دیگر انتخاب کنید' : `مقایسه (${fa(selected.length)})`;
}

function toggleCompare(id) {
  const numId = Number(id);
  const idx = compareIds.indexOf(numId);
  if (idx >= 0) {
    compareIds.splice(idx, 1);
  } else {
    if (compareIds.length >= MAX_COMPARE) {
      showToast(`حداکثر ${fa(MAX_COMPARE)} لپ‌تاپ را می‌توان هم‌زمان مقایسه کرد`);
      return;
    }
    compareIds.push(numId);
    showToast(compareIds.length === 1 ? 'به مقایسه اضافه شد — حداقل ۱ مدل دیگر انتخاب کنید' : 'به لیست مقایسه اضافه شد');
  }
  saveCompare();
  syncCompareButtons();
  renderCompareBar();
  if (document.getElementById('compareModal')?.classList.contains('open')) {
    if (compareIds.length < 2) closeCompareModal();
    else renderCompareTable();
  }
}

function clearCompare() {
  compareIds = [];
  saveCompare();
  syncCompareButtons();
  renderCompareBar();
  closeCompareModal();
}

function openCompareModal() {
  if (compareIds.length < 2) {
    showToast('برای مقایسه حداقل ۲ لپ‌تاپ انتخاب کنید');
    return;
  }
  const modal = document.getElementById('compareModal');
  if (!modal) return;
  renderCompareTable();
  modal.classList.add('open');
  document.documentElement.style.overflow = 'hidden';
}

function closeCompareModal() {
  const modal = document.getElementById('compareModal');
  if (!modal) return;
  modal.classList.remove('open');
  const ppOpen = document.getElementById('productPage')?.classList.contains('open');
  const shopOpen = document.getElementById('shop')?.classList.contains('open');
  if (!ppOpen && !shopOpen) document.documentElement.style.overflow = '';
}

function toggleCompareDiff() {
  compareOnlyDiff = !compareOnlyDiff;
  const btn = document.getElementById('compareDiffBtn');
  if (btn) btn.setAttribute('aria-pressed', compareOnlyDiff ? 'true' : 'false');
  renderCompareTable();
}

function renderCompareTable() {
  const wrap = document.getElementById('compareTableWrap');
  const sub = document.getElementById('compareModalSub');
  if (!wrap) return;
  const selected = compareIds.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  if (selected.length < 2) {
    wrap.innerHTML = '<div class="compare-empty">برای نمایش جدول مقایسه، حداقل ۲ لپ‌تاپ انتخاب کنید.</div>';
    return;
  }
  if (sub) sub.innerText = `مقایسه قیمت و مشخصات فنی ${fa(selected.length)} مدل انتخابی`;

  const bestPrice = Math.min(...selected.map((p) => Number(p.price || 0)).filter((n) => n > 0));
  const bestRam = Math.max(...selected.map((p) => Number(p.ram_gb || 0)));
  const bestStorage = Math.max(...selected.map((p) => Number(p.storage_gb || 0)));
  const bestWeight = Math.min(...selected.map((p) => Number(p.weight_kg || 0)).filter((n) => n > 0));
  const bestRate = Math.max(...selected.map((p) => Number(p.rate || 0)));

  const rows = [
    {
      label: 'قیمت',
      cls: 'cmp-row-price',
      vals: selected.map((p) => ({
        key: String(p.price || 0),
        html: `${p.old_price > p.price ? `<span class="compare-old-price">${fa(p.old_price)}</span>` : ''}${fa(p.price)} <small style="font-weight:600;font-size:12px">تومان</small>`,
        best: selected.some((x) => x.price !== p.price) && Number(p.price) === bestPrice
      }))
    },
    {
      label: 'وضعیت موجودی',
      vals: selected.map((p) => ({
        key: p.stock > 0 ? 'in' : 'out',
        html: p.stock > 0 ? `موجود (${fa(p.stock)} عدد)` : 'ناموجود',
        best: false
      }))
    },
    {
      label: 'امتیاز کاربران',
      vals: selected.map((p) => ({
        key: String(p.rate || 0),
        html: `${fa(p.rate)} از ۵`,
        best: selected.some((x) => Number(x.rate) !== Number(p.rate)) && Number(p.rate) === bestRate
      }))
    },
    {
      label: 'دسته‌بندی',
      vals: selected.map((p) => {
        const lbl = catMeta(p.category).label;
        return { key: lbl, html: esc(lbl), best: false };
      })
    },
    {
      label: 'پردازنده',
      vals: selected.map((p) => ({ key: p.cpu || '—', html: esc(p.cpu || '—'), best: false }))
    },
    {
      label: 'کارت گرافیک',
      vals: selected.map((p) => {
        const tag = p.gpu ? (Number(p.dedicated_gpu) ? ' (مجزا)' : '') : '';
        const text = p.gpu ? `${p.gpu}${tag}` : '—';
        return { key: text, html: esc(text), best: selected.some((x) => Number(x.dedicated_gpu) !== Number(p.dedicated_gpu)) && Number(p.dedicated_gpu) === 1 };
      })
    },
    {
      label: 'حافظه رم',
      vals: selected.map((p) => {
        const n = Number(p.ram_gb || 0);
        const txt = n > 0 ? `${fa(n)} گیگابایت` : '—';
        return { key: String(n), html: txt, best: n > 0 && selected.some((x) => Number(x.ram_gb || 0) !== n) && n === bestRam };
      })
    },
    {
      label: 'حافظه ذخیره‌سازی',
      vals: selected.map((p) => {
        const n = Number(p.storage_gb || 0);
        const txt = n > 0 ? formatStorageFa(n) : '—';
        return { key: String(n), html: txt, best: n > 0 && selected.some((x) => Number(x.storage_gb || 0) !== n) && n === bestStorage };
      })
    },
    {
      label: 'صفحه‌نمایش',
      vals: selected.map((p) => ({ key: p.display || '—', html: esc(p.display || '—'), best: false }))
    },
    {
      label: 'وزن دستگاه',
      vals: selected.map((p) => {
        const n = Number(p.weight_kg || 0);
        const txt = n > 0 ? `${fa(n)} کیلوگرم` : '—';
        return { key: String(n), html: txt, best: n > 0 && selected.some((x) => Number(x.weight_kg || 0) !== n) && n === bestWeight };
      })
    }
  ];

  const headCols = selected.map((p) => `
    <th class="compare-prod-head">
      <div class="compare-prod-top">
        <span class="compare-prod-brand">${esc(p.brand)}</span>
        <button type="button" class="compare-prod-rm" onclick="toggleCompare(${p.id})" aria-label="حذف ${esc(p.name)}">${svgIcon('x', 'ui-ic ui-ic-xs')}<span>حذف</span></button>
      </div>
      <div class="compare-prod-media" data-room="${roomOf(p.category)}" onclick="closeCompareModal();openProduct(${p.id})">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ''}</div>
      <a href="/product/${p.id}" class="compare-prod-title" onclick="event.preventDefault();closeCompareModal();openProduct(${p.id})">${esc(p.name)}</a>
      <button type="button" class="add-btn compare-prod-add" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart(${p.id},false)">${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-xs')}<span>افزودن به سبد</span>`}</button>
    </th>`).join('');

  let shownRows = 0;
  const bodyRows = rows.map((r) => {
    const allSame = r.vals.every((v) => v.key === r.vals[0].key);
    if (!compareOnlyDiff || !allSame) shownRows++;
    const trClass = [r.cls || '', compareOnlyDiff && allSame ? 'cmp-diff-same' : ''].filter(Boolean).join(' ');
    return `<tr${trClass ? ` class="${trClass}"` : ''}><td>${esc(r.label)}</td>${r.vals.map((v) => `<td${v.best ? ' class="cmp-best"' : ''}>${v.html}</td>`).join('')}</tr>`;
  }).join('');

  wrap.innerHTML = shownRows === 0
    ? '<div class="compare-empty">همه مشخصات مدل‌های انتخابی یکسان است.</div>'
    : `<table class="compare-table"><thead><tr><th>مشخصات</th>${headCols}</tr></thead><tbody>${bodyRows}</tbody></table>`;
}

function initInteractions() {
  document.getElementById('brandTrack').innerHTML = [...brands, ...brands]
    .map((b) => `<button class="brand-chip" onclick="filterByBrand('${b}')">${b}</button>`)
    .join('');
  document.getElementById('filters').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-filter]');
    if (btn) setCat(btn.dataset.filter);
  });
  document.getElementById('searchInput').addEventListener('input', render);
  document.getElementById('sortSelect').addEventListener('change', render);
  ['filterBrand', 'filterRam', 'filterGpu', 'filterStorage', 'filterWeight', 'filterPrice'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', render);
  });
  const stockBtn = document.getElementById('filterInStock');
  if (stockBtn) {
    stockBtn.addEventListener('click', () => {
      stockBtn.setAttribute('aria-pressed', stockBtn.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      render();
    });
  }
  document.getElementById('clearFiltersBtn')?.addEventListener('click', clearAllFilters);
  document.getElementById('compareModal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeCompareModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('compareModal')?.classList.contains('open')) {
      closeCompareModal();
      return;
    }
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
      defaultTheme: 'light', showBrands: true, showFeatures: true, showStats: true, showSellButton: true, showHeroBtn1: true, showInStockFilter: false
    };
    products = [];
  }
  try {
    const savedCart = JSON.parse(localStorage.getItem('lk-cart') || '{}');
    if (savedCart && typeof savedCart === 'object') cart = savedCart;
  } catch (e) {}
  applySettingsToPage();
  loadCompare();
  populateBrandFilter();
  renderCategoryFilters();
  initInteractions();
  const qCat = new URLSearchParams(location.search).get('cat');
  if (qCat && ['all', 'game', 'study', 'office', 'eng', 'gaming', 'work', 'engineering', 'ultrabook', 'student'].includes(qCat)) {
    setCat(qCat);
    if (location.hash === '#products') {
      setTimeout(() => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' }), 150);
    }
  } else {
    render();
  }
  updateCart();
  renderCompareBar();
  window.houseRefresh?.();
  renderProductPage();
  window.houseSign?.(settings.siteName);
  if (location.hash === '#advice') {
    window.location.replace('/advice');
  }
}

boot();
