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
const questionRoutes = require('./routes/questions');
const articleRoutes = require('./routes/articles');
const bulkRoutes = require('./routes/bulk');
const partnerRoutes = require('./routes/partners');
const customerAuthRoutes = require('./routes/customerAuth');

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
app.use(express.json({ limit: '6mb' }));

// پاسخ‌های API (سفارش‌ها، مشتریان، آمار) نباید در کش مرورگر یا پروکسی بمانند
app.use('/api', noStore);

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/articles', articleRoutes);
app.use('/api/bulk', bulkRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/customer-auth', customerAuthRoutes);

// مسیر ناشناخته‌ی API باید JSON برگرداند، نه صفحه‌ی HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد.' });
});

// مدیریت خطای JSON نامعتبر یا حجم زیاد بدنه درخواست (مثلاً آپلود چند عکس همزمان در گالری)
app.use((err, req, res, next) => {
  if (!err || !req.path.startsWith('/api/')) return next(err);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'حجم فایل‌ها یا اطلاعات ارسالی بیش از حد مجاز است.' });
  }
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'ساختار درخواست نامعتبر است.' });
  }
  console.error('خطای سرور API:', err && (err.stack || err.message));
  res.status(500).json({ error: 'خطای داخلی سرور رخ داد.' });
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
          <li><a href="/blog">راهنمای خرید</a></li>
          <li><a href="/partner">همکاری و فروش همکار</a></li>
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
  const ssrFormatVLabel = (v) => {
    if (v.label && String(v.label).trim()) return String(v.label).trim();
    const parts = [];
    if (Number(v.ram_gb) > 0) parts.push(`${Number(v.ram_gb)}GB RAM`);
    if (Number(v.storage_gb) > 0) {
      const s = Number(v.storage_gb);
      parts.push(s >= 1024 && s % 1024 === 0 ? `${s / 1024}TB SSD` : `${s}GB SSD`);
    }
    return parts.join(' / ') || 'کانفیگ پایه';
  };
  const ssrVariants = db
    .prepare('SELECT id, ram_gb, storage_gb, label, price_delta, stock, is_default, sort_order FROM product_variants WHERE product_id = ? ORDER BY is_default DESC, sort_order ASC, id ASC')
    .all(p.id)
    .map((v) => ({
      ...v,
      ram_gb: Number(v.ram_gb || 0),
      storage_gb: Number(v.storage_gb || 0),
      price_delta: Number(v.price_delta || 0),
      stock: Number(v.stock || 0),
      is_default: Number(v.is_default) ? 1 : 0,
      display_label: ssrFormatVLabel(v)
    }));
  const ssrActiveV = ssrVariants.find((v) => v.is_default) || ssrVariants[0] || null;
  const ssrBasePrice = Number(p.price || 0);
  const ssrBaseOld = Number(p.old_price || 0);
  const ssrEffPrice = Math.max(0, ssrBasePrice + (ssrActiveV ? ssrActiveV.price_delta : 0));
  const ssrEffOld = ssrBaseOld > ssrBasePrice ? Math.max(0, ssrBaseOld + (ssrActiveV ? ssrActiveV.price_delta : 0)) : 0;
  const ssrEffStock = ssrActiveV ? Math.max(0, ssrActiveV.stock) : Math.max(0, Number(p.stock || 0));

  const settingsRow = db.prepare(`SELECT site_name, phone, installment_enabled, installment_formula, installment_monthly_rate, installment_min_down_pct, installment_max_down_pct, installment_default_down_pct, installment_months_list, installment_fee_pct, installment_min_price, installment_rounding, installment_note FROM site_settings WHERE id = 1`).get() || {};
  const siteName = settingsRow.site_name || 'لپ تاپ خانه';
  const instMonthsRaw = String(settingsRow.installment_months_list || '6,12,18,24')
    .split(/[\s,]+/)
    .map((x) => Math.round(Number(x)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 60);
  const instMonths = [...new Set(instMonthsRaw)].sort((a, b) => a - b).slice(0, 6);
  const instMinDown = Math.min(90, Math.max(0, Number.isFinite(Number(settingsRow.installment_min_down_pct)) ? Math.round(Number(settingsRow.installment_min_down_pct)) : 20));
  const instMaxDown = Math.min(95, Math.max(instMinDown, Number.isFinite(Number(settingsRow.installment_max_down_pct)) ? Math.round(Number(settingsRow.installment_max_down_pct)) : 80));
  const instDefaultDown = Math.min(instMaxDown, Math.max(instMinDown, Number.isFinite(Number(settingsRow.installment_default_down_pct)) ? Math.round(Number(settingsRow.installment_default_down_pct)) : 30));
  const instCfg = {
    enabled: settingsRow.installment_enabled === undefined ? true : !!settingsRow.installment_enabled,
    formula: settingsRow.installment_formula === 'compound' ? 'compound' : 'flat',
    monthlyRate: Number.isFinite(Number(settingsRow.installment_monthly_rate)) ? Math.max(0, Number(settingsRow.installment_monthly_rate)) : 2.5,
    feePct: Number.isFinite(Number(settingsRow.installment_fee_pct)) ? Math.max(0, Number(settingsRow.installment_fee_pct)) : 0,
    minDown: instMinDown,
    maxDown: instMaxDown,
    defaultDown: instDefaultDown,
    months: instMonths.length ? instMonths : [6, 12, 18, 24],
    minPrice: Number.isFinite(Number(settingsRow.installment_min_price)) ? Math.max(0, Math.round(Number(settingsRow.installment_min_price))) : 0,
    rounding: [1, 1000, 10000, 50000, 100000].includes(Number(settingsRow.installment_rounding)) ? Number(settingsRow.installment_rounding) : 10000,
    note: settingsRow.installment_note || 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.'
  };
  const ssrRound = (v) => (instCfg.rounding > 1 ? Math.round(v / instCfg.rounding) * instCfg.rounding : Math.round(v));
  const ssrCalcInst = (downPct, m) => {
    const dp = Math.min(ssrEffPrice, Math.max(0, ssrRound((ssrEffPrice * downPct) / 100)));
    const prin = Math.max(0, ssrEffPrice - dp);
    const r = instCfg.monthlyRate / 100;
    const fee = prin * (instCfg.feePct / 100);
    const interest = instCfg.formula === 'compound'
      ? (r === 0 ? 0 : Math.max(0, ((prin * (r * Math.pow(1 + r, m))) / (Math.pow(1 + r, m) - 1)) * m - prin))
      : prin * r * m;
    const monthly = ssrRound(m > 0 ? (prin + interest + fee) / m : 0);
    const total = dp + monthly * m;
    return { dp, prin, monthly, profit: Math.max(0, total - ssrEffPrice), total };
  };
  const showSsrInst = instCfg.enabled && ssrEffPrice > 0 && ssrEffPrice >= instCfg.minPrice;
  const ssrActiveMonth = instCfg.months.includes(12) ? 12 : instCfg.months[0];
  const ssrInitInst = ssrCalcInst(instCfg.defaultDown, ssrActiveMonth);
  const ssrLongInst = ssrCalcInst(instCfg.defaultDown, instCfg.months[instCfg.months.length - 1]);
  const ssrRateMeta = (instCfg.monthlyRate > 0 ? `${instCfg.monthlyRate.toLocaleString('fa-IR')}٪ ماهانه · ${instCfg.formula === 'compound' ? 'کاهنده بانکی' : 'ساده ماهانه'}` : 'بدون سود') + (instCfg.feePct > 0 ? ` + ${instCfg.feePct.toLocaleString('fa-IR')}٪ کارمزد` : '');
  const ssrPhone = String(settingsRow.phone || '').trim();
  const ssrPhoneHref = 'tel:' + ssrPhone.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d+]/g, '');

  const related = db
    .prepare("SELECT id, name, brand, category, price, old_price, stock, image, rate FROM products WHERE id != ? AND status = 'on' ORDER BY (category = ?) DESC, (brand = ?) DESC, (stock > 0) DESC, rate DESC LIMIT 4")
    .all(id, p.category, p.brand);
  const approvedReviews = db
    .prepare("SELECT author_name, rating, comment, created_at FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 20")
    .all(id);
  const approvedQuestions = db
    .prepare("SELECT author_name, question, answer, answered_by, answered_at, created_at FROM product_questions WHERE product_id = ? AND status = 'approved' ORDER BY (answer != '') DESC, id DESC LIMIT 30")
    .all(id);
  const extraImages = db
    .prepare('SELECT url, caption FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC')
    .all(id);
  const ssrGallery = [];
  if (p.image) ssrGallery.push({ url: p.image, caption: 'نمای اصلی' });
  for (const img of extraImages) {
    if (img && img.url) ssrGallery.push({ url: img.url, caption: String(img.caption || '').trim() || 'نمای محصول' });
  }
  const ssrReviewSummary = String(p.review_summary || '').trim();
  const ssrPros = String(p.pros || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 10);
  const ssrCons = String(p.cons || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 10);
  const ssrVideoUrl = String(p.video_url || '').trim();
  const ssrHasVideo = /^https?:\/\/[^\s<>"]+$/i.test(ssrVideoUrl);
  const ssrIsDirectVideo = /\.(mp4|webm|ogg)(\?.*)?$/i.test(ssrVideoUrl);
  const realAvg = approvedReviews.length
    ? Math.round((approvedReviews.reduce((s, r) => s + Number(r.rating), 0) / approvedReviews.length) * 10) / 10
    : Number(p.rate || 4.5);

  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}/product/${p.id}`;
  const catLabel = SEO_CAT_LABEL[p.category] || 'لپ‌تاپ';
  const roomKey = SEO_ROOM_MAP[p.category] || 'office';
  const imgUrl = p.image ? (p.image.startsWith('http') ? p.image : `${baseUrl}${p.image.startsWith('/') ? '' : '/'}${p.image}`) : `${baseUrl}/images/rooms/${roomKey}-day.webp`;
  const priceFa = ssrEffPrice.toLocaleString('fa-IR');
  const oldPriceFa = ssrEffOld.toLocaleString('fa-IR');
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
  const availability = ssrEffStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const priceRial = Math.round(ssrEffPrice * 10);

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
      },
      ...(approvedQuestions.filter((q) => q.answer && q.answer.trim()).length ? [{
        '@type': 'FAQPage',
        mainEntity: approvedQuestions
          .filter((q) => q.answer && q.answer.trim())
          .slice(0, 10)
          .map((q) => ({
            '@type': 'Question',
            name: q.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: q.answer
            }
          }))
      }] : [])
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
      <div class="pp-stage" data-room="${roomKey}" id="ssrStage" ${ssrGallery.length ? 'role="button" tabindex="0" aria-label="بزرگ‌نمایی تصویر"' : ''}>
        ${ssrGallery.length ? `<img class="photo" id="ssrMainImg" src="${escapeHtml(ssrGallery[0].url)}" alt="${escapeHtml(p.name)} — ${escapeHtml(ssrGallery[0].caption)}" decoding="async">` : ''}
        <div class="pp-stage-scrim"></div>
        ${ssrGallery.length > 1 ? `<button type="button" class="pp-stage-nav prev" id="ssrPrevBtn" aria-label="تصویر قبلی">‹</button><button type="button" class="pp-stage-nav next" id="ssrNextBtn" aria-label="تصویر بعدی">›</button>` : ''}
        ${ssrGallery.length ? `<button type="button" class="pp-stage-zoom" id="ssrZoomBtn" aria-label="بزرگ‌نمایی تصویر"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span>بزرگ‌نمایی</span></button>` : ''}
        <div class="pp-stage-caption">
          <span class="pp-stage-room" id="ssrStageAngle">${escapeHtml(ssrGallery.length ? ssrGallery[0].caption : catLabel)}</span>
          <span class="pp-stage-code" id="ssrStageCounter">${ssrGallery.length > 1 ? `${(1).toLocaleString('fa-IR')} / ${ssrGallery.length.toLocaleString('fa-IR')}` : `LP-${String(p.id).padStart(4, '0')}`}</span>
        </div>
      </div>
      ${ssrGallery.length > 1 ? `<div class="pp-thumbs" id="ssrThumbs" role="group" aria-label="زوایای مختلف تصویر محصول">
        ${ssrGallery.map((g, idx) => `<button type="button" class="pp-thumb ${idx === 0 ? 'active' : ''}" data-gidx="${idx}" data-url="${escapeHtml(g.url)}" data-cap="${escapeHtml(g.caption)}" aria-pressed="${idx === 0 ? 'true' : 'false'}" title="${escapeHtml(g.caption)}">
          <img src="${escapeHtml(g.url)}" alt="${escapeHtml(g.caption)}" loading="lazy">
          <span>${escapeHtml(g.caption)}</span>
        </button>`).join('')}
      </div>` : ''}
    </div>
    <aside class="pp-buy">
      <h1 class="pp-title">${escapeHtml(p.name)}</h1>
      ${specsList.length ? `<div class="pp-buy-specs" aria-label="مشخصات کلیدی">
        ${specsList.slice(0, 4).map((s) => `<div class="pp-buy-spec"><span>${escapeHtml(s.label)}</span><strong>${escapeHtml(s.value)}</strong></div>`).join('')}
      </div>` : ''}
      <div class="pp-status-row"><span class="pp-stock ${ssrEffStock > 0 ? (ssrEffStock <= 3 ? 'low' : 'in') : 'out'}" id="ssrStockBadge">${ssrEffStock > 0 ? `موجود در انبار (${ssrEffStock.toLocaleString('fa-IR')} عدد)` : 'ناموجود'}</span></div>
      ${ssrVariants.length ? `<div class="pp-variants" id="ssrVariants" aria-label="انتخاب کانفیگ رم و حافظه">
        <div class="pp-variants-head"><span>کانفیگ (رم و حافظه):</span><strong id="ssrVariantLbl">${escapeHtml(ssrActiveV ? ssrActiveV.display_label : '')}</strong></div>
        <div class="pp-variant-grid" role="group" aria-label="کانفیگ‌های موجود">
          ${ssrVariants.map((v) => {
            const on = ssrActiveV && v.id === ssrActiveV.id;
            const oos = v.stock <= 0;
            const vPrice = Math.max(0, ssrBasePrice + v.price_delta);
            const vOld = ssrBaseOld > ssrBasePrice ? Math.max(0, ssrBaseOld + v.price_delta) : 0;
            const dText = v.price_delta === 0 ? 'قیمت پایه' : v.price_delta > 0 ? `+${v.price_delta.toLocaleString('fa-IR')} تومان` : `${v.price_delta.toLocaleString('fa-IR')} تومان`;
            return `<button type="button" class="pp-variant-btn ${on ? 'active' : ''} ${oos ? 'oos' : ''}" data-price="${vPrice}" data-old="${vOld}" data-stock="${v.stock}" data-label="${escapeHtml(v.display_label)}" aria-pressed="${on ? 'true' : 'false'}">
              <span class="pp-variant-lbl">${escapeHtml(v.display_label)}</span>
              <span class="pp-variant-sub">${oos ? 'ناموجود' : escapeHtml(dText)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>` : ''}
      <div class="pp-price-box">
        <div class="pp-price-line">
          <strong class="pp-price-now" id="ssrPriceNow">${priceFa} <span>تومان</span></strong>
          <span class="pp-price-old" id="ssrPriceOld" style="${ssrEffOld > ssrEffPrice ? '' : 'display:none'}">${ssrEffOld > ssrEffPrice ? `${oldPriceFa} تومان` : ''}</span>
        </div>
        ${showSsrInst ? `<a href="#ppInstallment" class="pp-inst-hint"><span>خرید اقساطی از حدود <b id="ssrInstHintMo">${ssrLongInst.monthly.toLocaleString('fa-IR')}</b> تومان در ماه</span><span class="pp-inst-hint-cta">محاسبه اقساط</span></a>` : ''}
      </div>
      <div class="pp-purchase-row">
        <a class="pp-add-primary" href="/#product-${p.id}">افزودن به سبد خرید</a>
      </div>
      <a class="pp-buy-now" href="/advice">نیاز به مشاوره قبل از خرید دارید؟</a>
    </aside>
  </div>
  ${showSsrInst ? `<section id="ppInstallment" class="pp-section pp-inst" aria-label="ماشین حساب پیش‌پرداخت و اقساط"
    data-price="${ssrEffPrice}"
    data-formula="${instCfg.formula}"
    data-rate="${instCfg.monthlyRate}"
    data-fee="${instCfg.feePct}"
    data-rounding="${instCfg.rounding}"
    data-month="${ssrActiveMonth}">
    <div class="pp-section-head">
      <div>
        <h3>ماشین حساب پیش‌پرداخت و اقساط</h3>
        <p class="pp-section-desc">پیش‌پرداخت و مدت بازپرداخت را تغییر دهید تا مبلغ تقریبی هر قسط بلافاصله محاسبه شود.</p>
      </div>
      <span class="pp-inst-rate">${escapeHtml(ssrRateMeta)}</span>
    </div>
    <div class="pp-inst-card">
      <div class="pp-inst-controls">
        <div class="pp-inst-group">
          <div class="pp-inst-label-row">
            <label for="ppInstSlider">میزان پیش‌پرداخت</label>
            <strong id="ppInstDownPct">${instCfg.defaultDown.toLocaleString('fa-IR')}٪</strong>
          </div>
          <input id="ppInstSlider" class="pp-inst-slider" type="range" min="${instCfg.minDown}" max="${instCfg.maxDown}" step="5" value="${instCfg.defaultDown}" aria-label="درصد پیش‌پرداخت">
          <div class="pp-inst-bounds">
            <span>حداقل ${instCfg.minDown.toLocaleString('fa-IR')}٪</span>
            <span id="ppInstDownHint">${ssrInitInst.dp.toLocaleString('fa-IR')} تومان</span>
            <span>حداکثر ${instCfg.maxDown.toLocaleString('fa-IR')}٪</span>
          </div>
        </div>
        <div class="pp-inst-group">
          <span class="pp-inst-sub-lbl">مدت بازپرداخت</span>
          <div id="ppInstMonths" class="pp-inst-months" role="group" aria-label="انتخاب تعداد اقساط">
            ${instCfg.months.map((m) => `<button type="button" class="${m === ssrActiveMonth ? 'active' : ''}" data-month="${m}" aria-pressed="${m === ssrActiveMonth}">${m.toLocaleString('fa-IR')} ماه</button>`).join('')}
          </div>
        </div>
        <div class="pp-inst-foot">
          <p class="pp-inst-note">${escapeHtml(instCfg.note)}</p>
          ${ssrPhone ? `<a href="${escapeHtml(ssrPhoneHref)}" class="pp-inst-call"><span>مشاوره اقساطی</span></a>` : ''}
        </div>
      </div>
      <div class="pp-inst-summary" aria-live="polite">
        <div class="pp-inst-monthly">
          <span>مبلغ تقریبی هر قسط</span>
          <strong id="ppInstMonthly">${ssrInitInst.monthly.toLocaleString('fa-IR')} <small>تومان / ماه</small></strong>
        </div>
        <dl class="pp-inst-rows">
          <div><dt>قیمت نقدی</dt><dd id="ppInstCashPrice">${priceFa} تومان</dd></div>
          <div><dt>پیش‌پرداخت</dt><dd id="ppInstDownVal">${ssrInitInst.dp.toLocaleString('fa-IR')} تومان</dd></div>
          <div><dt>مبلغ باقی‌مانده (تسهیلات)</dt><dd id="ppInstPrincipal">${ssrInitInst.prin.toLocaleString('fa-IR')} تومان</dd></div>
          <div><dt>سود و کارمزد کل</dt><dd id="ppInstProfit">${ssrInitInst.profit.toLocaleString('fa-IR')} تومان</dd></div>
          <div class="total"><dt>جمع کل پرداختی</dt><dd id="ppInstTotal">${ssrInitInst.total.toLocaleString('fa-IR')} تومان</dd></div>
        </dl>
      </div>
    </div>
  </section>` : ''}
  <section class="pp-section">
    <div class="pp-section-head"><h3>مشخصات فنی ${escapeHtml(p.name)}</h3></div>
    <dl class="pp-spec-list">
      ${specsList.map((s) => `<div class="pp-spec-row"><dt>${escapeHtml(s.label)}</dt><dd>${escapeHtml(s.value)}</dd></div>`).join('')}
      <div class="pp-spec-row"><dt>برند</dt><dd><a class="pp-inline-link" href="/brand/${encodeURIComponent(brandToSlug(p.brand))}">${escapeHtml(p.brand)}</a></dd></div>
      <div class="pp-spec-row"><dt>دسته‌بندی</dt><dd><a class="pp-inline-link" href="/category/${encodeURIComponent(p.category)}">${escapeHtml(catLabel)}</a></dd></div>
    </dl>
  </section>
  ${(ssrReviewSummary || ssrPros.length || ssrCons.length || ssrHasVideo) ? `<section class="pp-section pp-short-review" id="ppShortReview" aria-label="بررسی کوتاه تخصصی">
    <div class="pp-section-head">
      <div>
        <h3>بررسی کوتاه تخصصی</h3>
        <p class="pp-section-desc">جمع‌بندی نکات کلیدی، مزایا و محدودیت‌های این مدل پیش از خرید.</p>
      </div>
    </div>
    ${ssrReviewSummary ? `<p class="pp-sr-summary">${escapeHtml(ssrReviewSummary)}</p>` : ''}
    ${(ssrPros.length || ssrCons.length) ? `<div class="pp-pc-grid">
      ${ssrPros.length ? `<div class="pp-pc-card pp-pros">
        <h4>نقاط قوت</h4>
        <ul>${ssrPros.map((item) => `<li><span class="pp-pc-mark" aria-hidden="true">+</span><span>${escapeHtml(item)}</span></li>`).join('')}</ul>
      </div>` : ''}
      ${ssrCons.length ? `<div class="pp-pc-card pp-cons">
        <h4>نقاط ضعف</h4>
        <ul>${ssrCons.map((item) => `<li><span class="pp-pc-mark" aria-hidden="true">−</span><span>${escapeHtml(item)}</span></li>`).join('')}</ul>
      </div>` : ''}
    </div>` : ''}
    ${ssrHasVideo ? (ssrIsDirectVideo
      ? `<div class="pp-video-wrap"><div class="pp-video-head">ویدیوی بررسی کوتاه</div><video controls preload="metadata" playsinline src="${escapeHtml(ssrVideoUrl)}"></video></div>`
      : `<a class="pp-video-link" href="${escapeHtml(ssrVideoUrl)}" target="_blank" rel="noopener noreferrer"><span class="pp-video-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span><span class="pp-video-txt"><strong>مشاهده ویدیوی بررسی کوتاه</strong><small>بازشدن در پنجره جدید</small></span><span aria-hidden="true">←</span></a>`) : ''}
  </section>` : ''}
  ${ssrGallery.length ? `<div id="ssrLightbox" class="pp-lightbox" role="dialog" aria-modal="true" aria-label="بزرگ‌نمایی تصویر محصول">
    <div class="pp-lb-backdrop" id="ssrLbBg"></div>
    <div class="pp-lb-panel">
      <button type="button" class="pp-lb-close" id="ssrLbClose" aria-label="بستن بزرگ‌نمایی">×</button>
      ${ssrGallery.length > 1 ? `<button type="button" class="pp-lb-nav prev" id="ssrLbPrev" aria-label="تصویر قبلی">‹</button><button type="button" class="pp-lb-nav next" id="ssrLbNext" aria-label="تصویر بعدی">›</button>` : ''}
      <img id="ssrLbImg" src="${escapeHtml(ssrGallery[0].url)}" alt="${escapeHtml(p.name)}">
      <div class="pp-lb-cap" id="ssrLbCap">${escapeHtml(ssrGallery[0].caption)}</div>
    </div>
  </div>` : ''}
  <script>(function(){var fa=function(n){return Number(n||0).toLocaleString('fa-IR')};var sec=document.getElementById('ppInstallment'),sl=document.getElementById('ppInstSlider'),mw=document.getElementById('ppInstMonths'),vw=document.getElementById('ssrVariants');var curPrice=sec?(+sec.dataset.price||0):0,formula=sec?sec.dataset.formula:'flat',rate=sec?(+sec.dataset.rate||0)/100:0,feePct=sec?(+sec.dataset.fee||0)/100:0,step=sec?(+sec.dataset.rounding||10000):10000,month=sec?(+sec.dataset.month||12):12,maxM=mw?Math.max.apply(null,Array.prototype.map.call(mw.querySelectorAll('button'),function(b){return +b.dataset.month||12})):month;var rnd=function(v){return step>1?Math.round(v/step)*step:Math.round(v)};var calc=function(pr,pct,m){var dp=Math.min(pr,Math.max(0,rnd(pr*pct/100))),prin=Math.max(0,pr-dp),fee=prin*feePct,intr=formula==='compound'?(rate===0?0:Math.max(0,(prin*(rate*Math.pow(1+rate,m))/(Math.pow(1+rate,m)-1))*m-prin)):prin*rate*m,mo=rnd(m>0?(prin+intr+fee)/m:0),tot=dp+mo*m,prof=Math.max(0,tot-pr);return{dp:dp,prin:prin,mo:mo,prof:prof,tot:tot}};var upd=function(){if(!sec||!sl)return;var pct=+sl.value||0,r=calc(curPrice,pct,month);document.getElementById('ppInstDownPct').textContent=fa(pct)+'٪';document.getElementById('ppInstDownHint').textContent=fa(r.dp)+' تومان';var cp=document.getElementById('ppInstCashPrice');if(cp)cp.textContent=fa(curPrice)+' تومان';document.getElementById('ppInstMonthly').innerHTML=fa(r.mo)+' <small>تومان / ماه</small>';document.getElementById('ppInstDownVal').textContent=fa(r.dp)+' تومان';document.getElementById('ppInstPrincipal').textContent=fa(r.prin)+' تومان';document.getElementById('ppInstProfit').textContent=fa(r.prof)+' تومان';document.getElementById('ppInstTotal').textContent=fa(r.tot)+' تومان';var hm=document.getElementById('ssrInstHintMo');if(hm)hm.textContent=fa(calc(curPrice,pct,maxM).mo);};if(sl)sl.addEventListener('input',upd);if(mw)mw.querySelectorAll('button').forEach(function(b){b.addEventListener('click',function(){month=+b.dataset.month||12;mw.querySelectorAll('button').forEach(function(x){var on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on?'true':'false');});upd();});});if(vw)vw.querySelectorAll('.pp-variant-btn').forEach(function(b){b.addEventListener('click',function(){vw.querySelectorAll('.pp-variant-btn').forEach(function(x){var on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on?'true':'false');});curPrice=+b.dataset.price||0;var oldP=+b.dataset.old||0,stk=+b.dataset.stock||0,lbl=b.dataset.label||'';var vl=document.getElementById('ssrVariantLbl');if(vl)vl.textContent=lbl;var pn=document.getElementById('ssrPriceNow');if(pn)pn.innerHTML=fa(curPrice)+' <span>تومان</span>';var po=document.getElementById('ssrPriceOld');if(po){po.style.display=oldP>curPrice?'':'none';po.textContent=oldP>curPrice?fa(oldP)+' تومان':'';}var sb=document.getElementById('ssrStockBadge');if(sb){sb.className='pp-stock '+(stk>0?(stk<=3?'low':'in'):'out');sb.textContent=stk>0?'موجود در انبار ('+fa(stk)+' عدد)':'ناموجود';}upd();});});var thumbs=document.querySelectorAll('#ssrThumbs .pp-thumb'),gIdx=0,lb=document.getElementById('ssrLightbox');var showImg=function(i){if(!thumbs.length)return;gIdx=(i+thumbs.length)%thumbs.length;var t=thumbs[gIdx],u=t.dataset.url,c=t.dataset.cap;var mi=document.getElementById('ssrMainImg'),li=document.getElementById('ssrLbImg'),ag=document.getElementById('ssrStageAngle'),ct=document.getElementById('ssrStageCounter'),lc=document.getElementById('ssrLbCap');if(mi){mi.src=u;mi.alt=c;}if(li){li.src=u;li.alt=c;}if(ag)ag.textContent=c;if(ct)ct.textContent=fa(gIdx+1)+' / '+fa(thumbs.length);if(lc)lc.textContent=c+' ('+fa(gIdx+1)+' از '+fa(thumbs.length)+')';thumbs.forEach(function(x,k){var on=k===gIdx;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on?'true':'false');});};thumbs.forEach(function(t,k){t.addEventListener('click',function(){showImg(k);});});var pB=document.getElementById('ssrPrevBtn'),nB=document.getElementById('ssrNextBtn'),lpB=document.getElementById('ssrLbPrev'),lnB=document.getElementById('ssrLbNext');if(pB)pB.addEventListener('click',function(e){e.stopPropagation();showImg(gIdx-1);});if(nB)pB.addEventListener('click',function(e){e.stopPropagation();showImg(gIdx+1);});if(lpB)lpB.addEventListener('click',function(){showImg(gIdx-1);});if(lnB)lnB.addEventListener('click',function(){showImg(gIdx+1);});var openLb=function(){if(!lb)return;lb.classList.add('open');if(thumbs.length)showImg(gIdx);};var closeLb=function(){if(lb)lb.classList.remove('open');};var st=document.getElementById('ssrStage'),zb=document.getElementById('ssrZoomBtn'),lcB=document.getElementById('ssrLbClose'),lbg=document.getElementById('ssrLbBg');if(st)st.addEventListener('click',openLb);if(zb)zb.addEventListener('click',function(e){e.stopPropagation();openLb();});if(lcB)lcB.addEventListener('click',closeLb);if(lbg)lbg.addEventListener('click',closeLb);document.addEventListener('keydown',function(e){if(!lb||!lb.classList.contains('open'))return;if(e.key==='Escape')closeLb();else if(e.key==='ArrowLeft')showImg(gIdx+1);else if(e.key==='ArrowRight')showImg(gIdx-1);});})();</script>
  <section class="pp-section" id="ppQa">
    <div class="pp-section-head">
      <h3>پرسش و پاسخ فنی (${approvedQuestions.length.toLocaleString('fa-IR')})</h3>
      <a class="pp-inline-link pp-see-all" href="/#product-${p.id}">ثبت پرسش جدید</a>
    </div>
    ${approvedQuestions.length ? `<div class="qa-list">${approvedQuestions.map((q) => `<article class="qa-item">
      <div class="qa-q">
        <span class="qa-badge q" aria-hidden="true">س</span>
        <div class="qa-body">
          <p class="qa-text">${escapeHtml(q.question)}</p>
          <small class="qa-meta">${escapeHtml(q.author_name)}</small>
        </div>
      </div>
      ${q.answer ? `<div class="qa-a">
        <span class="qa-badge a" aria-hidden="true">پ</span>
        <div class="qa-body">
          <p class="qa-text">${escapeHtml(q.answer)}</p>
          <small class="qa-meta">${escapeHtml(q.answered_by || 'تیم فنی فروشگاه')}</small>
        </div>
      </div>` : ''}
    </article>`).join('')}</div>` : '<p class="rv-empty">هنوز پرسش فنی برای این محصول ثبت نشده است. اولین سوال را بپرسید!</p>'}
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

// ---------- بخش راهنمای خرید و مقالات مقایسه‌ای (SSR سئو-محور) ----------
const ARTICLE_CAT_LABEL = {
  guide: 'راهنمای خرید',
  comparison: 'مقایسه تخصصی',
  student: 'دانشجویی',
  gaming: 'گیمینگ',
  engineering: 'مهندسی و برنامه‌نویسی',
  work: 'اداری و اولترابوک'
};

function renderArticleBodyHtml(text) {
  const blocks = String(text || '').split(/\n{2,}/);
  const out = [];
  for (const rawBlock of blocks) {
    const lines = rawBlock.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    let bullets = [];
    const flushBullets = () => {
      if (bullets.length) {
        out.push(`<ul class="blog-list">${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`);
        bullets = [];
      }
    };
    for (const line of lines) {
      if (line.startsWith('## ')) {
        flushBullets();
        out.push(`<h2>${escapeHtml(line.slice(3).trim())}</h2>`);
      } else if (line.startsWith('### ')) {
        flushBullets();
        out.push(`<h3>${escapeHtml(line.slice(4).trim())}</h3>`);
      } else if (/^[-•*]\s+/.test(line)) {
        bullets.push(line.replace(/^[-•*]\s+/, '').trim());
      } else {
        flushBullets();
        out.push(`<p>${escapeHtml(line)}</p>`);
      }
    }
    flushBullets();
  }
  return out.join('\n');
}

app.get(['/blog', '/blog/'], (req, res) => {
  const db = require('./db');
  const seo = getSeoSettings();
  const siteName = seo.siteName || 'لپ تاپ خانه';
  const baseUrl = getBaseUrl(req);
  const cat = typeof req.query.category === 'string' && ARTICLE_CAT_LABEL[req.query.category] ? req.query.category : 'all';
  const rows = cat === 'all'
    ? db.prepare("SELECT id, slug, title, excerpt, category, cover_image, read_time_min, author_name, published_at FROM articles WHERE status = 'published' ORDER BY published_at DESC, id DESC").all()
    : db.prepare("SELECT id, slug, title, excerpt, category, cover_image, read_time_min, author_name, published_at FROM articles WHERE status = 'published' AND category = ? ORDER BY published_at DESC, id DESC").all(cat);
  const canonicalUrl = cat === 'all' ? `${baseUrl}/blog` : `${baseUrl}/blog?category=${encodeURIComponent(cat)}`;
  const title = cat === 'all'
    ? `راهنمای خرید و مقالات مقایسه‌ای لپ‌تاپ | ${siteName}`
    : `${ARTICLE_CAT_LABEL[cat]} — راهنمای خرید لپ‌تاپ | ${siteName}`;
  const desc = 'راهنماهای کاربردی خرید لپ‌تاپ و مقالات مقایسه‌ای تخصصی متصل به مدل‌های واقعی و قیمت به‌روز فروشگاه.';
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'CollectionPage', name: title, description: desc, url: canonicalUrl, inLanguage: 'fa' },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: siteName, item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'راهنمای خرید', item: `${baseUrl}/blog` }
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
<meta name="robots" content="${escapeHtml(seo.seoRobots)}">${extraSeoMetaTags(seo)}
<meta name="theme-color" content="#12b76a">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2312b76a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16'/%3E%3C/svg%3E">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="${escapeHtml(siteName)}">
<meta property="og:url" content="${escapeHtml(canonicalUrl)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(desc)}">
<meta property="og:image" content="${escapeHtml(resolveAbsoluteUrl(baseUrl, seo.seoOgImage))}">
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
      <a href="/#products">محصولات</a>
      <a href="/blog" class="active">راهنمای خرید</a>
      <a href="/advice">مشاوره تخصصی</a>
      <a href="/track">پیگیری سفارش</a>
    </nav>
    <a href="/#products" class="pp-btn">مشاهده فروشگاه</a>
  </div>
</header>
<main class="container blog-main">
  <nav class="advice-crumb" aria-label="مسیر صفحه">
    <a href="/">فروشگاه</a><span aria-hidden="true">/</span><span>راهنمای خرید و مقالات مقایسه‌ای</span>
  </nav>
  <header class="blog-head">
    <h1>راهنمای خرید و <span class="grad">مقالات مقایسه‌ای</span></h1>
    <p>بررسی‌های کاربردی و راهنماهای انتخاب لپ‌تاپ بر اساس بودجه و کاربری؛ متصل مستقیم به قیمت و موجودی واقعی محصولات.</p>
  </header>
  <nav class="blog-cats" aria-label="فیلتر موضوع مقالات">
    <a href="/blog" class="${cat === 'all' ? 'active' : ''}">همه مطالب</a>
    ${Object.entries(ARTICLE_CAT_LABEL).map(([k, lbl]) => `<a href="/blog?category=${encodeURIComponent(k)}" class="${cat === k ? 'active' : ''}">${escapeHtml(lbl)}</a>`).join('')}
  </nav>
  ${rows.length ? `<div class="blog-grid">
    ${rows.map((a) => `<article class="blog-card">
      <a href="/blog/${encodeURIComponent(a.slug)}" class="blog-card-media">
        ${a.cover_image ? `<img src="${escapeHtml(a.cover_image)}" alt="${escapeHtml(a.title)}" loading="lazy" decoding="async">` : ''}
      </a>
      <div class="blog-card-body">
        <div class="blog-card-meta">
          <span>${escapeHtml(ARTICLE_CAT_LABEL[a.category] || 'راهنمای خرید')}</span>
          <span aria-hidden="true">·</span>
          <span>${Number(a.read_time_min || 5).toLocaleString('fa-IR')} دقیقه مطالعه</span>
        </div>
        <h2><a href="/blog/${encodeURIComponent(a.slug)}">${escapeHtml(a.title)}</a></h2>
        <p>${escapeHtml(a.excerpt || '')}</p>
        <div class="blog-card-foot">
          <small>${escapeHtml(a.author_name || siteName)}</small>
          <a href="/blog/${encodeURIComponent(a.slug)}" class="blog-read-link">مطالعه و مقایسه ←</a>
        </div>
      </div>
    </article>`).join('')}
  </div>` : '<p class="rv-empty">مقاله‌ای در این دسته‌بندی ثبت نشده است.</p>'}
</main>
${renderSsrFooter(siteName)}
</body>
</html>`;
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(html);
});

app.get('/blog/:slug', (req, res) => {
  const db = require('./db');
  const slug = String(req.params.slug || '').trim();
  const a = db.prepare("SELECT * FROM articles WHERE slug = ? AND status = 'published'").get(slug);
  if (!a) return res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
  const seo = getSeoSettings();
  const siteName = seo.siteName || 'لپ تاپ خانه';
  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}/blog/${encodeURIComponent(a.slug)}`;
  const catLabel = ARTICLE_CAT_LABEL[a.category] || 'راهنمای خرید';
  let productIds = [];
  try {
    const parsed = JSON.parse(a.product_ids || '[]');
    if (Array.isArray(parsed)) productIds = parsed.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  } catch (_) {}
  let linkedProducts = [];
  if (productIds.length) {
    const ph = productIds.map(() => '?').join(',');
    const rows = db.prepare(`SELECT id, name, brand, category, price, old_price, stock, image, rate, cpu, gpu, ram_gb, storage_gb, weight_kg FROM products WHERE id IN (${ph}) AND status = 'on'`).all(...productIds);
    const byId = new Map(rows.map((r) => [r.id, r]));
    linkedProducts = productIds.map((id) => byId.get(id)).filter(Boolean);
  }
  const relatedArticles = db
    .prepare("SELECT slug, title, excerpt, category, cover_image, read_time_min FROM articles WHERE status = 'published' AND id != ? ORDER BY (category = ?) DESC, id DESC LIMIT 3")
    .all(a.id, a.category);

  const imgAbs = resolveAbsoluteUrl(baseUrl, a.cover_image || seo.seoOgImage);
  const title = `${a.title} | ${siteName}`;
  const desc = a.excerpt || `${a.title} — راهنمای تخصصی خرید و مقایسه لپ‌تاپ در ${siteName}.`;
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: a.title,
        description: desc,
        image: imgAbs,
        author: { '@type': 'Organization', name: a.author_name || siteName },
        publisher: { '@type': 'Organization', name: siteName },
        mainEntityOfPage: canonicalUrl,
        datePublished: a.published_at || new Date().toISOString(),
        dateModified: a.updated_at || a.published_at || new Date().toISOString(),
        inLanguage: 'fa'
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: siteName, item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'راهنمای خرید', item: `${baseUrl}/blog` },
          { '@type': 'ListItem', position: 3, name: a.title, item: canonicalUrl }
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
<meta name="robots" content="${escapeHtml(seo.seoRobots)}">${extraSeoMetaTags(seo)}
<meta name="theme-color" content="#12b76a">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2312b76a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16'/%3E%3C/svg%3E">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta property="og:type" content="article">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="${escapeHtml(siteName)}">
<meta property="og:url" content="${escapeHtml(canonicalUrl)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(desc)}">
<meta property="og:image" content="${escapeHtml(imgAbs)}">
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
      <a href="/#products">محصولات</a>
      <a href="/blog" class="active">راهنمای خرید</a>
      <a href="/advice">مشاوره تخصصی</a>
      <a href="/track">پیگیری سفارش</a>
    </nav>
    <a href="/blog" class="pp-btn">همه مقالات</a>
  </div>
</header>
<main class="container blog-article-main">
  <nav class="advice-crumb" aria-label="مسیر صفحه">
    <a href="/">فروشگاه</a><span aria-hidden="true">/</span>
    <a href="/blog">راهنمای خرید</a><span aria-hidden="true">/</span>
    <span>${escapeHtml(catLabel)}</span>
  </nav>
  <article class="blog-article">
    <header class="blog-art-head">
      <div class="blog-card-meta">
        <span>${escapeHtml(catLabel)}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(a.author_name || siteName)}</span>
        <span aria-hidden="true">·</span>
        <span>${Number(a.read_time_min || 5).toLocaleString('fa-IR')} دقیقه مطالعه</span>
      </div>
      <h1>${escapeHtml(a.title)}</h1>
      ${a.excerpt ? `<p class="blog-art-lead">${escapeHtml(a.excerpt)}</p>` : ''}
      ${a.cover_image ? `<figure class="blog-art-cover"><img src="${escapeHtml(a.cover_image)}" alt="${escapeHtml(a.title)}"></figure>` : ''}
    </header>
    <div class="blog-prose">
      ${renderArticleBodyHtml(a.content)}
    </div>
  </article>

  ${linkedProducts.length ? `<section class="pp-section blog-products" aria-label="مدل‌های معرفی‌شده در این راهنما">
    <div class="pp-section-head">
      <div>
        <h3>مدل‌های معرفی‌شده در این راهنما</h3>
        <p class="pp-section-desc">قیمت و موجودی این کارت‌ها به‌صورت زنده از فروشگاه خوانده می‌شود.</p>
      </div>
      <a href="/#products" class="pp-inline-link pp-see-all">مشاهده همه محصولات</a>
    </div>
    <div class="blog-prod-grid">
      ${linkedProducts.map((r) => {
        const room = SEO_ROOM_MAP[r.category] || 'office';
        const specs = [
          r.ram_gb ? `${Number(r.ram_gb).toLocaleString('fa-IR')}GB RAM` : '',
          r.storage_gb ? formatStorageShortFa(r.storage_gb) : '',
          r.weight_kg ? `${Number(r.weight_kg).toLocaleString('fa-IR')} کیلوگرم` : ''
        ].filter(Boolean).join(' · ');
        return `<a class="pp-rel-card" href="/product/${r.id}" data-room="${room}">
          <div class="pp-rel-media" data-room="${room}">
            ${r.stock <= 0 ? '<span class="off pp-rel-off" style="background:#667085">ناموجود</span>' : ''}
            ${r.image ? `<img class="photo" src="${escapeHtml(r.image)}" alt="${escapeHtml(r.name)}" loading="lazy" decoding="async">` : ''}
          </div>
          <div class="pp-rel-body">
            <div class="pp-rel-reason">${escapeHtml(r.brand)} · ${escapeHtml(SEO_CAT_LABEL[r.category] || 'لپ‌تاپ')}</div>
            <h4>${escapeHtml(r.name)}</h4>
            ${specs ? `<div class="blog-prod-specs">${escapeHtml(specs)}</div>` : ''}
            <div class="pp-rel-foot">
              <div class="pp-rel-price">
                ${r.old_price > r.price ? `<span class="old">${Number(r.old_price).toLocaleString('fa-IR')}</span>` : ''}
                <span class="new">${Number(r.price || 0).toLocaleString('fa-IR')} <small>تومان</small></span>
              </div>
              <span class="blog-prod-cta">مشاهده و خرید ←</span>
            </div>
          </div>
        </a>`;
      }).join('')}
    </div>
    ${linkedProducts.length >= 2 ? `<div class="blog-cmp-wrap">
      <h4 class="blog-cmp-title">جدول مقایسه سریع مدل‌های معرفی‌شده</h4>
      <div class="blog-cmp-scroll">
        <table class="blog-cmp-table">
          <thead>
            <tr>
              <th>مدل</th>
              <th>پردازنده</th>
              <th>گرافیک</th>
              <th>رم / SSD</th>
              <th>وزن</th>
              <th>قیمت</th>
            </tr>
          </thead>
          <tbody>
            ${linkedProducts.map((r) => `<tr>
              <td><a href="/product/${r.id}">${escapeHtml(r.name)}</a></td>
              <td>${escapeHtml(r.cpu || '—')}</td>
              <td>${escapeHtml(r.gpu || '—')}</td>
              <td>${escapeHtml([r.ram_gb ? `${Number(r.ram_gb)}GB` : '', r.storage_gb ? formatStorageShortFa(r.storage_gb) : ''].filter(Boolean).join(' / ') || '—')}</td>
              <td>${r.weight_kg ? `${Number(r.weight_kg).toLocaleString('fa-IR')} کیلوگرم` : '—'}</td>
              <td class="price">${Number(r.price || 0).toLocaleString('fa-IR')} تومان</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>` : ''}
  </section>` : ''}

  ${relatedArticles.length ? `<section class="pp-section" aria-label="سایر راهنماهای خرید">
    <div class="pp-section-head">
      <h3>مطالب مرتبط</h3>
      <a href="/blog" class="pp-inline-link pp-see-all">مشاهده همه راهنماها</a>
    </div>
    <div class="blog-grid blog-grid-3">
      ${relatedArticles.map((ra) => `<article class="blog-card">
        <a href="/blog/${encodeURIComponent(ra.slug)}" class="blog-card-media">
          ${ra.cover_image ? `<img src="${escapeHtml(ra.cover_image)}" alt="${escapeHtml(ra.title)}" loading="lazy" decoding="async">` : ''}
        </a>
        <div class="blog-card-body">
          <div class="blog-card-meta"><span>${escapeHtml(ARTICLE_CAT_LABEL[ra.category] || 'راهنمای خرید')}</span><span aria-hidden="true">·</span><span>${Number(ra.read_time_min || 5).toLocaleString('fa-IR')} دقیقه</span></div>
          <h2><a href="/blog/${encodeURIComponent(ra.slug)}">${escapeHtml(ra.title)}</a></h2>
          <p>${escapeHtml(ra.excerpt || '')}</p>
        </div>
      </article>`).join('')}
    </div>
  </section>` : ''}
</main>
${renderSsrFooter(siteName)}
</body>
</html>`;
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(html);
});

app.get(['/partner', '/partner/'], (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, '..', 'public', 'partner.html'));
});

app.get('/robots.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.type('text/plain; charset=utf-8').send(`User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /partner\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const db = require('./db');
  const baseUrl = getBaseUrl(req);
  const today = new Date().toISOString().slice(0, 10);
  const activeProducts = db.prepare("SELECT id FROM products WHERE status = 'on' ORDER BY id ASC").all();
  const activeBrands = db.prepare("SELECT DISTINCT brand FROM products WHERE status = 'on' ORDER BY brand ASC").all().map((r) => r.brand);
  const publishedArticles = db.prepare("SELECT slug FROM articles WHERE status = 'published' ORDER BY id DESC").all();
  const urls = [
    `<url><loc>${escapeXml(baseUrl)}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${escapeXml(baseUrl)}/blog</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`,
    `<url><loc>${escapeXml(baseUrl)}/advice</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`,
    `<url><loc>${escapeXml(baseUrl)}/track</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`,
    ...Object.keys(SEO_CAT_LABEL).map((c) => `<url><loc>${escapeXml(baseUrl)}/category/${encodeURIComponent(c)}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`),
    ...activeBrands.map((b) => `<url><loc>${escapeXml(baseUrl)}/brand/${encodeURIComponent(brandToSlug(b))}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>`),
    ...activeProducts.map((p) => `<url><loc>${escapeXml(baseUrl)}/product/${p.id}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`),
    ...publishedArticles.map((a) => `<url><loc>${escapeXml(baseUrl)}/blog/${encodeURIComponent(a.slug)}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`)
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
