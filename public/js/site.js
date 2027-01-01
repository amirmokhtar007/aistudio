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
let ppVariantId = null;
let ppQty = 1;
let ppInstUpdatePrice = null;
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

function parseCartKey(key) {
  const s = String(key || '');
  const parts = s.split(':');
  const productId = Number(parts[0]);
  const variantId = parts.length > 1 && Number(parts[1]) > 0 ? Number(parts[1]) : null;
  return { productId, variantId };
}
function makeCartKey(productId, variantId) {
  return variantId && Number(variantId) > 0 ? `${productId}:${variantId}` : String(productId);
}
function getDefaultVariant(p) {
  if (!p || !Array.isArray(p.variants) || !p.variants.length) return null;
  return p.variants.find((v) => Number(v.is_default)) || p.variants[0];
}
function getVariantById(p, variantId) {
  if (!p || !Array.isArray(p.variants) || !variantId) return null;
  return p.variants.find((v) => Number(v.id) === Number(variantId)) || null;
}
function getActivePpVariant(p) {
  if (!p || !Array.isArray(p.variants) || !p.variants.length) return null;
  return getVariantById(p, ppVariantId) || getDefaultVariant(p);
}
function getEffectivePrice(p, v) {
  if (!p) return 0;
  return Math.max(0, Number(p.price || 0) + (v ? Number(v.price_delta || 0) : 0));
}
function getEffectiveOldPrice(p, v) {
  if (!p || !(Number(p.old_price) > Number(p.price))) return 0;
  return Math.max(0, Number(p.old_price || 0) + (v ? Number(v.price_delta || 0) : 0));
}
function getEffectiveStock(p, v) {
  if (!p) return 0;
  return v ? Math.max(0, Number(v.stock || 0)) : Math.max(0, Number(p.stock || 0));
}
function variantLabelText(v) {
  if (!v) return '';
  if (v.display_label) return v.display_label;
  if (v.label && String(v.label).trim()) return String(v.label).trim();
  const parts = [];
  if (Number(v.ram_gb) > 0) parts.push(`${Number(v.ram_gb)}GB RAM`);
  if (Number(v.storage_gb) > 0) {
    const s = Number(v.storage_gb);
    parts.push(s >= 1024 && s % 1024 === 0 ? `${s / 1024}TB SSD` : `${s}GB SSD`);
  }
  return parts.join(' / ') || 'کانفیگ پایه';
}
function variantDeltaText(delta) {
  const n = Number(delta || 0);
  if (n === 0) return 'قیمت پایه';
  return n > 0 ? `+${fa(n)} تومان` : `${fa(n)} تومان`;
}
function formatStorageSpecFa(gb) {
  const n = Number(gb || 0);
  if (!n) return '';
  return n >= 1024 && n % 1024 === 0 ? `${fa(n / 1024)} ترابایت SSD` : `${fa(n)} گیگابایت SSD`;
}
function buildStockBadgeHtml(stock) {
  if (stock <= 0) return `<span class="pp-stock out">${svgIcon('x', 'ui-ic ui-ic-xs')}<span>ناموجود</span></span>`;
  if (stock <= 3) return `<span class="pp-stock low">${svgIcon('tag', 'ui-ic ui-ic-xs')}<span>موجود — تنها ${fa(stock)} عدد در انبار</span></span>`;
  return `<span class="pp-stock in">${svgIcon('check', 'ui-ic ui-ic-xs')}<span>موجود در انبار (${fa(stock)} عدد)</span></span>`;
}
function getCartQty(id, variantId) {
  if (variantId !== undefined) {
    return cart[makeCartKey(id, variantId)] || 0;
  }
  return Object.keys(cart).reduce((sum, k) => {
    const parsed = parseCartKey(k);
    return parsed.productId === Number(id) ? sum + (cart[k] || 0) : sum;
  }, 0);
}

function refreshProductPageCartUi(id) {
  const count = Object.keys(cart).reduce((s, k) => s + cart[k], 0);
  const badge = document.getElementById('ppCartCount');
  if (badge) badge.innerText = fa(count);

  const p = products.find((x) => x.id === id);
  const note = document.getElementById('ppInCartNote');
  if (!note || !p) return;
  const v = getActivePpVariant(p);
  const inCart = v ? getCartQty(id, v.id) : getCartQty(id);
  if (inCart > 0) {
    note.classList.remove('hidden');
    const vText = v ? ` (${esc(variantLabelText(v))})` : '';
    note.innerHTML = `${svgIcon('check', 'ui-ic ui-ic-xs')}<span>${fa(inCart)} عدد از این مدل${vText} در سبد خرید شماست.</span><button type="button" class="pp-inline-link" onclick="toggleCart(true)">مشاهده سبد</button>`;
  } else {
    note.classList.add('hidden');
    note.innerHTML = '';
  }
}

function selectPpVariant(variantId) {
  const p = products.find((x) => x.id === ppProductId);
  if (!p || !Array.isArray(p.variants)) return;
  const v = getVariantById(p, variantId);
  if (!v) return;
  ppVariantId = v.id;
  ppQty = 1;

  const effPrice = getEffectivePrice(p, v);
  const effOld = getEffectiveOldPrice(p, v);
  const effStock = getEffectiveStock(p, v);
  const off = effOld > effPrice ? Math.round((1 - effPrice / effOld) * 100) : 0;
  const savings = effOld > effPrice ? effOld - effPrice : 0;
  const inCart = getCartQty(p.id, v.id);
  const maxAdd = Math.max(1, effStock - inCart);

  const page = document.getElementById('productPage');
  if (!page) return;
  page.querySelectorAll('.pp-variant-btn').forEach((btn) => {
    const on = Number(btn.dataset.variantId) === v.id;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const selLbl = page.querySelector('#ppVariantSelected');
  if (selLbl) selLbl.textContent = variantLabelText(v);

  const statusRow = page.querySelector('.pp-status-row');
  if (statusRow) statusRow.innerHTML = buildStockBadgeHtml(effStock);

  const priceBox = page.querySelector('.pp-price-box');
  if (priceBox) {
    priceBox.innerHTML = `
      <div class="pp-price-line">
        <strong class="pp-price-now">${fa(effPrice)} <span>تومان</span></strong>
        ${effOld > effPrice ? `<span class="pp-price-old">${fa(effOld)} تومان</span>` : ''}
      </div>
      ${savings > 0 ? `<div class="pp-savings">سود شما از این خرید: ${fa(savings)} تومان (${fa(off)}٪)</div>` : ''}
      ${installmentHintHtml({ ...p, price: effPrice })}`;
  }

  const stageTag = page.querySelector('.pp-stage .pp-tag');
  if (effStock <= 0) {
    if (stageTag) { stageTag.style.background = '#667085'; stageTag.textContent = 'ناموجود'; }
  } else if (off > 0) {
    if (stageTag) { stageTag.style.background = ''; stageTag.textContent = `${fa(off)}٪ تخفیف`; }
  }

  const qtyVal = document.getElementById('ppQtyVal');
  if (qtyVal) qtyVal.innerText = fa(1);
  const minus = document.getElementById('ppQtyMinus');
  const plus = document.getElementById('ppQtyPlus');
  if (minus) minus.disabled = true;
  if (plus) plus.disabled = effStock <= 0 || maxAdd <= 1;

  const addBtn = page.querySelector('.pp-purchase-row .pp-add-primary');
  if (addBtn) {
    addBtn.disabled = effStock <= 0;
    addBtn.innerHTML = effStock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد خرید</span>`;
  }
  const buyNow = page.querySelector('.pp-buy-now');
  if (buyNow) buyNow.disabled = effStock <= 0;

  const mPrice = page.querySelector('.pp-mobile-price');
  if (mPrice) {
    mPrice.innerHTML = `${effOld > effPrice ? `<span class="old">${fa(effOld)}</span>` : ''}<strong>${fa(effPrice)} <small>تومان</small></strong>`;
  }
  const mBtn = page.querySelector('.pp-mobile-bar .pp-add-primary');
  if (mBtn) {
    mBtn.disabled = effStock <= 0;
    mBtn.innerHTML = effStock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد</span>`;
  }

  if (Number(v.ram_gb) > 0) {
    page.querySelectorAll('dd[data-spec="ram"], .pp-buy-spec[data-spec="ram"] strong').forEach((el) => {
      el.textContent = `${fa(v.ram_gb)} گیگابایت`;
    });
  }
  if (Number(v.storage_gb) > 0) {
    const sLabel = formatStorageSpecFa(v.storage_gb);
    page.querySelectorAll('dd[data-spec="storage"], .pp-buy-spec[data-spec="storage"] strong').forEach((el) => {
      el.textContent = sLabel;
    });
  }
  page.querySelectorAll('dd[data-spec="stock"]').forEach((el) => {
    el.textContent = effStock > 0 ? `موجود (${fa(effStock)} عدد)` : 'ناموجود';
  });

  if (typeof ppInstUpdatePrice === 'function') ppInstUpdatePrice(effPrice);
  refreshProductPageCartUi(p.id);
}

function changePpQty(delta) {
  const p = products.find((x) => x.id === ppProductId);
  if (!p) return;
  const v = getActivePpVariant(p);
  const effStock = getEffectiveStock(p, v);
  if (effStock <= 0) return;
  const maxAdd = Math.max(1, effStock - (v ? getCartQty(p.id, v.id) : getCartQty(p.id)));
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
  if (!p) return;
  const v = getActivePpVariant(p);
  const effStock = getEffectiveStock(p, v);
  if (effStock <= 0) return;
  const key = makeCartKey(p.id, v ? v.id : null);
  const current = cart[key] || 0;
  if (current >= effStock) {
    showToast('بیشتر از موجودی انبار نمی‌شود');
    return;
  }
  const addCount = Math.min(ppQty, effStock - current);
  cart[key] = current + addCount;
  ppQty = 1;
  updateCart();
  const val = document.getElementById('ppQtyVal');
  if (val) val.innerText = fa(1);
  const minus = document.getElementById('ppQtyMinus');
  const plus = document.getElementById('ppQtyPlus');
  const maxAdd = Math.max(1, effStock - (cart[key] || 0));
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

let ppGalleryIdx = 0;
let ppLbOpen = false;

function getProductGallery(p) {
  const list = [];
  if (p && p.image) list.push({ url: p.image, caption: 'نمای اصلی' });
  if (p && Array.isArray(p.gallery)) {
    p.gallery.forEach((g) => {
      if (g && g.url) list.push({ url: g.url, caption: String(g.caption || '').trim() || 'نمای محصول' });
    });
  }
  return list;
}

function updatePpStageDom() {
  const p = ppProductId && products.find((x) => x.id === ppProductId);
  if (!p) return;
  const list = getProductGallery(p);
  if (!list.length) return;
  if (ppGalleryIdx < 0) ppGalleryIdx = list.length - 1;
  if (ppGalleryIdx >= list.length) ppGalleryIdx = 0;
  const cur = list[ppGalleryIdx];
  const img = document.getElementById('ppMainImg');
  if (img) {
    img.src = cur.url;
    img.alt = `${p.name} — ${cur.caption}`;
  }
  const cap = document.getElementById('ppStageAngle');
  if (cap) cap.textContent = cur.caption;
  const counter = document.getElementById('ppStageCounter');
  if (counter) counter.textContent = `${fa(ppGalleryIdx + 1)} / ${fa(list.length)}`;
  document.querySelectorAll('#ppThumbs .pp-thumb').forEach((btn) => {
    const on = Number(btn.dataset.gidx) === ppGalleryIdx;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  const lbImg = document.getElementById('ppLbImg');
  const lbCap = document.getElementById('ppLbCap');
  if (lbImg) {
    lbImg.src = cur.url;
    lbImg.alt = `${p.name} — ${cur.caption}`;
  }
  if (lbCap) lbCap.textContent = `${cur.caption} (${fa(ppGalleryIdx + 1)} از ${fa(list.length)})`;
}

function selectPpImage(idx) {
  ppGalleryIdx = Number(idx) || 0;
  updatePpStageDom();
}

function stepPpImage(delta) {
  ppGalleryIdx += Number(delta) || 0;
  updatePpStageDom();
}

function openPpLightbox(idx) {
  const p = ppProductId && products.find((x) => x.id === ppProductId);
  const list = getProductGallery(p);
  if (!list.length) return;
  if (typeof idx === 'number') ppGalleryIdx = idx;
  let lb = document.getElementById('ppLightbox');
  if (!lb) {
    lb = document.createElement('div');
    lb.id = 'ppLightbox';
    lb.className = 'pp-lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'بزرگ‌نمایی تصویر محصول');
    lb.innerHTML = `
      <div class="pp-lb-backdrop" onclick="closePpLightbox()"></div>
      <div class="pp-lb-panel">
        <button type="button" class="pp-lb-close" onclick="closePpLightbox()" aria-label="بستن بزرگ‌نمایی">${svgIcon('x', 'ui-ic ui-ic-sm')}</button>
        <button type="button" class="pp-lb-nav prev" id="ppLbPrev" onclick="stepPpImage(-1)" aria-label="تصویر قبلی">${svgIcon('arrow-right', 'ui-ic ui-ic-sm')}</button>
        <img id="ppLbImg" src="" alt="">
        <button type="button" class="pp-lb-nav next" id="ppLbNext" onclick="stepPpImage(1)" aria-label="تصویر بعدی">${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}</button>
        <div class="pp-lb-cap" id="ppLbCap"></div>
      </div>`;
    document.body.appendChild(lb);
  }
  const hasMulti = list.length > 1;
  const prevBtn = document.getElementById('ppLbPrev');
  const nextBtn = document.getElementById('ppLbNext');
  if (prevBtn) prevBtn.style.display = hasMulti ? '' : 'none';
  if (nextBtn) nextBtn.style.display = hasMulti ? '' : 'none';
  ppLbOpen = true;
  updatePpStageDom();
  lb.classList.add('open');
}

function closePpLightbox() {
  ppLbOpen = false;
  const lb = document.getElementById('ppLightbox');
  if (lb) lb.classList.remove('open');
}

document.addEventListener('keydown', (e) => {
  if (!ppLbOpen) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    closePpLightbox();
  } else if (e.key === 'ArrowLeft') {
    stepPpImage(1);
  } else if (e.key === 'ArrowRight') {
    stepPpImage(-1);
  }
});

function splitReviewLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function isSafeHttpVideoUrl(url) {
  if (typeof url !== 'string') return false;
  const s = url.trim();
  return /^https?:\/\/[^\s<>"]+$/i.test(s);
}

function isDirectVideoFile(url) {
  return /\.(mp4|webm|ogg)(\?.*)?$/i.test(String(url || '').trim());
}

function shortReviewSectionHtml(p) {
  const summary = String(p.review_summary || '').trim();
  const pros = splitReviewLines(p.pros);
  const cons = splitReviewLines(p.cons);
  const rawVideo = String(p.video_url || '').trim();
  const hasVideo = isSafeHttpVideoUrl(rawVideo);
  if (!summary && !pros.length && !cons.length && !hasVideo) return '';
  const videoHtml = hasVideo
    ? isDirectVideoFile(rawVideo)
      ? `<div class="pp-video-wrap">
          <div class="pp-video-head">ویدیوی بررسی کوتاه</div>
          <video controls preload="metadata" playsinline src="${esc(rawVideo)}"></video>
        </div>`
      : `<a class="pp-video-link" href="${esc(rawVideo)}" target="_blank" rel="noopener noreferrer">
          <span class="pp-video-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
          <span class="pp-video-txt">
            <strong>مشاهده ویدیوی بررسی کوتاه</strong>
            <small>بازشدن در پنجره جدید</small>
          </span>
          ${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}
        </a>`
    : '';
  return `<section class="pp-section pp-short-review" id="ppShortReview" aria-label="بررسی کوتاه تخصصی">
    <div class="pp-section-head">
      <div>
        <h3>بررسی کوتاه تخصصی</h3>
        <p class="pp-section-desc">جمع‌بندی نکات کلیدی، مزایا و محدودیت‌های این مدل پیش از خرید.</p>
      </div>
    </div>
    ${summary ? `<p class="pp-sr-summary">${esc(summary)}</p>` : ''}
    ${(pros.length || cons.length) ? `<div class="pp-pc-grid">
      ${pros.length ? `<div class="pp-pc-card pp-pros">
        <h4>نقاط قوت</h4>
        <ul>${pros.map((item) => `<li><span class="pp-pc-mark" aria-hidden="true">+</span><span>${esc(item)}</span></li>`).join('')}</ul>
      </div>` : ''}
      ${cons.length ? `<div class="pp-pc-card pp-cons">
        <h4>نقاط ضعف</h4>
        <ul>${cons.map((item) => `<li><span class="pp-pc-mark" aria-hidden="true">−</span><span>${esc(item)}</span></li>`).join('')}</ul>
      </div>` : ''}
    </div>` : ''}
    ${videoHtml}
  </section>`;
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
    closePpLightbox();
    if (settings) document.title = settings.seoTitle || (settings.siteName ? settings.siteName + ' | فروشگاه تخصصی لپ‌تاپ' : document.title);
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && metaDesc.dataset.homeDesc) metaDesc.setAttribute('content', metaDesc.dataset.homeDesc);
    const oldSchema = document.getElementById('dynamicProductSchema');
    if (oldSchema) oldSchema.remove();
    const oldQaSchema = document.getElementById('dynamicQaSchema');
    if (oldQaSchema) oldQaSchema.remove();
    if (wasOpen && !shopOpen) document.documentElement.style.overflow = '';
    return;
  }

  const changedProduct = ppProductId !== p.id;
  if (changedProduct) {
    ppProductId = p.id;
    const defV = getDefaultVariant(p);
    ppVariantId = defV ? defV.id : null;
    ppQty = 1;
    ppGalleryIdx = 0;
    closePpLightbox();
  }
  const gallery = getProductGallery(p);
  if (ppGalleryIdx >= gallery.length) ppGalleryIdx = 0;
  const activeImg = gallery[ppGalleryIdx] || null;
  const activeV = getActivePpVariant(p);
  if (activeV) ppVariantId = activeV.id;
  const effPrice = getEffectivePrice(p, activeV);
  const effOld = getEffectiveOldPrice(p, activeV);
  const effStock = getEffectiveStock(p, activeV);
  const effProduct = { ...p, price: effPrice, old_price: effOld, stock: effStock };
  const room = roomOf(p.category);
  const cm = catMeta(p.category);
  const specRows = parseSpecRows(p).map((r) => {
    if (activeV && r.label === 'حافظه رم' && Number(activeV.ram_gb) > 0) return { ...r, value: `${fa(activeV.ram_gb)} گیگابایت`, key: 'ram' };
    if (activeV && r.label === 'حافظه ذخیره‌سازی' && Number(activeV.storage_gb) > 0) return { ...r, value: formatStorageSpecFa(activeV.storage_gb), key: 'storage' };
    return { ...r, key: r.label === 'حافظه رم' ? 'ram' : r.label === 'حافظه ذخیره‌سازی' ? 'storage' : '' };
  });
  const off = effOld > effPrice ? Math.round((1 - effPrice / effOld) * 100) : 0;
  const savings = effOld > effPrice ? effOld - effPrice : 0;
  const related = getRelatedProducts(p, 4);
  const inCart = activeV ? getCartQty(p.id, activeV.id) : getCartQty(p.id);
  const maxAdd = Math.max(1, effStock - inCart);
  if (ppQty > maxAdd) ppQty = maxAdd;
  const cartCount = Object.keys(cart).reduce((s, k) => s + cart[k], 0);
  const code = 'LP-' + String(p.id).padStart(4, '0');
  const phone = (settings && settings.phone) || '۰۲۱-۹۱۰۰۰۰۰۰';
  const stockHtml = buildStockBadgeHtml(effStock);
  const variantsHtml = Array.isArray(p.variants) && p.variants.length
    ? `<div class="pp-variants" aria-label="انتخاب کانفیگ رم و حافظه">
        <div class="pp-variants-head">
          <span>کانفیگ (رم و حافظه):</span>
          <strong id="ppVariantSelected">${esc(variantLabelText(activeV))}</strong>
        </div>
        <div class="pp-variant-grid" role="group" aria-label="کانفیگ‌های موجود">
          ${p.variants.map((v) => {
            const on = activeV && v.id === activeV.id;
            const oos = Number(v.stock || 0) <= 0;
            return `<button type="button" class="pp-variant-btn ${on ? 'active' : ''} ${oos ? 'oos' : ''}" data-variant-id="${v.id}" aria-pressed="${on ? 'true' : 'false'}" onclick="selectPpVariant(${v.id})">
              <span class="pp-variant-lbl">${esc(variantLabelText(v))}</span>
              <span class="pp-variant-sub">${oos ? 'ناموجود' : esc(variantDeltaText(v.price_delta))}</span>
            </button>`;
          }).join('')}
        </div>
      </div>`
    : '';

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
          <div class="pp-stage" data-room="${room}" ${activeImg ? 'onclick="openPpLightbox(ppGalleryIdx)" role="button" tabindex="0" aria-label="بزرگ‌نمایی تصویر"' : ''}>
            ${effStock <= 0 ? '<span class="off pp-tag" style="background:#667085">ناموجود</span>' : off > 0 ? `<span class="off pp-tag">${fa(off)}٪ تخفیف</span>` : ''}
            ${activeImg ? `<img id="ppMainImg" class="photo" src="${esc(activeImg.url)}" alt="${esc(p.name)} — ${esc(activeImg.caption)}">` : ''}
            <div class="pp-stage-scrim"></div>
            ${gallery.length > 1 ? `
              <button type="button" class="pp-stage-nav prev" onclick="event.stopPropagation();stepPpImage(-1)" aria-label="تصویر قبلی">${svgIcon('arrow-right', 'ui-ic ui-ic-sm')}</button>
              <button type="button" class="pp-stage-nav next" onclick="event.stopPropagation();stepPpImage(1)" aria-label="تصویر بعدی">${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}</button>` : ''}
            ${activeImg ? `<button type="button" class="pp-stage-zoom" onclick="event.stopPropagation();openPpLightbox(ppGalleryIdx)" aria-label="بزرگ‌نمایی تصویر">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
              <span>بزرگ‌نمایی</span>
            </button>` : ''}
            <div class="pp-stage-caption">
              <span class="pp-stage-room">${svgIcon(cm.icon, 'ui-ic ui-ic-sm')}<span id="ppStageAngle">${esc(activeImg ? activeImg.caption : cm.room)}</span></span>
              <span class="pp-stage-code" id="ppStageCounter">${gallery.length > 1 ? `${fa(ppGalleryIdx + 1)} / ${fa(gallery.length)}` : esc(code)}</span>
            </div>
          </div>
          ${gallery.length > 1 ? `
          <div class="pp-thumbs" id="ppThumbs" role="group" aria-label="زوایای مختلف تصویر محصول">
            ${gallery.map((g, idx) => `
              <button type="button" class="pp-thumb ${idx === ppGalleryIdx ? 'active' : ''}" data-gidx="${idx}" aria-pressed="${idx === ppGalleryIdx ? 'true' : 'false'}" onclick="selectPpImage(${idx})" title="${esc(g.caption)}">
                <img src="${esc(g.url)}" alt="${esc(g.caption)}" loading="lazy">
                <span>${esc(g.caption)}</span>
              </button>`).join('')}
          </div>` : ''}
        </div>

        <aside class="pp-buy" aria-label="خرید و مشخصات کلیدی محصول">
          <h2 class="pp-title" tabindex="-1">${esc(p.name)}</h2>
          ${specRows.length ? `
          <div class="pp-buy-specs" aria-label="مشخصات کلیدی">
            ${specRows.slice(0, 4).map((r) => `
              <div class="pp-buy-spec"${r.key ? ` data-spec="${r.key}"` : ''}>
                <span>${esc(r.label)}</span>
                <strong>${esc(r.value)}</strong>
              </div>`).join('')}
          </div>` : ''}

          <div class="pp-status-row">${stockHtml}</div>

          ${variantsHtml}

          <div class="pp-price-box">
            <div class="pp-price-line">
              <strong class="pp-price-now">${fa(effPrice)} <span>تومان</span></strong>
              ${effOld > effPrice ? `<span class="pp-price-old">${fa(effOld)} تومان</span>` : ''}
            </div>
            ${savings > 0 ? `<div class="pp-savings">سود شما از این خرید: ${fa(savings)} تومان (${fa(off)}٪)</div>` : ''}
            ${installmentHintHtml(effProduct)}
          </div>

          <div class="pp-purchase-row">
            <div class="pp-qty" aria-label="انتخاب تعداد">
              <button type="button" id="ppQtyPlus" ${effStock <= 0 || ppQty >= maxAdd ? 'disabled' : ''} onclick="changePpQty(1)" aria-label="افزایش تعداد">${svgIcon('plus', 'ui-ic ui-ic-xs')}</button>
              <span id="ppQtyVal">${fa(ppQty)}</span>
              <button type="button" id="ppQtyMinus" ${effStock <= 0 || ppQty <= 1 ? 'disabled' : ''} onclick="changePpQty(-1)" aria-label="کاهش تعداد">${svgIcon('minus', 'ui-ic ui-ic-xs')}</button>
            </div>
            <button type="button" class="pp-add-primary" ${effStock <= 0 ? 'disabled' : ''} onclick="addPpToCart(false)">
              ${effStock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد خرید</span>`}
            </button>
          </div>

          <button type="button" class="pp-buy-now" ${effStock <= 0 ? 'disabled' : ''} onclick="addPpToCart(true)">
            <span>خرید و ثبت سفارش</span>
            ${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}
          </button>

          <button type="button" class="pp-compare-btn ${compareIds.includes(p.id) ? 'active' : ''}" data-compare-id="${p.id}" aria-pressed="${compareIds.includes(p.id)}" onclick="toggleCompare(${p.id})">
            ${svgIcon(compareIds.includes(p.id) ? 'check' : 'compare', 'ui-ic ui-ic-sm')}
            <span>${compareIds.includes(p.id) ? 'اضافه‌شده به لیست مقایسه' : 'افزودن به مقایسه کنار هم'}</span>
          </button>

          <div id="ppInCartNote" class="pp-incart-note ${inCart > 0 ? '' : 'hidden'}">
            ${inCart > 0 ? `${svgIcon('check', 'ui-ic ui-ic-xs')}<span>${fa(inCart)} عدد از این مدل${activeV ? ` (${esc(variantLabelText(activeV))})` : ''} در سبد خرید شماست.</span><button type="button" class="pp-inline-link" onclick="toggleCart(true)">مشاهده سبد</button>` : ''}
          </div>

          <div class="pp-assurances">
            <div>${svgIcon('shield', 'ui-ic ui-ic-sm')}<span>گارانتی معتبر ۱۸ ماهه و تضمین اصالت</span></div>
            <div>${svgIcon('truck', 'ui-ic ui-ic-sm')}<span>ارسال سریع و ایمن به سراسر کشور</span></div>
            <div>${svgIcon('card', 'ui-ic ui-ic-sm')}<span>امکان پرداخت امن آنلاین و اقساطی</span></div>
            <div>${svgIcon('headset', 'ui-ic ui-ic-sm')}<span>مشاوره پیش از خرید: <a href="${phoneHref(phone)}" class="pp-inline-link" style="direction:ltr;display:inline-block">${esc(phone)}</a></span></div>
          </div>
        </aside>
      </div>

      ${installmentSectionHtml(effProduct, phone)}

      <section class="pp-section pp-specs-grid" aria-label="مشخصات فنی">
        <div class="pp-specs-main">
          <div class="pp-section-head">
            <h3>مشخصات فنی</h3>
            <span class="pp-section-sub">کد محصول: ${esc(code)}</span>
          </div>
          <dl class="pp-spec-list">
            ${specRows.map((r) => `<div class="pp-spec-row"><dt>${esc(r.label)}</dt><dd${r.key ? ` data-spec="${r.key}"` : ''}>${esc(r.value)}</dd></div>`).join('')}
            <div class="pp-spec-row"><dt>برند سازنده</dt><dd>${esc(p.brand)}</dd></div>
            <div class="pp-spec-row"><dt>کاربری پیشنهادی</dt><dd>${esc(cm.label)} (${esc(cm.room)})</dd></div>
            <div class="pp-spec-row"><dt>امتیاز کاربران</dt><dd>${fa(p.rate)} از ۵</dd></div>
            <div class="pp-spec-row"><dt>وضعیت موجودی</dt><dd data-spec="stock">${effStock > 0 ? `موجود (${fa(effStock)} عدد)` : 'ناموجود'}</dd></div>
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

      ${shortReviewSectionHtml(p)}

      <section class="pp-section" id="ppQa" aria-label="پرسش و پاسخ فنی">
        <div class="pp-section-head">
          <div>
            <h3>پرسش و پاسخ فنی</h3>
            <p class="pp-section-desc" id="qaSummaryMeta">در حال بارگذاری پرسش‌ها…</p>
          </div>
        </div>
        <div class="qa-grid">
          <div id="qaListWrap" class="qa-list">
            <div class="rv-empty">در حال دریافت پرسش و پاسخ‌ها…</div>
          </div>
          <form class="rv-form" id="qaForm" onsubmit="submitProductQuestion(event, ${p.id})">
            <h4>پرسش فنی درباره این مدل بپرسید</h4>
            <div>
              <label for="qaAuthor">نام شما</label>
              <input id="qaAuthor" type="text" maxlength="60" placeholder="مثلاً امیر حسینی" required>
            </div>
            <div>
              <label for="qaQuestion">متن پرسش</label>
              <textarea id="qaQuestion" rows="3" maxlength="600" placeholder="مثلاً آیا رم قابل ارتقاست یا از شارژ تایپ‌سی پشتیبانی می‌کند؟" required></textarea>
            </div>
            <button type="submit" class="btn primary full" id="qaSubmitBtn">ثبت پرسش</button>
            <p class="rv-msg hidden" id="qaMsg" role="status"></p>
          </form>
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
              <div class="rv-star-picker" role="radiogroup" aria-label="انتخاب امتیاز از ۱ تا ۵" onmouseleave="hoverReviewStar(0)">
                ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" onmouseenter="hoverReviewStar(${n})" onfocus="hoverReviewStar(${n})" onblur="hoverReviewStar(0)" onclick="setReviewStar(${n})" aria-label="${fa(n)} ستاره" aria-pressed="false">★</button>`).join('')}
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
        ${effOld > effPrice ? `<span class="old">${fa(effOld)}</span>` : ''}
        <strong>${fa(effPrice)} <small>تومان</small></strong>
      </div>
      <button type="button" class="pp-add-primary" ${effStock <= 0 ? 'disabled' : ''} onclick="addPpToCart(false)">
        ${effStock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد</span>`}
      </button>
    </div>`;

  const siteTitle = (settings && settings.siteName) || 'لپ تاپ خانه';
  document.title = `خرید ${p.name} | ${siteTitle}`;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', `${p.name} (${p.brand}) — ${p.description || cm.fit} قیمت ${fa(effPrice)} تومان در ${siteTitle}.`);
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
      price: String(Math.round(Number(effPrice || 0) * 10)),
      availability: effStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
    }
  };
  schemaEl.textContent = JSON.stringify(productSchema);
  rvRating = 0;
  rvHoverRating = 0;
  bindProductInstallment(effProduct);
  loadProductQuestions(p.id);
  loadProductReviews(p.id, productSchema);

  if (!wasOpen || changedProduct) {
    page.scrollTop = 0;
    const h = page.querySelector('.pp-title');
    if (h) h.focus({ preventScroll: true });
  }
}

// ماشین حساب پیش‌پرداخت و اقساط (هماهنگ با تنظیمات پنل ادمین)
let ppInstMonth = 0;
function getInstallmentCfg() {
  const s = settings || {};
  const months = String(s.installmentMonthsList || '6,12,18,24')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/،/g, ',')
    .split(/[\s,]+/)
    .map((x) => Math.round(Number(x)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 60);
  const uniq = [...new Set(months)].sort((a, b) => a - b).slice(0, 6);
  const minDown = Math.min(90, Math.max(0, Number.isFinite(Number(s.installmentMinDownPct)) ? Math.round(Number(s.installmentMinDownPct)) : 20));
  const maxDown = Math.min(95, Math.max(minDown, Number.isFinite(Number(s.installmentMaxDownPct)) ? Math.round(Number(s.installmentMaxDownPct)) : 80));
  const defaultDown = Math.min(maxDown, Math.max(minDown, Number.isFinite(Number(s.installmentDefaultDownPct)) ? Math.round(Number(s.installmentDefaultDownPct)) : 30));
  return {
    enabled: s.installmentEnabled !== false,
    formula: s.installmentFormula === 'compound' ? 'compound' : 'flat',
    monthlyRate: Number.isFinite(Number(s.installmentMonthlyRate)) ? Math.max(0, Number(s.installmentMonthlyRate)) : 2.5,
    feePct: Number.isFinite(Number(s.installmentFeePct)) ? Math.max(0, Number(s.installmentFeePct)) : 0,
    minDown,
    maxDown,
    defaultDown,
    months: uniq.length ? uniq : [6, 12, 18, 24],
    minPrice: Number.isFinite(Number(s.installmentMinPrice)) ? Math.max(0, Math.round(Number(s.installmentMinPrice))) : 0,
    rounding: [1, 1000, 10000, 50000, 100000].includes(Number(s.installmentRounding)) ? Number(s.installmentRounding) : 10000,
    note: s.installmentNote || 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.'
  };
}
function instRoundStep(val, step) {
  return step > 1 ? Math.round(val / step) * step : Math.round(val);
}
function calcInstallment(price, downPct, months, cfg) {
  const safePrice = Math.max(0, Number(price) || 0);
  const step = cfg.rounding || 10000;
  const downPayment = Math.min(safePrice, Math.max(0, instRoundStep((safePrice * downPct) / 100, step)));
  const principal = Math.max(0, safePrice - downPayment);
  const rate = Math.max(0, cfg.monthlyRate) / 100;
  const feeAmount = principal * (Math.max(0, cfg.feePct) / 100);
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
  const monthly = instRoundStep(rawMonthly, step);
  const totalPayable = downPayment + monthly * months;
  const totalProfit = Math.max(0, totalPayable - safePrice);
  return { downPayment, principal, monthly, totalProfit, totalPayable };
}
function isInstallmentAvailable(p, cfg) {
  return !!(cfg.enabled && p && Number(p.price) > 0 && Number(p.price) >= cfg.minPrice);
}
function installmentHintHtml(p) {
  const cfg = getInstallmentCfg();
  if (!isInstallmentAvailable(p, cfg)) return '';
  const longest = cfg.months[cfg.months.length - 1];
  const est = calcInstallment(p.price, cfg.defaultDown, longest, cfg);
  return `<button type="button" class="pp-inst-hint" onclick="document.getElementById('ppInstallment')?.scrollIntoView({behavior:'smooth',block:'center'})">
    <span>خرید اقساطی از حدود <b>${fa(est.monthly)}</b> تومان در ماه</span>
    <span class="pp-inst-hint-cta">محاسبه اقساط${svgIcon('arrow-left', 'ui-ic ui-ic-xs')}</span>
  </button>`;
}
function installmentSectionHtml(p, phone) {
  const cfg = getInstallmentCfg();
  if (!isInstallmentAvailable(p, cfg)) return '';
  const activeMonth = cfg.months.includes(ppInstMonth) ? ppInstMonth : (cfg.months.includes(12) ? 12 : cfg.months[0]);
  ppInstMonth = activeMonth;
  const res = calcInstallment(p.price, cfg.defaultDown, activeMonth, cfg);
  const formulaLabel = cfg.formula === 'compound' ? 'کاهنده بانکی' : 'ساده ماهانه';
  const rateMeta = cfg.monthlyRate > 0 ? `${cfg.monthlyRate.toLocaleString('fa-IR')}٪ ماهانه · ${formulaLabel}` : 'بدون سود';
  const feeMeta = cfg.feePct > 0 ? ` + ${cfg.feePct.toLocaleString('fa-IR')}٪ کارمزد` : '';
  return `<section id="ppInstallment" class="pp-section pp-inst" aria-label="ماشین حساب پیش‌پرداخت و اقساط">
    <div class="pp-section-head">
      <div>
        <h3>ماشین حساب پیش‌پرداخت و اقساط</h3>
        <p class="pp-section-desc">پیش‌پرداخت و مدت بازپرداخت را تغییر دهید تا مبلغ تقریبی هر قسط بلافاصله محاسبه شود.</p>
      </div>
      <span class="pp-inst-rate">${esc(rateMeta + feeMeta)}</span>
    </div>
    <div class="pp-inst-card">
      <div class="pp-inst-controls">
        <div class="pp-inst-group">
          <div class="pp-inst-label-row">
            <label for="ppInstSlider">میزان پیش‌پرداخت</label>
            <strong id="ppInstDownPct">${fa(cfg.defaultDown)}٪</strong>
          </div>
          <input id="ppInstSlider" class="pp-inst-slider" type="range" min="${cfg.minDown}" max="${cfg.maxDown}" step="5" value="${cfg.defaultDown}" aria-label="درصد پیش‌پرداخت">
          <div class="pp-inst-bounds">
            <span>حداقل ${fa(cfg.minDown)}٪</span>
            <span id="ppInstDownHint">${fa(res.downPayment)} تومان</span>
            <span>حداکثر ${fa(cfg.maxDown)}٪</span>
          </div>
        </div>
        <div class="pp-inst-group">
          <span class="pp-inst-sub-lbl">مدت بازپرداخت</span>
          <div id="ppInstMonths" class="pp-inst-months" role="group" aria-label="انتخاب تعداد اقساط">
            ${cfg.months.map((m) => `<button type="button" class="${m === activeMonth ? 'active' : ''}" data-month="${m}" aria-pressed="${m === activeMonth}">${fa(m)} ماه</button>`).join('')}
          </div>
        </div>
        <div class="pp-inst-foot">
          <p class="pp-inst-note">${esc(cfg.note)}</p>
          ${phone ? `<a href="${phoneHref(phone)}" class="pp-inst-call">${svgIcon('phone', 'ui-ic ui-ic-xs')}<span>مشاوره اقساطی</span></a>` : ''}
        </div>
      </div>
      <div class="pp-inst-summary" aria-live="polite">
        <div class="pp-inst-monthly">
          <span>مبلغ تقریبی هر قسط</span>
          <strong id="ppInstMonthly">${fa(res.monthly)} <small>تومان / ماه</small></strong>
        </div>
        <dl class="pp-inst-rows">
          <div><dt>قیمت نقدی</dt><dd id="ppInstCashPrice">${fa(p.price)} تومان</dd></div>
          <div><dt>پیش‌پرداخت</dt><dd id="ppInstDownVal">${fa(res.downPayment)} تومان</dd></div>
          <div><dt>مبلغ باقی‌مانده (تسهیلات)</dt><dd id="ppInstPrincipal">${fa(res.principal)} تومان</dd></div>
          <div><dt>سود و کارمزد کل</dt><dd id="ppInstProfit">${fa(res.totalProfit)} تومان</dd></div>
          <div class="total"><dt>جمع کل پرداختی</dt><dd id="ppInstTotal">${fa(res.totalPayable)} تومان</dd></div>
        </dl>
      </div>
    </div>
  </section>`;
}
function bindProductInstallment(p) {
  ppInstUpdatePrice = null;
  const slider = document.getElementById('ppInstSlider');
  const monthsWrap = document.getElementById('ppInstMonths');
  if (!slider || !monthsWrap) return;
  const cfg = getInstallmentCfg();
  let currentPrice = Number(p.price) || 0;
  const update = () => {
    const downPct = Number(slider.value);
    const res = calcInstallment(currentPrice, downPct, ppInstMonth, cfg);
    const pctEl = document.getElementById('ppInstDownPct');
    const hintEl = document.getElementById('ppInstDownHint');
    const cashEl = document.getElementById('ppInstCashPrice');
    const monthlyEl = document.getElementById('ppInstMonthly');
    const downEl = document.getElementById('ppInstDownVal');
    const prinEl = document.getElementById('ppInstPrincipal');
    const profEl = document.getElementById('ppInstProfit');
    const totEl = document.getElementById('ppInstTotal');
    if (pctEl) pctEl.textContent = `${fa(downPct)}٪`;
    if (hintEl) hintEl.textContent = `${fa(res.downPayment)} تومان`;
    if (cashEl) cashEl.textContent = `${fa(currentPrice)} تومان`;
    if (monthlyEl) monthlyEl.innerHTML = `${fa(res.monthly)} <small>تومان / ماه</small>`;
    if (downEl) downEl.textContent = `${fa(res.downPayment)} تومان`;
    if (prinEl) prinEl.textContent = `${fa(res.principal)} تومان`;
    if (profEl) profEl.textContent = `${fa(res.totalProfit)} تومان`;
    if (totEl) totEl.textContent = `${fa(res.totalPayable)} تومان`;
  };
  ppInstUpdatePrice = (nextPrice) => {
    currentPrice = Math.max(0, Number(nextPrice) || 0);
    update();
  };
  slider.addEventListener('input', update);
  monthsWrap.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      ppInstMonth = Number(btn.dataset.month);
      monthsWrap.querySelectorAll('button').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      update();
    });
  });
}

let rvRating = 0;
let rvHoverRating = 0;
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
function paintReviewStars() {
  const active = rvHoverRating > 0 ? rvHoverRating : rvRating;
  const picker = document.querySelector('.rv-star-picker');
  if (picker) picker.classList.toggle('hovering', rvHoverRating > 0);
  document.querySelectorAll('.rv-star-picker button').forEach((btn) => {
    const star = Number(btn.dataset.star);
    const isLit = active > 0 && star <= active;
    const isSelected = rvRating > 0 && star <= rvRating;
    btn.classList.toggle('on', isSelected);
    btn.classList.toggle('hover', rvHoverRating > 0 && isLit);
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });
}
function hoverReviewStar(n) {
  rvHoverRating = n >= 1 && n <= 5 ? Number(n) : 0;
  paintReviewStars();
}
function setReviewStar(n) {
  const val = Number(n);
  rvRating = val >= 1 && val <= 5 ? Math.round(val) : 0;
  rvHoverRating = 0;
  paintReviewStars();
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
  if (rvRating < 1 || rvRating > 5) { showMsg('لطفاً ابتدا امتیاز خود را از ۱ تا ۵ ستاره انتخاب کنید.', true); return; }
  if (comment.length < 5) { showMsg('متن نظر باید حداقل ۵ کاراکتر باشد.', true); return; }
  if (btn) btn.disabled = true;
  try {
    const res = await api('/reviews', {
      method: 'POST',
      body: JSON.stringify({ productId: Number(productId), authorName, rating: rvRating, comment })
    });
    authorEl.value = '';
    commentEl.value = '';
    setReviewStar(0);
    showMsg(res.message || 'نظر شما ثبت شد و پس از تایید مدیر نمایش داده می‌شود.');
  } catch (err) {
    showMsg(err.message || 'ثبت نظر ناموفق بود.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadProductQuestions(productId) {
  const wrap = document.getElementById('qaListWrap');
  const meta = document.getElementById('qaSummaryMeta');
  if (!wrap || !meta) return;
  try {
    const data = await api(`/questions?productId=${encodeURIComponent(productId)}`);
    if (ppProductId !== productId) return;
    const items = Array.isArray(data.items) ? data.items : [];
    const count = Number(data.count || items.length);
    meta.textContent = count > 0
      ? `${fa(count)} پرسش فنی پاسخ‌داده‌شده توسط تیم کارشناسی`
      : 'سوالی درباره ارتقای رم، پورت‌ها یا سازگاری دارید؟ اولین پرسش را ثبت کنید.';
    wrap.innerHTML = items.length
      ? items.map((q) => `
          <article class="qa-item">
            <div class="qa-q">
              <span class="qa-badge q" aria-hidden="true">س</span>
              <div class="qa-body">
                <p class="qa-text">${esc(q.question)}</p>
                <small class="qa-meta">${esc(q.author_name)}${q.created_at ? ` · ${esc(fmtReviewDate(q.created_at))}` : ''}</small>
              </div>
            </div>
            ${q.answer ? `
            <div class="qa-a">
              <span class="qa-badge a" aria-hidden="true">پ</span>
              <div class="qa-body">
                <p class="qa-text">${esc(q.answer)}</p>
                <small class="qa-meta">${esc(q.answered_by || 'تیم فنی فروشگاه')}${q.answered_at ? ` · ${esc(fmtReviewDate(q.answered_at))}` : ''}</small>
              </div>
            </div>` : ''}
          </article>`).join('')
      : '<div class="rv-empty">هنوز پرسش فنی برای این محصول ثبت نشده است.</div>';

    const answered = items.filter((q) => q.answer && String(q.answer).trim());
    const oldFaq = document.getElementById('dynamicQaSchema');
    if (answered.length) {
      let faqEl = oldFaq;
      if (!faqEl) {
        faqEl = document.createElement('script');
        faqEl.id = 'dynamicQaSchema';
        faqEl.type = 'application/ld+json';
        document.head.appendChild(faqEl);
      }
      faqEl.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: answered.slice(0, 10).map((q) => ({
          '@type': 'Question',
          name: q.question,
          acceptedAnswer: { '@type': 'Answer', text: q.answer }
        }))
      });
    } else if (oldFaq) {
      oldFaq.remove();
    }
  } catch (err) {
    if (ppProductId !== productId) return;
    meta.textContent = 'دریافت پرسش‌ها انجام نشد.';
    wrap.innerHTML = '<div class="rv-empty">خطا در بارگذاری پرسش و پاسخ. کمی بعد دوباره تلاش کنید.</div>';
  }
}

async function submitProductQuestion(e, productId) {
  e.preventDefault();
  const authorEl = document.getElementById('qaAuthor');
  const qEl = document.getElementById('qaQuestion');
  const msgEl = document.getElementById('qaMsg');
  const btn = document.getElementById('qaSubmitBtn');
  if (!authorEl || !qEl || !msgEl) return;
  const authorName = authorEl.value.trim();
  const question = qEl.value.trim();
  const showMsg = (txt, isErr = false) => {
    msgEl.textContent = txt;
    msgEl.classList.toggle('err', isErr);
    msgEl.classList.remove('hidden');
  };
  if (authorName.length < 2) { showMsg('نام باید حداقل ۲ کاراکتر باشد.', true); return; }
  if (question.length < 8) { showMsg('متن پرسش باید حداقل ۸ کاراکتر باشد.', true); return; }
  if (btn) btn.disabled = true;
  try {
    const res = await api('/questions', {
      method: 'POST',
      body: JSON.stringify({ productId: Number(productId), authorName, question })
    });
    authorEl.value = '';
    qEl.value = '';
    showMsg(res.message || 'پرسش فنی شما ثبت شد و پس از پاسخ کارشناس و تایید مدیر نمایش داده می‌شود.');
  } catch (err) {
    showMsg(err.message || 'ثبت پرسش ناموفق بود.', true);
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
  if (!product) return;
  const defV = getDefaultVariant(product);
  const effStock = getEffectiveStock(product, defV);
  if (effStock <= 0) return;
  const key = makeCartKey(id, defV ? defV.id : null);
  if ((cart[key] || 0) >= effStock) { showToast('بیشتر از موجودی انبار نمی‌شود'); return; }
  cart[key] = (cart[key] || 0) + 1;
  updateCart();
  showToast('به سبد خرید اضافه شد');
  if (open) setTimeout(() => toggleCart(true), 320);
}
function changeQty(key, d) {
  const k = String(key);
  const { productId, variantId } = parseCartKey(k);
  const p = products.find((x) => x.id === productId);
  const v = getVariantById(p, variantId);
  const effStock = getEffectiveStock(p, v);
  if (d > 0 && p && (cart[k] || 0) >= effStock) { showToast('بیشتر از موجودی انبار نمی‌شود'); return; }
  cart[k] = (cart[k] || 0) + d;
  if (cart[k] <= 0) delete cart[k];
  updateCart();
}
function removeItem(key) { delete cart[String(key)]; updateCart(); }

function updateCart() {
  try { localStorage.setItem('lk-cart', JSON.stringify(cart)); } catch (e) {}
  const keys = Object.keys(cart).filter((k) => cart[k] > 0);
  let total = 0;
  document.getElementById('cartCount').innerText = fa(keys.reduce((s, k) => s + cart[k], 0));
  document.getElementById('cartItems').innerHTML = keys.length
    ? keys
        .map((k) => {
          const { productId, variantId } = parseCartKey(k);
          const p = products.find((x) => x.id === productId);
          if (!p) return '';
          const v = getVariantById(p, variantId);
          const effPrice = getEffectivePrice(p, v);
          total += effPrice * cart[k];
          const vHtml = v ? `<div class="cart-variant">${esc(variantLabelText(v))}</div>` : '';
          const safeKey = esc(k);
          return `<div class="cart-item"><div><b>${esc(p.name)}</b>${vHtml}<small>${fa(effPrice)} تومان</small>
            <div class="qty"><button type="button" onclick="changeQty('${safeKey}',1)" aria-label="افزایش تعداد">${svgIcon('plus', 'ui-ic ui-ic-xs')}</button><span>${fa(cart[k])}</span><button type="button" onclick="changeQty('${safeKey}',-1)" aria-label="کاهش تعداد">${svgIcon('minus', 'ui-ic ui-ic-xs')}</button></div>
          </div><button type="button" class="del-btn" onclick="removeItem('${safeKey}')" aria-label="حذف از سبد">${svgIcon('trash', 'ui-ic ui-ic-sm')}</button></div>`;
        })
        .join('')
    : '<p style="color:var(--muted)">سبد خرید شما خالی است.</p>';
  document.getElementById('cartTotal').innerText = fa(total) + ' تومان';
  document.getElementById('checkoutForm').classList.toggle('hidden', keys.length === 0);
  document.getElementById('checkoutBtn').style.display = keys.length === 0 ? 'none' : '';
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
    const items = ids.map((k) => {
      const { productId, variantId } = parseCartKey(k);
      const item = { productId, quantity: cart[k] };
      if (variantId) item.variantId = variantId;
      return item;
    });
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
// مودال «ورود کاربر»: پیش‌فرض ورود کاربران عادی، دکمه «ورود همکار» در بالا، و بخش ثبت‌نام در پایین (پیش‌فرض کاربر عادی + دکمه فرم ثبت‌نام همکار)
let CUSTOMER_TOKEN = null;
let CURRENT_CUSTOMER = null;

function acctToEnDigits(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function setAcctMsg(id, text, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'acct-msg' + (type ? ` ${type}` : '');
  el.textContent = text || '';
}

function switchRegMode(mode) {
  const isPartner = mode === 'partner';
  const userForm = document.getElementById('acctUserRegForm');
  const partnerForm = document.getElementById('acctPartnerRegForm');
  const title = document.getElementById('acctRegTitle');
  const btn = document.getElementById('acctRegSwitchBtn');
  if (userForm) userForm.classList.toggle('hidden', isPartner);
  if (partnerForm) partnerForm.classList.toggle('hidden', !isPartner);
  if (title) title.textContent = isPartner ? 'ثبت‌نام همکار (درخواست همکاری)' : 'ثبت‌نام کاربر عادی';
  if (btn) {
    btn.textContent = isPartner ? 'بازگشت به ثبت‌نام کاربر عادی' : 'فرم ثبت‌نام همکار';
    btn.dataset.mode = isPartner ? 'partner' : 'user';
  }
  setAcctMsg('acctUserRegMsg', '', '');
  setAcctMsg('acctPartnerRegMsg', '', '');
}

function openAccountModal() {
  if (CURRENT_CUSTOMER && CUSTOMER_TOKEN) {
    renderCustomerAccountView();
  } else {
    document.getElementById('modalContent').innerHTML = `
      <h2>${svgIcon('user', 'ui-ic ui-ic-lg')}<span>حساب کاربری</span></h2>
      <div class="acct-top-bar">
        <span>فروشنده یا همکار فروشگاه هستید؟</span>
        <a class="acct-partner-btn" href="/partner">${svgIcon('user', 'ui-ic ui-ic-xs')}<span>ورود همکار</span>${svgIcon('arrow-left', 'ui-ic ui-ic-xs')}</a>
      </div>

      <div class="acct-sec-head">
        <span class="acct-sec-title">ورود کاربران عادی</span>
      </div>
      <form id="acctUserLoginForm" class="acct-form" autocomplete="on">
        <div class="acct-grid-2">
          <div class="acct-field">
            <label for="acctLoginPhone">شماره موبایل</label>
            <input id="acctLoginPhone" type="tel" inputmode="tel" dir="ltr" maxlength="20" required placeholder="09123456789" autocomplete="username">
          </div>
          <div class="acct-field">
            <label for="acctLoginPass">رمز عبور</label>
            <input id="acctLoginPass" type="password" dir="ltr" maxlength="200" required placeholder="••••••••" autocomplete="current-password">
          </div>
        </div>
        <div id="acctLoginMsg" class="acct-msg" role="alert"></div>
        <button type="submit" class="btn primary full" id="acctLoginBtn">ورود</button>
      </form>

      <div class="acct-divider">ثبت‌نام</div>

      <div class="acct-sec-head">
        <span class="acct-sec-title" id="acctRegTitle">ثبت‌نام کاربر عادی</span>
        <button type="button" class="acct-switch-btn" id="acctRegSwitchBtn" data-mode="user">فرم ثبت‌نام همکار</button>
      </div>

      <form id="acctUserRegForm" class="acct-form" autocomplete="on">
        <div class="acct-grid-2">
          <div class="acct-field">
            <label for="acctUserName">نام و نام خانوادگی *</label>
            <input id="acctUserName" type="text" maxlength="80" required placeholder="علی رضایی">
          </div>
          <div class="acct-field">
            <label for="acctUserPhone">شماره موبایل *</label>
            <input id="acctUserPhone" type="tel" inputmode="tel" dir="ltr" maxlength="20" required placeholder="09123456789">
          </div>
        </div>
        <div class="acct-grid-2">
          <div class="acct-field">
            <label for="acctUserEmail">ایمیل (اختیاری)</label>
            <input id="acctUserEmail" type="email" dir="ltr" maxlength="120" placeholder="name@example.com">
          </div>
          <div class="acct-field">
            <label for="acctUserPass">رمز عبور (حداقل ۸ کاراکتر) *</label>
            <input id="acctUserPass" type="password" dir="ltr" minlength="8" maxlength="200" required autocomplete="new-password" placeholder="حداقل ۸ کاراکتر">
          </div>
        </div>
        <div id="acctUserRegMsg" class="acct-msg" role="alert"></div>
        <button type="submit" class="btn ghost full" id="acctUserRegBtn">ثبت‌نام کاربر عادی</button>
      </form>

      <form id="acctPartnerRegForm" class="acct-form hidden" autocomplete="on">
        <div class="acct-grid-2">
          <div class="acct-field">
            <label for="acctStore">نام فروشگاه / مجموعه *</label>
            <input id="acctStore" type="text" maxlength="100" required placeholder="فروشگاه رایانه نمونه">
          </div>
          <div class="acct-field">
            <label for="acctContact">نام و نام خانوادگی رابط *</label>
            <input id="acctContact" type="text" maxlength="80" required placeholder="علی رضایی">
          </div>
        </div>
        <div class="acct-grid-2">
          <div class="acct-field">
            <label for="acctPartnerPhone">شماره موبایل *</label>
            <input id="acctPartnerPhone" type="tel" inputmode="tel" dir="ltr" maxlength="20" required placeholder="09123456789">
          </div>
          <div class="acct-field">
            <label for="acctPartnerCity">شهر *</label>
            <input id="acctPartnerCity" type="text" maxlength="60" required placeholder="تهران">
          </div>
        </div>
        <div class="acct-field">
          <label for="acctPartnerPass">رمز عبور دلخواه (حداقل ۸ کاراکتر) *</label>
          <input id="acctPartnerPass" type="password" dir="ltr" minlength="8" maxlength="200" required autocomplete="new-password" placeholder="حداقل ۸ کاراکتر">
        </div>
        <div class="acct-field">
          <label for="acctPartnerNote">توضیح کوتاه (اختیاری)</label>
          <textarea id="acctPartnerNote" rows="2" maxlength="600" placeholder="مثلاً نوع فعالیت یا حجم خرید موردنظر"></textarea>
        </div>
        <div id="acctPartnerRegMsg" class="acct-msg" role="alert"></div>
        <button type="submit" class="btn primary full" id="acctPartnerRegBtn">ارسال درخواست همکاری</button>
      </form>

      <div class="acct-foot">
        <a href="/track" class="acct-admin-link">پیگیری سفارش</a>
      </div>`;

    document.getElementById('acctRegSwitchBtn')?.addEventListener('click', (e) => {
      switchRegMode(e.currentTarget.dataset.mode === 'partner' ? 'user' : 'partner');
    });
    document.getElementById('acctUserLoginForm')?.addEventListener('submit', submitCustomerLogin);
    document.getElementById('acctUserRegForm')?.addEventListener('submit', submitCustomerRegister);
    document.getElementById('acctPartnerRegForm')?.addEventListener('submit', submitAccountPartnerRegister);
  }
  document.getElementById('modal').classList.add('open');
  document.getElementById('overlay').style.display = 'block';
}

async function submitCustomerLogin(e) {
  e.preventDefault();
  setAcctMsg('acctLoginMsg', '', '');
  const btn = document.getElementById('acctLoginBtn');
  const phone = acctToEnDigits(document.getElementById('acctLoginPhone')?.value).trim();
  const password = document.getElementById('acctLoginPass')?.value || '';
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/customer-auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'ورود ناموفق بود.');
    CUSTOMER_TOKEN = data.token;
    CURRENT_CUSTOMER = data.customer;
    showToast(`خوش آمدید، ${CURRENT_CUSTOMER.name}`);
    renderCustomerAccountView();
  } catch (err) {
    setAcctMsg('acctLoginMsg', err.message || 'خطا در ورود به حساب', 'err');
    const pw = document.getElementById('acctLoginPass');
    if (pw) pw.value = '';
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function submitCustomerRegister(e) {
  e.preventDefault();
  setAcctMsg('acctUserRegMsg', '', '');
  const btn = document.getElementById('acctUserRegBtn');
  const payload = {
    name: (document.getElementById('acctUserName')?.value || '').trim(),
    phone: acctToEnDigits(document.getElementById('acctUserPhone')?.value).trim(),
    email: (document.getElementById('acctUserEmail')?.value || '').trim(),
    password: document.getElementById('acctUserPass')?.value || ''
  };
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/customer-auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'ثبت‌نام ناموفق بود.');
    CUSTOMER_TOKEN = data.token;
    CURRENT_CUSTOMER = data.customer;
    showToast('حساب کاربری شما با موفقیت ساخته شد');
    renderCustomerAccountView();
  } catch (err) {
    setAcctMsg('acctUserRegMsg', err.message || 'خطا در ثبت‌نام', 'err');
    const pw = document.getElementById('acctUserPass');
    if (pw) pw.value = '';
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function submitAccountPartnerRegister(e) {
  e.preventDefault();
  setAcctMsg('acctPartnerRegMsg', '', '');
  const btn = document.getElementById('acctPartnerRegBtn');
  const payload = {
    store_name: (document.getElementById('acctStore')?.value || '').trim(),
    contact_name: (document.getElementById('acctContact')?.value || '').trim(),
    phone: acctToEnDigits(document.getElementById('acctPartnerPhone')?.value).trim(),
    city: (document.getElementById('acctPartnerCity')?.value || '').trim(),
    password: document.getElementById('acctPartnerPass')?.value || '',
    note: (document.getElementById('acctPartnerNote')?.value || '').trim()
  };
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/partners/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'ثبت درخواست همکاری ناموفق بود.');
    setAcctMsg('acctPartnerRegMsg', data.message || 'درخواست همکاری شما با موفقیت ثبت شد. پس از تایید مدیر می‌توانید از دکمه «ورود همکار» وارد شوید.', 'ok');
    e.target.reset();
    showToast('درخواست همکاری با موفقیت ارسال شد');
  } catch (err) {
    setAcctMsg('acctPartnerRegMsg', err.message || 'خطا در ارسال درخواست همکاری', 'err');
    const pw = document.getElementById('acctPartnerPass');
    if (pw) pw.value = '';
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function renderCustomerAccountView() {
  if (!CURRENT_CUSTOMER || !CUSTOMER_TOKEN) return;
  document.getElementById('modalContent').innerHTML = `
    <h2>${svgIcon('user', 'ui-ic ui-ic-lg')}<span>سلام، ${esc(CURRENT_CUSTOMER.name)}</span></h2>
    <div class="acct-top-bar">
      <span dir="ltr">${esc(CURRENT_CUSTOMER.phone)}</span>
      <a class="acct-partner-btn" href="/partner">${svgIcon('user', 'ui-ic ui-ic-xs')}<span>ورود همکار</span></a>
    </div>
    <div class="acct-sec-head">
      <span class="acct-sec-title">سفارش‌های من</span>
      <a href="/track" class="acct-admin-link">پیگیری با کد</a>
    </div>
    <div id="acctOrdersWrap" class="acct-order-list"><p style="margin:0;font-size:13px">در حال دریافت سفارش‌ها...</p></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button type="button" class="btn ghost full" id="acctLogoutBtn">خروج از حساب</button>
    </div>`;
  document.getElementById('acctLogoutBtn')?.addEventListener('click', () => {
    CUSTOMER_TOKEN = null;
    CURRENT_CUSTOMER = null;
    openAccountModal();
    showToast('از حساب کاربری خارج شدید');
  });
  const wrap = document.getElementById('acctOrdersWrap');
  try {
    const res = await fetch('/api/customer-auth/orders', {
      headers: { Authorization: 'Bearer ' + CUSTOMER_TOKEN }
    });
    if (res.status === 401) {
      CUSTOMER_TOKEN = null;
      CURRENT_CUSTOMER = null;
      openAccountModal();
      return;
    }
    const orders = await res.json();
    if (!Array.isArray(orders) || !orders.length) {
      if (wrap) wrap.innerHTML = '<p style="margin:0;font-size:13px">هنوز سفارشی با این حساب ثبت نشده است.</p>';
      return;
    }
    if (wrap) {
      wrap.innerHTML = orders.map((o) => `
        <div class="acct-order-card">
          <div class="acct-order-top">
            <b>${esc(o.order_number)}</b>
            <span class="acct-order-status">${esc(o.status)}</span>
          </div>
          <div style="color:var(--muted);margin-bottom:3px">${(o.items || []).map((it) => `${esc(it.product_name)} ×${fa(it.quantity)}`).join('، ') || '—'}</div>
          <div><b>${fa(o.total_amount)}</b> تومان</div>
        </div>`).join('');
    }
  } catch (err) {
    if (wrap) wrap.innerHTML = '<p style="margin:0;font-size:13px">خطا در دریافت سفارش‌ها.</p>';
  }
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
      defaultTheme: 'light', showBrands: true, showFeatures: true, showStats: true, showSellButton: true, showHeroBtn1: true, showInStockFilter: false,
      installmentEnabled: true, installmentFormula: 'flat', installmentMonthlyRate: 2.5,
      installmentMinDownPct: 20, installmentMaxDownPct: 80, installmentDefaultDownPct: 30,
      installmentMonthsList: '6,12,18,24', installmentFeePct: 0, installmentMinPrice: 0,
      installmentRounding: 10000, installmentNote: 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.'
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
  loadBuyingGuides();
  if (location.hash === '#advice') {
    window.location.replace('/advice');
  }
}

const GUIDE_CAT_LABELS = {
  guide: 'راهنمای خرید',
  comparison: 'مقایسه تخصصی',
  student: 'دانشجویی',
  gaming: 'گیمینگ',
  engineering: 'مهندسی و برنامه‌نویسی',
  work: 'اداری و اولترابوک'
};

async function loadBuyingGuides() {
  const wrap = document.getElementById('guidesGrid');
  const section = document.getElementById('guidesSection');
  if (!wrap || !section) return;
  try {
    const res = await fetch('/api/articles?limit=4');
    if (!res.ok) return;
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) {
      section.style.display = 'none';
      return;
    }
    wrap.innerHTML = items.map((a) => `
      <article class="blog-card">
        <a href="/blog/${encodeURIComponent(a.slug)}" class="blog-card-media">
          ${a.cover_image ? `<img src="${esc(a.cover_image)}" alt="${esc(a.title)}" loading="lazy" decoding="async">` : ''}
        </a>
        <div class="blog-card-body">
          <div class="blog-card-meta">
            <span>${esc(GUIDE_CAT_LABELS[a.category] || 'راهنمای خرید')}</span>
            <span aria-hidden="true">·</span>
            <span>${fa(a.read_time_min || 5)} دقیقه مطالعه</span>
          </div>
          <h3><a href="/blog/${encodeURIComponent(a.slug)}">${esc(a.title)}</a></h3>
          <p>${esc(a.excerpt || '')}</p>
          <div class="blog-card-foot">
            <small>${esc(a.author_name || '')}</small>
            <a href="/blog/${encodeURIComponent(a.slug)}" class="blog-read-link">مطالعه و مقایسه ←</a>
          </div>
        </div>
      </article>`).join('');
  } catch (_) {}
}

boot();
