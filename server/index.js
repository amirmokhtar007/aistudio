// server/index.js
// نقطه‌ی ورود سرور. فایل‌های public/ را سرو می‌کند و API زیر /api را فعال می‌سازد.

require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');

const { securityHeaders, noStore, corsOptions } = require('./middleware/security');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const customerRoutes = require('./routes/customers');
const settingsRoutes = require('./routes/settings');
const statsRoutes = require('./routes/stats');
const reviewRoutes = require('./routes/reviews');

// کلید امضای توکن ورود: در production کلید پیش‌فرض/کوتاه پذیرفته نمی‌شود
const DEFAULT_SECRET = 'change-this-secret-key-before-deploy';
const secret = process.env.JWT_SECRET;
if (!secret || secret === DEFAULT_SECRET || secret.length < 32) {
  if (process.env.NODE_ENV === 'production') {
    console.error('✖ JWT_SECRET تنظیم نشده، پیش‌فرض است یا کمتر از ۳۲ کاراکتر است. در production اجرا متوقف شد.');
    console.error('  با دستور «openssl rand -hex 32» یک کلید بسازید و در .env بگذارید.');
    process.exit(1);
  }
  console.warn('⚠️  JWT_SECRET تنظیم نشده یا ضعیف است؛ یک کلید تصادفی موقت ساخته شد (با هر ری‌استارت باید دوباره وارد پنل شوید).');
  process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
}

const app = express();
app.disable('x-powered-by');
// فقط اگر پشت Nginx یا پروکسی هستید، TRUST_PROXY=1 بگذارید تا IP واقعی کاربر خوانده شود
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
app.use(securityHeaders);
// CORS فقط برای دامنه‌های مجاز (ALLOWED_ORIGINS / PUBLIC_HOST) باز است
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));

// پاسخ‌های API (سفارش‌ها، مشتریان، آمار) نباید در کش مرورگر یا پروکسی بمانند
app.use('/api', noStore);

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/reviews', reviewRoutes);

// مسیر ناشناخته‌ی API باید JSON برگرداند، نه صفحه‌ی HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد.' });
});

function getSeoSettings() {
  const db = require('./db');
  const row = db.prepare('SELECT site_name, email, phone, seo_title, seo_description, seo_keywords, seo_canonical_url, seo_og_image, seo_robots, seo_google_verification FROM site_settings WHERE id = 1').get() || {};
  return {
    siteName: row.site_name || 'لپ تاپ خانه',
    email: row.email || '',
    phone: row.phone || '',
    seoTitle: row.seo_title || `${row.site_name || 'لپ تاپ خانه'} | فروشگاه تخصصی لپ‌تاپ`,
    seoDescription: row.seo_description || 'فروشگاه تخصصی لپ‌تاپ خانه: بررسی، مقایسه و خرید لپ‌تاپ‌های گیمینگ، مهندسی، اداری، اولترابوک و دانشجویی با گارانتی معتبر و مشاوره تخصصی خرید.',
    seoKeywords: row.seo_keywords || '',
    seoCanonicalUrl: String(row.seo_canonical_url || '').trim().replace(/\/+$/, ''),
    seoOgImage: String(row.seo_og_image || '/images/day.webp').trim(),
    seoRobots: row.seo_robots || 'index, follow',
    seoGoogleVerification: String(row.seo_google_verification || '').trim()
  };
}
function resolveAbsoluteUrl(baseUrl, target, fallback = '/images/day.webp') {
  const raw = target || fallback;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${baseUrl}${raw.startsWith('/') ? '' : '/'}${raw}`;
}
function extraSeoMetaTags(seo) {
  const tags = [];
  if (seo.seoKeywords) tags.push(`<meta name="keywords" content="${escapeHtml(seo.seoKeywords)}">`);
  if (seo.seoGoogleVerification) tags.push(`<meta name="google-site-verification" content="${escapeHtml(seo.seoGoogleVerification)}">`);
  return tags.length ? '\n' + tags.join('\n') : '';
}
function getBaseUrl(req) {
  const seo = getSeoSettings();
  if (seo.seoCanonicalUrl && /^https?:\/\//i.test(seo.seoCanonicalUrl)) {
    return seo.seoCanonicalUrl;
  }
  return (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}

function sendHtmlWithSeo(req, res, fileName, { title, desc, pathSuffix }) {
  const filePath = path.join(__dirname, '..', 'public', fileName);
  const seo = getSeoSettings();
  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}${pathSuffix}`;
  const ogImg = resolveAbsoluteUrl(baseUrl, seo.seoOgImage);
  let html = fs.readFileSync(filePath, 'utf8');
  if (title) {
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
    html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escapeHtml(title)}$2`);
    html = html.replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${escapeHtml(title)}$2`);
  }
  if (desc) {
    html = html.replace(/(<meta name="description" content=")[^"]*(")/, `$1${escapeHtml(desc)}$2`);
    html = html.replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${escapeHtml(desc)}$2`);
    html = html.replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${escapeHtml(desc)}$2`);
  }
  html = html.replace(/(<meta property="og:site_name" content=")[^"]*(")/, `$1${escapeHtml(seo.siteName)}$2`);
  html = html.replace(/(<meta name="robots" content=")[^"]*(")/, `$1${escapeHtml(seo.seoRobots)}$2`);
  html = html.replace(/(<link rel="canonical"[^>]*href=")[^"]*(")/, `$1${escapeHtml(canonicalUrl)}$2`);
  html = html.replace(/(<meta property="og:url"[^>]*content=")[^"]*(")/, `$1${escapeHtml(canonicalUrl)}$2`);
  html = html.replace(/(<meta property="og:image"[^>]*content=")[^"]*(")/, `$1${escapeHtml(ogImg)}$2`);
  html = html.replace(/(<meta name="twitter:image"[^>]*content=")[^"]*(")/, `$1${escapeHtml(ogImg)}$2`);
  const extra = extraSeoMetaTags(seo);
  if (extra) html = html.replace('</head>', `${extra}\n</head>`);
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(html);
}

// صفحه اصلی با اعمال زنده تنظیمات سئو از پنل مدیریت
app.get(['/', '/index.html'], (req, res) => {
  const seo = getSeoSettings();
  sendHtmlWithSeo(req, res, 'index.html', {
    title: seo.seoTitle,
    desc: seo.seoDescription,
    pathSuffix: '/'
  });
});

// مسیر تمیز و سئو-محور صفحه مشاوره تخصصی خرید لپ‌تاپ
app.get(['/advice', '/advice/'], (req, res) => {
  const seo = getSeoSettings();
  sendHtmlWithSeo(req, res, 'advice.html', {
    title: `مشاوره تخصصی خرید لپ‌تاپ | ${seo.siteName}`,
    desc: '',
    pathSuffix: '/advice'
  });
});

// صفحه پیگیری سفارش با کد رهگیری
app.get(['/track', '/track/'], (req, res) => {
  const seo = getSeoSettings();
  sendHtmlWithSeo(req, res, 'track.html', {
    title: `پیگیری سفارش | ${seo.siteName}`,
    desc: '',
    pathSuffix: '/track'
  });
});

// جلوگیری از ایندکس‌شدن پنل مدیریت توسط موتورهای جستجو
app.use('/admin.html', (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// جلوگیری از خطای 404 برای favicon.ico
app.get('/favicon.ico', (req, res) => {
  res.type('image/svg+xml').send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#12b76a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/></svg>`);
});

function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeXml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const SEO_CAT_LABEL = {
  gaming: 'گیمینگ',
  work: 'اداری و حرفه‌ای',
  engineering: 'مهندسی و طراحی',
  ultrabook: 'اولترابوک',
  student: 'دانشجویی'
};
const SEO_CAT_META = {
  gaming: {
    title: 'لپ‌تاپ گیمینگ',
    desc: 'خرید انواع لپ‌تاپ گیمینگ با کارت گرافیک مجزای RTX، نرخ نوسازی بالا و سیستم خنک‌کننده قدرتمند به همراه گارانتی ۱۸ ماهه و ارسال سریع.'
  },
  work: {
    title: 'لپ‌تاپ اداری و حرفه‌ای',
    desc: 'بهترین لپ‌تاپ‌های اداری، مدیریتی و سازمانی با دوام باتری طولانی، کیبورد راحت و امنیت بالا مناسب کارهای روزانه و جلسات.'
  },
  engineering: {
    title: 'لپ‌تاپ مهندسی و طراحی',
    desc: 'خرید لپ‌تاپ‌های قدرتمند برای برنامه‌نویسی، رندرینگ، طراحی سه‌بعدی و نرم‌افزارهای مهندسی با رم بالا و نمایشگر دقیق.'
  },
  ultrabook: {
    title: 'اولترابوک',
    desc: 'انواع اولترابوک‌های باریک، سبک و کم‌صدا با شارژدهی طولانی؛ مناسب کاربرانی که حمل آسان و طراحی لوکس می‌خواهند.'
  },
  student: {
    title: 'لپ‌تاپ دانشجویی',
    desc: 'راهنمای خرید و قیمت لپ‌تاپ‌های دانشجویی خوش‌قیمت، سبک و سریع مناسب کلاس، تحقیق، وب‌گردی و استفاده روزمره.'
  }
};
const SEO_ROOM_MAP = { gaming: 'gaming', student: 'student', engineering: 'eng' };

function brandToSlug(brand) {
  return String(brand || '').trim().toLowerCase().replace(/\s+/g, '-');
}
function formatStorageShortFa(gb) {
  const n = Number(gb || 0);
  if (!n) return '';
  return n >= 1024 && n % 1024 === 0 ? `${(n / 1024).toLocaleString('fa-IR')}TB SSD` : `${n.toLocaleString('fa-IR')}GB SSD`;
}
function sortClauseForSeo(sort) {
  if (sort === 'cheap') return 'ORDER BY (stock > 0) DESC, price ASC';
  if (sort === 'expensive') return 'ORDER BY (stock > 0) DESC, price DESC';
  return 'ORDER BY (stock > 0) DESC, rate DESC';
}

function renderSsrFooter(siteName) {
  const db = require('./db');
  const row = db.prepare('SELECT phone, email, address FROM site_settings WHERE id = 1').get() || {};
  const phone = String(row.phone || '').trim();
  const email = String(row.email || '').trim();
  const address = String(row.address || '').trim();
  const contactRows = [
    phone ? `<div class="footer-contact-row"><span class="lbl">تلفن پشتیبانی</span><span class="val ltr">${escapeHtml(phone)}</span></div>` : '',
    email ? `<div class="footer-contact-row"><span class="lbl">ایمیل</span><span class="val ltr">${escapeHtml(email)}</span></div>` : '',
    address ? `<div class="footer-contact-row"><span class="lbl">نشانی</span><span class="val">${escapeHtml(address)}</span></div>` : '',
  ].filter(Boolean).join('');
  return `<footer>
  <div class="container">
    <div class="footer-grid">
      <div class="footer-about">
        <a href="/" class="footer-brand">
          <span class="footer-brand-ic" aria-hidden="true"><svg class="ui-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/></svg></span>
          <span>${escapeHtml(siteName)}</span>
        </a>
        <p class="footer-desc">مرجع تخصصی بررسی، مقایسه و خرید لپ‌تاپ در ایران با گارانتی معتبر و مشاوره خرید.</p>
        <div class="footer-trust">
          <span>ضمانت اصالت</span><span class="dot" aria-hidden="true"></span>
          <span>ارسال سریع</span><span class="dot" aria-hidden="true"></span>
          <span>مشاوره رایگان</span>
        </div>
      </div>
      <div>
        <b class="footer-col-title">دسته‌بندی‌ها</b>
        <ul class="footer-links">
          <li><a href="/category/gaming">گیمینگ</a></li>
          <li><a href="/category/student">دانشجویی</a></li>
          <li><a href="/category/work">اداری</a></li>
          <li><a href="/category/engineering">مهندسی</a></li>
        </ul>
      </div>
      <div>
        <b class="footer-col-title">دسترسی سریع</b>
        <ul class="footer-links">
          <li><a href="/">صفحه اصلی</a></li>
          <li><a href="/#products">محصولات</a></li>
          <li><a href="/advice">مشاوره تخصصی</a></li>
          <li><a href="/track">پیگیری سفارش</a></li>
        </ul>
      </div>
      <div>
        <b class="footer-col-title">تماس با ما</b>
        <div class="footer-contact">${contactRows}</div>
      </div>
    </div>
    <div class="footer-bottom">
      <p class="copy">© ۱۴۰۵ ${escapeHtml(siteName)} — تمامی حقوق محفوظ است.</p>
      <a href="#top" class="footer-top-link">بازگشت به بالا<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg></a>
    </div>
  </div>
</footer>`;
}

function renderCollectionPage(req, res, { mode, slug, h1, title, desc, items, currentCat, currentBrand, siteName, allBrands, roomKey }) {
  const baseUrl = getBaseUrl(req);
  const pathPrefix = mode === 'category' ? `/category/${encodeURIComponent(slug)}` : `/brand/${encodeURIComponent(slug)}`;
  const canonicalUrl = `${baseUrl}${pathPrefix}`;
  const sort = ['cheap', 'expensive', 'popular'].includes(req.query.sort) ? req.query.sort : 'popular';
  const coverImg = items[0] && items[0].image
    ? (items[0].image.startsWith('http') ? items[0].image : `${baseUrl}${items[0].image.startsWith('/') ? '' : '/'}${items[0].image}`)
    : `${baseUrl}/images/rooms/${roomKey || 'office'}-day.webp`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: h1,
        description: desc,
        url: canonicalUrl,
        inLanguage: 'fa',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: items.length,
          itemListElement: items.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${baseUrl}/product/${p.id}`,
            name: p.name
          }))
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: siteName, item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: h1, item: canonicalUrl }
        ]
      }
    ]
  }).replace(/</g, '\\u003c');

  const catLinksHtml = Object.entries(SEO_CAT_LABEL)
    .map(([k, lbl]) => `<a href="/category/${k}" class="col-chip${currentCat === k ? ' active' : ''}">${escapeHtml(lbl)}</a>`)
    .join('');

  const brandLinksHtml = allBrands
    .map((b) => {
      const bSlug = brandToSlug(b);
      return `<a href="/brand/${encodeURIComponent(bSlug)}" class="col-chip${currentBrand && currentBrand.toLowerCase() === b.toLowerCase() ? ' active' : ''}">${escapeHtml(b)}</a>`;
    })
    .join('');

  const cardsHtml = items.map((p) => {
    const rKey = SEO_ROOM_MAP[p.category] || 'office';
    const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
    const specParts = [];
    if (p.cpu) specParts.push(p.cpu);
    if (Number(p.ram_gb) > 0) specParts.push(`رم ${Number(p.ram_gb).toLocaleString('fa-IR')}GB`);
    if (Number(p.storage_gb) > 0) specParts.push(formatStorageShortFa(p.storage_gb));
    if (Number(p.dedicated_gpu) && p.gpu) specParts.push(p.gpu);
    else if (Number(p.weight_kg) > 0) specParts.push(`${Number(p.weight_kg).toLocaleString('fa-IR')} کیلو`);
    return `<article class="col-card" data-room="${rKey}">
      <a class="col-card-media" href="/product/${p.id}" data-room="${rKey}">
        ${p.stock <= 0 ? '<span class="off" style="background:#667085">ناموجود</span>' : off > 0 ? `<span class="off">${off.toLocaleString('fa-IR')}٪ تخفیف</span>` : ''}
        ${p.image ? `<img class="photo" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" decoding="async">` : ''}
      </a>
      <div class="col-card-body">
        <div class="col-card-meta">
          <a href="/brand/${encodeURIComponent(brandToSlug(p.brand))}">${escapeHtml(p.brand)}</a>
          <span aria-hidden="true">·</span>
          <a href="/category/${encodeURIComponent(p.category)}">${escapeHtml(SEO_CAT_LABEL[p.category] || p.category)}</a>
        </div>
        <h2><a href="/product/${p.id}">${escapeHtml(p.name)}</a></h2>
        ${specParts.length ? `<p class="col-card-specs">${escapeHtml(specParts.join(' · '))}</p>` : ''}
        <div class="col-card-foot">
          <div class="col-card-price">
            ${p.old_price > p.price ? `<span class="old">${Number(p.old_price).toLocaleString('fa-IR')}</span>` : ''}
            <strong>${Number(p.price || 0).toLocaleString('fa-IR')} <small>تومان</small></strong>
          </div>
          <a class="col-card-btn" href="/product/${p.id}">مشاهده و خرید</a>
        </div>
      </div>
    </article>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl" data-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(desc)}">
<meta name="robots" content="${escapeHtml(getSeoSettings().seoRobots)}">${extraSeoMetaTags(getSeoSettings())}
<meta name="theme-color" content="#12b76a">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2312b76a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16'/%3E%3C/svg%3E">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="${escapeHtml(siteName)}">
<meta property="og:url" content="${escapeHtml(canonicalUrl)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(desc)}">
<meta property="og:image" content="${escapeHtml(coverImg)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(desc)}">
<meta name="twitter:image" content="${escapeHtml(coverImg)}">
<script type="application/ld+json">${jsonLd}</script>
<link rel="preload" href="/fonts/vazirmatn.woff2" as="font" type="font/woff2" crossorigin>
<link href="/css/site.css" rel="stylesheet">
<script>try{var t=localStorage.getItem('lk-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
</head>
<body class="advice-page-body">
<header class="advice-topbar">
  <div class="container advice-topbar-inner">
    <a href="/" class="advice-brand"><span>${escapeHtml(siteName)}</span></a>
    <nav class="advice-nav" aria-label="ناوبری اصلی">
      <a href="/">صفحه اصلی</a>
      <a href="/category/gaming">گیمینگ</a>
      <a href="/category/engineering">مهندسی</a>
      <a href="/category/student">دانشجویی</a>
      <a href="/advice">مشاوره تخصصی</a>
    </nav>
    <a href="/advice" class="pp-btn">نمی‌دانم کدام</a>
  </div>
</header>
<main class="container col-main">
  <nav class="advice-crumb" aria-label="مسیر صفحه">
    <a href="/">فروشگاه</a><span aria-hidden="true">/</span>
    <span>${escapeHtml(h1)}</span>
  </nav>
  <section class="col-hero">
    <div>
      <h1>${escapeHtml(h1)}</h1>
      <p>${escapeHtml(desc)}</p>
    </div>
    <div class="col-hero-count">${items.length.toLocaleString('fa-IR')} مدل فعال</div>
  </section>

  <div class="col-toolbar">
    <div class="col-chips" aria-label="دسته‌بندی‌ها">
      <span class="col-chips-label">دسته‌بندی:</span>
      ${catLinksHtml}
    </div>
    <div class="col-sort" aria-label="مرتب‌سازی">
      <a href="${pathPrefix}?sort=popular" class="${sort === 'popular' ? 'active' : ''}">محبوب‌ترین</a>
      <a href="${pathPrefix}?sort=cheap" class="${sort === 'cheap' ? 'active' : ''}">ارزان‌ترین</a>
      <a href="${pathPrefix}?sort=expensive" class="${sort === 'expensive' ? 'active' : ''}">گران‌ترین</a>
    </div>
  </div>

  ${allBrands.length ? `<div class="col-chips col-brands" aria-label="برندها"><span class="col-chips-label">برندها:</span>${brandLinksHtml}</div>` : ''}

  <section class="col-grid" aria-label="لیست محصولات">${cardsHtml}</section>

  <section class="cta cta-advice col-cta">
    <div class="cta-body">
      <div class="cta-eyebrow">مشاوره خرید هوشمند</div>
      <h2>مطمئن نیستید کدام مدل برای شما بهتر است؟</h2>
      <p>در صفحه مشاوره تخصصی، با پاسخ به ۵ سوال کوتاه بهترین گزینه متناسب با بودجه و کاربری‌تان را پیدا کنید.</p>
      <div class="cta-steps" aria-label="مراحل مشاوره">
        <span class="cta-step"><b>۰۱</b> انتخاب کاربری</span>
        <span class="cta-sep" aria-hidden="true"></span>
        <span class="cta-step"><b>۰۲</b> تعیین بودجه</span>
        <span class="cta-sep" aria-hidden="true"></span>
        <span class="cta-step"><b>۰۳</b> پیشنهاد دقیق</span>
      </div>
      <div class="cta-actions">
        <a href="/advice" class="btn cta-primary">شروع مشاوره تخصصی</a>
      </div>
    </div>
    <div class="cta-media" aria-hidden="true">
      <img src="/images/advice-banner.webp" alt="" width="960" height="717" loading="lazy" decoding="async">
    </div>
  </section>
</main>
${renderSsrFooter(siteName)}
</body>
</html>`;
  res.type('html').send(html);
}

// صفحات مستقل و سئو-محور دسته‌بندی‌ها (مثل /category/gaming)
app.get('/category/:slug', (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meta = SEO_CAT_META[slug];
  if (!meta) {
    return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
  }
  const db = require('./db');
  const settingsRow = db.prepare('SELECT site_name FROM site_settings WHERE id = 1').get();
  const siteName = (settingsRow && settingsRow.site_name) || 'لپ تاپ خانه';
  const items = db
    .prepare(`SELECT id, name, brand, category, price, old_price, stock, image, rate, cpu, gpu, ram_gb, storage_gb, weight_kg, dedicated_gpu FROM products WHERE status = 'on' AND category = ? ${sortClauseForSeo(req.query.sort)}`)
    .all(slug);
  const allBrands = db.prepare("SELECT DISTINCT brand FROM products WHERE status = 'on' ORDER BY brand ASC").all().map((r) => r.brand);

  renderCollectionPage(req, res, {
    mode: 'category',
    slug,
    h1: `خرید ${meta.title}`,
    title: `خرید و قیمت ${meta.title} | ${siteName}`,
    desc: meta.desc,
    items,
    currentCat: slug,
    currentBrand: '',
    siteName,
    allBrands,
    roomKey: SEO_ROOM_MAP[slug] || 'office'
  });
});

// صفحات مستقل و سئو-محور برندها (مثل /brand/apple)
app.get('/brand/:slug', (req, res) => {
  const rawSlug = String(req.params.slug || '').trim().toLowerCase();
  const db = require('./db');
  const allBrands = db.prepare("SELECT DISTINCT brand FROM products WHERE status = 'on' ORDER BY brand ASC").all().map((r) => r.brand);
  const matchedBrand = allBrands.find((b) => brandToSlug(b) === rawSlug || b.toLowerCase() === rawSlug);
  if (!matchedBrand) {
    return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
  }
  const settingsRow = db.prepare('SELECT site_name FROM site_settings WHERE id = 1').get();
  const siteName = (settingsRow && settingsRow.site_name) || 'لپ تاپ خانه';
  const items = db
    .prepare(`SELECT id, name, brand, category, price, old_price, stock, image, rate, cpu, gpu, ram_gb, storage_gb, weight_kg, dedicated_gpu FROM products WHERE status = 'on' AND LOWER(brand) = LOWER(?) ${sortClauseForSeo(req.query.sort)}`)
    .all(matchedBrand);
  if (!items.length) {
    return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
  }
  const cats = [...new Set(items.map((p) => SEO_CAT_LABEL[p.category]).filter(Boolean))];
  renderCollectionPage(req, res, {
    mode: 'brand',
    slug: brandToSlug(matchedBrand),
    h1: `لپ‌تاپ‌های ${matchedBrand}`,
    title: `خرید و قیمت لپ‌تاپ ${matchedBrand} | ${siteName}`,
    desc: `مشاهده و مقایسه جدیدترین مدل‌های لپ‌تاپ ${matchedBrand}${cats.length ? ` در دسته‌بندی‌های ${cats.join('، ')}` : ''} با گارانتی ۱۸ ماهه و ارسال سریع از ${siteName}.`,
    items,
    currentCat: '',
    currentBrand: matchedBrand,
    siteName,
    allBrands,
    roomKey: SEO_ROOM_MAP[items[0].category] || 'office'
  });
});

// صفحه اختصاصی و سئو-محور هر محصول با رندر سمت سرور (Meta + Product JSON-LD + لینک محصولات مرتبط)
app.get('/product/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
  }
  const db = require('./db');
  const p = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'on'").get(id);
  if (!p) {
    return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
  }
  const settingsRow = db.prepare('SELECT site_name FROM site_settings WHERE id = 1').get();
  const siteName = (settingsRow && settingsRow.site_name) || 'لپ تاپ خانه';

  const related = db
    .prepare("SELECT id, name, brand, category, price, old_price, stock, image, rate FROM products WHERE id != ? AND status = 'on' ORDER BY (category = ?) DESC, (brand = ?) DESC, (stock > 0) DESC, rate DESC LIMIT 4")
    .all(id, p.category, p.brand);
  const approvedReviews = db
    .prepare("SELECT author_name, rating, comment, created_at FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 20")
    .all(id);
  const realAvg = approvedReviews.length
    ? Math.round((approvedReviews.reduce((s, r) => s + Number(r.rating), 0) / approvedReviews.length) * 10) / 10
    : Number(p.rate || 4.5);

  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}/product/${p.id}`;
  const catLabel = SEO_CAT_LABEL[p.category] || 'لپ‌تاپ';
  const roomKey = SEO_ROOM_MAP[p.category] || 'office';
  const imgUrl = p.image ? (p.image.startsWith('http') ? p.image : `${baseUrl}${p.image.startsWith('/') ? '' : '/'}${p.image}`) : `${baseUrl}/images/rooms/${roomKey}-day.webp`;
  const priceFa = Number(p.price || 0).toLocaleString('fa-IR');
  const oldPriceFa = Number(p.old_price || 0).toLocaleString('fa-IR');
  const formatStorageFa = (gb) => {
    const n = Number(gb || 0);
    if (!n) return '';
    return n >= 1024 && n % 1024 === 0 ? `${(n / 1024).toLocaleString('fa-IR')} ترابایت SSD` : `${n.toLocaleString('fa-IR')} گیگابایت SSD`;
  };
  const structuredSpecs = [];
  if (p.cpu) structuredSpecs.push({ label: 'پردازنده', value: p.cpu });
  if (p.gpu) structuredSpecs.push({ label: 'کارت گرافیک', value: p.gpu });
  if (Number(p.ram_gb) > 0) structuredSpecs.push({ label: 'حافظه رم', value: `${Number(p.ram_gb).toLocaleString('fa-IR')} گیگابایت` });
  if (Number(p.storage_gb) > 0) structuredSpecs.push({ label: 'حافظه ذخیره‌سازی', value: formatStorageFa(p.storage_gb) });
  if (p.display) structuredSpecs.push({ label: 'صفحه‌نمایش', value: p.display });
  if (Number(p.weight_kg) > 0) structuredSpecs.push({ label: 'وزن دستگاه', value: `${Number(p.weight_kg).toLocaleString('fa-IR')} کیلوگرم` });
  const specsList = structuredSpecs.length
    ? structuredSpecs
    : String(p.specs || '').split('|').map((s) => s.trim()).filter(Boolean).map((value) => ({ label: 'ویژگی', value }));
  const title = `خرید ${p.name} | ${siteName}`;
  const desc = `${p.name} (${p.brand}) مناسب ${catLabel} — ${specsList.map((s) => s.value).join('، ')}. قیمت ${priceFa} تومان با گارانتی معتبر ۱۸ ماهه و ارسال سریع از ${siteName}.`;
  const availability = p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const priceRial = Math.round(Number(p.price || 0) * 10);

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: p.name,
        description: p.description || desc,
        sku: `LP-${String(p.id).padStart(4, '0')}`,
        image: imgUrl,
        brand: { '@type': 'Brand', name: p.brand },
        category: catLabel,
        additionalProperty: structuredSpecs.map((s) => ({
          '@type': 'PropertyValue',
          name: s.label,
          value: s.value
        })),
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'IRR',
          price: String(priceRial),
          availability
        },
        ...(approvedReviews.length ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: String(realAvg),
            bestRating: '5',
            ratingCount: String(approvedReviews.length)
          },
          review: approvedReviews.slice(0, 5).map((r) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: r.author_name },
            reviewRating: { '@type': 'Rating', ratingValue: String(r.rating), bestRating: '5' },
            reviewBody: r.comment
          }))
        } : {})
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: siteName, item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: catLabel, item: `${baseUrl}/category/${encodeURIComponent(p.category)}` },
          { '@type': 'ListItem', position: 3, name: p.name, item: canonicalUrl }
        ]
      }
    ]
  }).replace(/</g, '\\u003c');

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl" data-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(desc)}">
<meta name="robots" content="${escapeHtml(getSeoSettings().seoRobots)}">${extraSeoMetaTags(getSeoSettings())}
<meta name="theme-color" content="#12b76a">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2312b76a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16'/%3E%3C/svg%3E">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta property="og:type" content="product">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="${escapeHtml(siteName)}">
<meta property="og:url" content="${escapeHtml(canonicalUrl)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(desc)}">
<meta property="og:image" content="${escapeHtml(imgUrl)}">
<meta property="og:image:alt" content="${escapeHtml(p.name)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(desc)}">
<meta name="twitter:image" content="${escapeHtml(imgUrl)}">
<script type="application/ld+json">${jsonLd}</script>
<link rel="preload" href="/fonts/vazirmatn.woff2" as="font" type="font/woff2" crossorigin>
<link href="/css/site.css" rel="stylesheet">
<script>try{var t=localStorage.getItem('lk-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
</head>
<body class="advice-page-body">
<header class="advice-topbar">
  <div class="container advice-topbar-inner">
    <a href="/" class="advice-brand"><span>${escapeHtml(siteName)}</span></a>
    <nav class="advice-nav" aria-label="ناوبری اصلی">
      <a href="/">صفحه اصلی</a>
      <a href="/category/${encodeURIComponent(p.category)}">${escapeHtml(catLabel)}</a>
      <a href="/brand/${encodeURIComponent(brandToSlug(p.brand))}">${escapeHtml(p.brand)}</a>
      <a href="/advice">مشاوره تخصصی</a>
    </nav>
    <a href="/#product-${p.id}" class="pp-btn">خرید و سبد خرید</a>
  </div>
</header>
<main class="pp-wrap" data-room="${roomKey}">
  <nav class="advice-crumb" aria-label="مسیر صفحه">
    <a href="/">فروشگاه</a><span aria-hidden="true">/</span>
    <a href="/category/${encodeURIComponent(p.category)}">${escapeHtml(catLabel)}</a><span aria-hidden="true">/</span>
    <span>${escapeHtml(p.name)}</span>
  </nav>
  <div class="pp-hero">
    <div class="pp-gallery">
      <div class="pp-stage" data-room="${roomKey}">
        ${p.image ? `<img class="photo" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" decoding="async">` : ''}
        <div class="pp-stage-scrim"></div>
        <div class="pp-stage-caption">
          <span class="pp-stage-room">${escapeHtml(catLabel)}</span>
          <span class="pp-stage-code">LP-${String(p.id).padStart(4, '0')}</span>
        </div>
      </div>
    </div>
    <aside class="pp-buy">
      <div class="pp-kicker"><span>${escapeHtml(p.brand)}</span><span aria-hidden="true">·</span><span>${escapeHtml(catLabel)}</span><span aria-hidden="true">·</span><span>امتیاز ${Number(p.rate || 0).toLocaleString('fa-IR')} از ۵</span></div>
      <h1 class="pp-title">${escapeHtml(p.name)}</h1>
      <p class="pp-desc">${escapeHtml(p.description || '')}</p>
      <div class="pp-status-row"><span class="pp-stock ${p.stock > 0 ? 'in' : 'out'}">${p.stock > 0 ? `موجود در انبار (${Number(p.stock).toLocaleString('fa-IR')} عدد)` : 'ناموجود'}</span></div>
      <div class="pp-price-box">
        <div class="pp-price-line">
          <strong class="pp-price-now">${priceFa} <span>تومان</span></strong>
          ${p.old_price > p.price ? `<span class="pp-price-old">${oldPriceFa} تومان</span>` : ''}
        </div>
      </div>
      <div class="pp-purchase-row">
        <a class="pp-add-primary" href="/#product-${p.id}">افزودن به سبد خرید</a>
      </div>
      <a class="pp-buy-now" href="/advice">نیاز به مشاوره قبل از خرید دارید؟</a>
    </aside>
  </div>
  <section class="pp-section">
    <div class="pp-section-head"><h3>مشخصات فنی ${escapeHtml(p.name)}</h3></div>
    <dl class="pp-spec-list">
      ${specsList.map((s) => `<div class="pp-spec-row"><dt>${escapeHtml(s.label)}</dt><dd>${escapeHtml(s.value)}</dd></div>`).join('')}
      <div class="pp-spec-row"><dt>برند</dt><dd><a class="pp-inline-link" href="/brand/${encodeURIComponent(brandToSlug(p.brand))}">${escapeHtml(p.brand)}</a></dd></div>
      <div class="pp-spec-row"><dt>دسته‌بندی</dt><dd><a class="pp-inline-link" href="/category/${encodeURIComponent(p.category)}">${escapeHtml(catLabel)}</a></dd></div>
    </dl>
  </section>
  <section class="pp-section">
    <div class="pp-section-head">
      <h3>نظرات کاربران (${approvedReviews.length.toLocaleString('fa-IR')})</h3>
      <a class="pp-inline-link pp-see-all" href="/#product-${p.id}">ثبت نظر جدید</a>
    </div>
    ${approvedReviews.length ? `<div class="rv-list">${approvedReviews.map((r) => `<article class="rv-item">
      <div class="rv-item-head"><strong>${escapeHtml(r.author_name)}</strong><span class="rv-stars">${'★'.repeat(Number(r.rating) || 5)}${'☆'.repeat(Math.max(0, 5 - (Number(r.rating) || 5)))}</span></div>
      <p>${escapeHtml(r.comment)}</p>
    </article>`).join('')}</div>` : '<p class="rv-empty">هنوز نظری برای این محصول تایید نشده است. اولین نفر باشید!</p>'}
  </section>
  ${related.length ? `<section class="pp-section">
    <div class="pp-section-head"><h3>محصولات مرتبط و پیشنهادی</h3><a class="pp-inline-link pp-see-all" href="/category/${encodeURIComponent(p.category)}">مشاهده همه مدل‌های ${escapeHtml(catLabel)}</a></div>
    <div class="pp-rel-grid">
      ${related.map((r) => `<a class="pp-rel-card" href="/product/${r.id}" data-room="${SEO_ROOM_MAP[r.category] || 'office'}">
        <div class="pp-rel-media" data-room="${SEO_ROOM_MAP[r.category] || 'office'}">${r.image ? `<img class="photo" src="${escapeHtml(r.image)}" alt="${escapeHtml(r.name)}" loading="lazy" decoding="async">` : ''}</div>
        <div class="pp-rel-body">
          <div class="pp-rel-reason">${escapeHtml(SEO_CAT_LABEL[r.category] || r.brand)}</div>
          <h4>${escapeHtml(r.name)}</h4>
          <div class="pp-rel-foot"><div class="pp-rel-price"><span class="new">${Number(r.price || 0).toLocaleString('fa-IR')} <small>تومان</small></span></div></div>
        </div>
      </a>`).join('')}
    </div>
  </section>` : ''}
</main>
${renderSsrFooter(siteName)}
</body>
</html>`;
  res.type('html').send(html);
});

app.get('/robots.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.type('text/plain; charset=utf-8').send(`User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const db = require('./db');
  const baseUrl = getBaseUrl(req);
  const today = new Date().toISOString().slice(0, 10);
  const activeProducts = db.prepare("SELECT id FROM products WHERE status = 'on' ORDER BY id ASC").all();
  const activeBrands = db.prepare("SELECT DISTINCT brand FROM products WHERE status = 'on' ORDER BY brand ASC").all().map((r) => r.brand);
  const urls = [
    `<url><loc>${escapeXml(baseUrl)}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${escapeXml(baseUrl)}/advice</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`,
    `<url><loc>${escapeXml(baseUrl)}/track</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`,
    ...Object.keys(SEO_CAT_LABEL).map((c) => `<url><loc>${escapeXml(baseUrl)}/category/${encodeURIComponent(c)}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`),
    ...activeBrands.map((b) => `<url><loc>${escapeXml(baseUrl)}/brand/${encodeURIComponent(brandToSlug(b))}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>`),
    ...activeProducts.map((p) => `<url><loc>${escapeXml(baseUrl)}/product/${p.id}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`)
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  ${urls.join('\n  ')}\n</urlset>\n`;
  res.type('application/xml; charset=utf-8').send(xml);
});

app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders(res, filePath) {
    if (/\.(webp|jpg|jpeg|png|svg|woff2)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    } else if (/\.html$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// جلوگیری از Soft 404: مسیرهای ناشناخته و فایل‌های ناموجود کد 404 واقعی برمی‌گردانند
app.get(/^(?!\/api).*/, (req, res) => {
  if (/\.(css|js|webp|jpg|jpeg|png|gif|svg|woff2?|ttf|ico|json|map|xml|txt)$/i.test(req.path)) {
    return res.status(404).type('text/plain; charset=utf-8').send('Not Found');
  }
  res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
});

// خطای پیش‌فرض Express نام فایل و stack را لو می‌دهد؛ همه‌ی خطاها به JSON یکنواخت تبدیل می‌شوند
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'حجم درخواست بیش از حد مجاز است.' });
  }
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return res.status(400).json({ error: 'بدنه‌ی درخواست معتبر نیست.' });
  }
  console.error('خطای سرور:', err && (err.stack || err.message));
  res.status(500).json({ error: 'خطای داخلی سرور.' });
});

const db = require('./db');
const bcrypt = require('bcryptjs');

function autoSeed() {
  const productCount = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (productCount === 0) {
    const products = [
      { name: 'MacBook Pro M3 Pro', brand: 'Apple', category: 'engineering', price: 84900000, old_price: 99900000, stock: 14, emoji: '🍎', specs: 'رم ۱۸ گیگ | SSD ۵۱۲ گیگ | نمایشگر ۱۴.۲ اینچ', cpu: 'Apple M3 Pro', gpu: 'Apple GPU (یکپارچه)', ram_gb: 18, storage_gb: 512, display: '14.2 اینچ Liquid Retina XDR', weight_kg: 1.6, dedicated_gpu: 0, description: 'قدرتمندترین انتخاب برای برنامه‌نویسی، طراحی و تولید محتوا با باتری فوق‌العاده.', rate: 4.9 },
      { name: 'ASUS ROG Strix G16', brand: 'ASUS', category: 'gaming', price: 92500000, old_price: 108000000, stock: 6, emoji: '🎮', specs: 'Core i9 | RTX 4070 | رم ۱۶ گیگ | SSD ۵۱۲ گیگ', cpu: 'Intel Core i9', gpu: 'NVIDIA RTX 4070', ram_gb: 16, storage_gb: 512, display: '16 اینچ 165Hz', weight_kg: 2.5, dedicated_gpu: 1, description: 'برای گیمینگ حرفه‌ای با نرخ نوسازی ۱۶۵ هرتز.', rate: 4.8 },
      { name: 'Lenovo ThinkPad X1 Carbon', brand: 'Lenovo', category: 'work', price: 68900000, old_price: 78000000, stock: 20, emoji: '💼', specs: 'Core Ultra 7 | رم ۱۶ گیگ | وزن ۱.۱ کیلوگرم', cpu: 'Intel Core Ultra 7', gpu: 'Intel Arc (یکپارچه)', ram_gb: 16, storage_gb: 512, display: '14 اینچ', weight_kg: 1.1, dedicated_gpu: 0, description: 'اولترابوک سازمانی سبک و مقاوم با باتری طولانی‌مدت.', rate: 4.7 },
      { name: 'HP Victus 15', brand: 'HP', category: 'gaming', price: 48500000, old_price: 56000000, stock: 2, emoji: '🔥', specs: 'Ryzen 7 | RTX 4050 | رم ۱۶ گیگ | SSD یک ترابایت', cpu: 'AMD Ryzen 7', gpu: 'NVIDIA RTX 4050', ram_gb: 16, storage_gb: 1024, display: '15.6 اینچ FHD', weight_kg: 2.3, dedicated_gpu: 1, description: 'بهترین تعادل قیمت و قدرت برای گیمرها.', rate: 4.6 },
      { name: 'MacBook Air M3', brand: 'Apple', category: 'ultrabook', price: 57900000, old_price: 65000000, stock: 18, emoji: '✨', specs: 'رم ۱۶ گیگ | SSD ۲۵۶ گیگ | کاملاً بی‌صدا', cpu: 'Apple M3', gpu: 'Apple GPU (یکپارچه)', ram_gb: 16, storage_gb: 256, display: '13.6 اینچ', weight_kg: 1.24, dedicated_gpu: 0, description: 'سبک‌ترین انتخاب اپل برای کار و تحصیل با باتری تا ۱۸ ساعت.', rate: 4.9 },
      { name: 'Dell Inspiron 3530', brand: 'Dell', category: 'student', price: 31500000, old_price: 37000000, stock: 25, emoji: '🎓', specs: 'Core i5 نسل ۱۳ | رم ۱۶ گیگ | SSD ۵۱۲ گیگ', cpu: 'Intel Core i5 نسل ۱۳', gpu: 'Intel Iris Xe (یکپارچه)', ram_gb: 16, storage_gb: 512, display: '15.6 اینچ FHD', weight_kg: 1.66, dedicated_gpu: 0, description: 'انتخابی اقتصادی و مطمئن برای دانشجویان.', rate: 4.5 },
      { name: 'MSI Creator Z16', brand: 'MSI', category: 'engineering', price: 78400000, old_price: 89000000, stock: 8, emoji: '🎨', specs: 'RTX 4060 | نمایشگر لمسی ۱۶ اینچ | رم ۳۲ گیگ', cpu: 'Intel Core i7', gpu: 'NVIDIA RTX 4060', ram_gb: 32, storage_gb: 1024, display: '16 اینچ لمسی', weight_kg: 2.2, dedicated_gpu: 1, description: 'ساخته‌شده برای طراحان و تولیدکنندگان محتوا.', rate: 4.7 },
      { name: 'Acer Swift Go 14', brand: 'Acer', category: 'student', price: 29800000, old_price: 34000000, stock: 30, emoji: '🌿', specs: 'Core i5 | رم ۱۶ گیگ | نمایشگر 2.5K', cpu: 'Intel Core i5', gpu: 'Intel Iris Xe (یکپارچه)', ram_gb: 16, storage_gb: 512, display: '14 اینچ 2.5K', weight_kg: 1.25, dedicated_gpu: 0, description: 'سبک، سریع و مقرون‌به‌صرفه؛ همراهی ایده‌آل برای تحصیل.', rate: 4.4 }
    ];
    const insert = db.prepare(`
      INSERT INTO products (name, brand, category, price, old_price, stock, status, emoji, specs, cpu, gpu, ram_gb, storage_gb, display, weight_kg, dedicated_gpu, description, rate)
      VALUES (@name, @brand, @category, @price, @old_price, @stock, @status, @emoji, @specs, @cpu, @gpu, @ram_gb, @storage_gb, @display, @weight_kg, @dedicated_gpu, @description, @rate)
    `);
    const insertMany = db.transaction((rows) => {
      for (const row of rows) insert.run({ status: 'on', ...row });
    });
    insertMany(products);
    console.log(`${products.length} محصول نمونه اضافه شد.`);
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminPassword && adminPassword !== 'change-this-password' && adminPassword.length >= 8) {
    const username = process.env.SEED_ADMIN_USERNAME || 'admin';
    const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
    if (!existing) {
      const hash = bcrypt.hashSync(adminPassword, 10);
      db.prepare('INSERT INTO admins (username, password_hash, full_name) VALUES (?, ?, ?)')
        .run(username, hash, 'مدیر فروشگاه');
      console.log(`کاربر ادمین ساخته شد → نام کاربری: ${username}`);
    }
  }
}

autoSeed();

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`لپ‌تاپ خانه روی پورت ${PORT} در حال اجراست → http://localhost:${PORT}`);
  console.log(`پنل ادمین → http://localhost:${PORT}/admin.html`);
});
