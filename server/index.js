// server/index.js
// نقطه‌ی ورود سرور. فایل‌های public/ را سرو می‌کند و API زیر /api را فعال می‌سازد.

require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');

const { securityHeaders, noStore, corsOptions } = require('./middleware/security');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const customerRoutes = require('./routes/customers');
const settingsRoutes = require('./routes/settings');
const statsRoutes = require('./routes/stats');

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

// مسیر ناشناخته‌ی API باید JSON برگرداند، نه صفحه‌ی HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد.' });
});

// مسیر تمیز و سئو-محور صفحه مشاوره تخصصی خرید لپ‌تاپ
app.get(['/advice', '/advice/'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'advice.html'));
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
function getBaseUrl(req) {
  return (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}
const SEO_CAT_LABEL = {
  gaming: 'گیمینگ',
  work: 'اداری و حرفه‌ای',
  engineering: 'مهندسی و طراحی',
  ultrabook: 'اولترابوک',
  student: 'دانشجویی'
};
const SEO_ROOM_MAP = { gaming: 'gaming', student: 'student', engineering: 'eng' };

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

  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}/product/${p.id}`;
  const catLabel = SEO_CAT_LABEL[p.category] || 'لپ‌تاپ';
  const roomKey = SEO_ROOM_MAP[p.category] || 'office';
  const imgUrl = p.image ? (p.image.startsWith('http') ? p.image : `${baseUrl}${p.image.startsWith('/') ? '' : '/'}${p.image}`) : `${baseUrl}/images/rooms/${roomKey}-day.webp`;
  const priceFa = Number(p.price || 0).toLocaleString('fa-IR');
  const oldPriceFa = Number(p.old_price || 0).toLocaleString('fa-IR');
  const specsList = String(p.specs || '').split('|').map((s) => s.trim()).filter(Boolean);
  const title = `خرید ${p.name} | ${siteName}`;
  const desc = `${p.name} (${p.brand}) مناسب ${catLabel} — ${specsList.join('، ')}. قیمت ${priceFa} تومان با گارانتی معتبر ۱۸ ماهه و ارسال سریع از ${siteName}.`;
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
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'IRR',
          price: String(priceRial),
          availability
        },
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: String(p.rate || 4.8),
          bestRating: '5',
          ratingCount: '12'
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: siteName, item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: catLabel, item: `${baseUrl}/?cat=${encodeURIComponent(p.category)}#products` },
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
<meta name="robots" content="index, follow">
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
<link href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css" rel="stylesheet">
<link href="/css/site.css" rel="stylesheet">
<script>try{var t=localStorage.getItem('lk-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
</head>
<body class="advice-page-body">
<header class="advice-topbar">
  <div class="container advice-topbar-inner">
    <a href="/" class="advice-brand"><span>${escapeHtml(siteName)}</span></a>
    <nav class="advice-nav" aria-label="ناوبری اصلی">
      <a href="/">صفحه اصلی</a>
      <a href="/?cat=${encodeURIComponent(p.category)}#products">${escapeHtml(catLabel)}</a>
      <a href="/advice">مشاوره تخصصی</a>
    </nav>
    <a href="/#product-${p.id}" class="pp-btn">خرید و سبد خرید</a>
  </div>
</header>
<main class="pp-wrap" data-room="${roomKey}">
  <nav class="advice-crumb" aria-label="مسیر صفحه">
    <a href="/">فروشگاه</a><span aria-hidden="true">/</span>
    <a href="/?cat=${encodeURIComponent(p.category)}#products">${escapeHtml(catLabel)}</a><span aria-hidden="true">/</span>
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
      ${specsList.map((s) => `<div class="pp-spec-row"><dt>ویژگی</dt><dd>${escapeHtml(s)}</dd></div>`).join('')}
      <div class="pp-spec-row"><dt>برند</dt><dd>${escapeHtml(p.brand)}</dd></div>
      <div class="pp-spec-row"><dt>دسته‌بندی</dt><dd>${escapeHtml(catLabel)}</dd></div>
    </dl>
  </section>
  ${related.length ? `<section class="pp-section">
    <div class="pp-section-head"><h3>محصولات مرتبط و پیشنهادی</h3><a class="pp-inline-link pp-see-all" href="/?cat=${encodeURIComponent(p.category)}#products">مشاهده همه مدل‌های ${escapeHtml(catLabel)}</a></div>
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
<footer>
  <div class="container footer-grid">
    <div><b class="footer-brand">${escapeHtml(siteName)}</b><p>مرجع تخصصی خرید لپ‌تاپ در ایران</p></div>
    <div><b>دسترسی سریع</b><p><a href="/">صفحه اصلی</a><br><a href="/advice">مشاوره تخصصی</a></p></div>
  </div>
  <p class="copy">© ۱۴۰۵ ${escapeHtml(siteName)} — تمامی حقوق محفوظ است.</p>
</footer>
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
  const urls = [
    `<url><loc>${escapeXml(baseUrl)}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${escapeXml(baseUrl)}/advice</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`,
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
      { name: 'MacBook Pro M3 Pro', brand: 'Apple', category: 'engineering', price: 84900000, old_price: 99900000, stock: 14, emoji: '🍎', specs: 'رم ۱۸ گیگ | SSD ۵۱۲ گیگ | نمایشگر ۱۴.۲ اینچ', description: 'قدرتمندترین انتخاب برای برنامه‌نویسی، طراحی و تولید محتوا با باتری فوق‌العاده.', rate: 4.9 },
      { name: 'ASUS ROG Strix G16', brand: 'ASUS', category: 'gaming', price: 92500000, old_price: 108000000, stock: 6, emoji: '🎮', specs: 'Core i9 | RTX 4070 | رم ۱۶ گیگ | SSD ۵۱۲ گیگ', description: 'برای گیمینگ حرفه‌ای با نرخ نوسازی ۱۶۵ هرتز.', rate: 4.8 },
      { name: 'Lenovo ThinkPad X1 Carbon', brand: 'Lenovo', category: 'work', price: 68900000, old_price: 78000000, stock: 20, emoji: '💼', specs: 'Core Ultra 7 | رم ۱۶ گیگ | وزن ۱.۱ کیلوگرم', description: 'اولترابوک سازمانی سبک و مقاوم با باتری طولانی‌مدت.', rate: 4.7 },
      { name: 'HP Victus 15', brand: 'HP', category: 'gaming', price: 48500000, old_price: 56000000, stock: 2, emoji: '🔥', specs: 'Ryzen 7 | RTX 4050 | رم ۱۶ گیگ | SSD یک ترابایت', description: 'بهترین تعادل قیمت و قدرت برای گیمرها.', rate: 4.6 },
      { name: 'MacBook Air M3', brand: 'Apple', category: 'ultrabook', price: 57900000, old_price: 65000000, stock: 18, emoji: '✨', specs: 'رم ۱۶ گیگ | SSD ۲۵۶ گیگ | کاملاً بی‌صدا', description: 'سبک‌ترین انتخاب اپل برای کار و تحصیل با باتری تا ۱۸ ساعت.', rate: 4.9 },
      { name: 'Dell Inspiron 3530', brand: 'Dell', category: 'student', price: 31500000, old_price: 37000000, stock: 25, emoji: '🎓', specs: 'Core i5 نسل ۱۳ | رم ۱۶ گیگ | SSD ۵۱۲ گیگ', description: 'انتخابی اقتصادی و مطمئن برای دانشجویان.', rate: 4.5 },
      { name: 'MSI Creator Z16', brand: 'MSI', category: 'engineering', price: 78400000, old_price: 89000000, stock: 8, emoji: '🎨', specs: 'RTX 4060 | نمایشگر لمسی ۱۶ اینچ | رم ۳۲ گیگ', description: 'ساخته‌شده برای طراحان و تولیدکنندگان محتوا.', rate: 4.7 },
      { name: 'Acer Swift Go 14', brand: 'Acer', category: 'student', price: 29800000, old_price: 34000000, stock: 30, emoji: '🌿', specs: 'Core i5 | رم ۱۶ گیگ | نمایشگر 2.5K', description: 'سبک، سریع و مقرون‌به‌صرفه؛ همراهی ایده‌آل برای تحصیل.', rate: 4.4 }
    ];
    const insert = db.prepare(`
      INSERT INTO products (name, brand, category, price, old_price, stock, status, emoji, specs, description, rate)
      VALUES (@name, @brand, @category, @price, @old_price, @stock, @status, @emoji, @specs, @description, @rate)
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
