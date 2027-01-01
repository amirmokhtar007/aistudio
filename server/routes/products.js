// server/routes/products.js
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// ستون‌های قابل نمایش در مسیرهای عمومی (بدون افشای ستون‌های داخلی احتمالی آینده)
const PUBLIC_COLUMNS = 'id, sku, name, brand, category, price, old_price, stock, status, emoji, specs, cpu, gpu, ram_gb, storage_gb, display, weight_kg, dedicated_gpu, description, review_summary, pros, cons, video_url, rate, image, created_at, updated_at';

const CATEGORIES = ['gaming', 'work', 'ultrabook', 'student', 'engineering'];
const STATUSES = ['on', 'off'];
const MAX_PRICE = 1e12;
const DEDICATED_GPU_RE = /\b(rtx|gtx|radeon\s*rx|rx\s*\d{3,4}|arc\s*a\d+|quadro|rtx\s*a\d+)\b/i;

function formatVariantLabel(v) {
  if (v.label && String(v.label).trim()) return String(v.label).trim();
  const parts = [];
  if (Number(v.ram_gb) > 0) parts.push(`${Number(v.ram_gb)}GB RAM`);
  if (Number(v.storage_gb) > 0) {
    const s = Number(v.storage_gb);
    parts.push(s >= 1024 && s % 1024 === 0 ? `${s / 1024}TB SSD` : `${s}GB SSD`);
  }
  return parts.join(' / ') || 'کانفیگ پایه';
}

function getVariantsMap(productIds) {
  const map = new Map();
  if (!Array.isArray(productIds) || !productIds.length) return map;
  const placeholders = productIds.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT id, product_id, ram_gb, storage_gb, label, price_delta, stock, is_default, sort_order
    FROM product_variants
    WHERE product_id IN (${placeholders})
    ORDER BY is_default DESC, sort_order ASC, id ASC
  `).all(...productIds);
  for (const r of rows) {
    const item = {
      id: r.id,
      product_id: r.product_id,
      ram_gb: Number(r.ram_gb || 0),
      storage_gb: Number(r.storage_gb || 0),
      label: r.label || '',
      display_label: formatVariantLabel(r),
      price_delta: Number(r.price_delta || 0),
      stock: Number(r.stock || 0),
      is_default: Number(r.is_default) ? 1 : 0,
      sort_order: Number(r.sort_order || 0)
    };
    if (!map.has(r.product_id)) map.set(r.product_id, []);
    map.get(r.product_id).push(item);
  }
  return map;
}

function parseVariantsInput(raw) {
  if (raw === undefined) return { omitted: true };
  if (!Array.isArray(raw)) return { error: 'لیست کانفیگ‌ها باید یک آرایه باشد.' };
  if (raw.length > 12) return { error: 'حداکثر ۱۲ کانفیگ برای هر محصول مجاز است.' };
  const cleaned = [];
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i] && typeof raw[i] === 'object' ? raw[i] : {};
    const ram_gb = intField(v.ram_gb, { min: 0, max: 512, fallback: 0 });
    if (ram_gb === null) return { error: `رم کانفیگ شماره ${i + 1} نامعتبر است.` };
    const storage_gb = intField(v.storage_gb, { min: 0, max: 16384, fallback: 0 });
    if (storage_gb === null) return { error: `حافظه SSD کانفیگ شماره ${i + 1} نامعتبر است.` };
    const price_delta = intField(v.price_delta, { min: -1e11, max: 1e11, fallback: 0 });
    if (price_delta === null) return { error: `اختلاف قیمت کانفیگ شماره ${i + 1} نامعتبر است.` };
    const stock = intField(v.stock, { min: 0, max: 1000000, fallback: 0 });
    if (stock === null) return { error: `موجودی کانفیگ شماره ${i + 1} نامعتبر است.` };
    const label = String(v.label ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
    if (!ram_gb && !storage_gb && !label) continue;
    cleaned.push({
      ram_gb,
      storage_gb,
      label,
      price_delta,
      stock,
      is_default: v.is_default ? 1 : 0,
      sort_order: i
    });
  }
  if (cleaned.length && !cleaned.some((x) => x.is_default)) {
    cleaned[0].is_default = 1;
  } else if (cleaned.length) {
    let seen = false;
    for (const x of cleaned) {
      if (x.is_default && !seen) seen = true;
      else x.is_default = 0;
    }
  }
  return { value: cleaned };
}

function replaceProductVariants(productId, variants) {
  db.prepare('DELETE FROM product_variants WHERE product_id = ?').run(productId);
  if (!variants.length) return;
  const ins = db.prepare(`
    INSERT INTO product_variants (product_id, ram_gb, storage_gb, label, price_delta, stock, is_default, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  variants.forEach((v, idx) => {
    ins.run(productId, v.ram_gb, v.storage_gb, v.label, v.price_delta, v.stock, v.is_default, idx);
  });
}

function getGalleryMap(productIds) {
  const map = new Map();
  if (!Array.isArray(productIds) || !productIds.length) return map;
  const placeholders = productIds.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT id, product_id, url, caption, sort_order
    FROM product_images
    WHERE product_id IN (${placeholders})
    ORDER BY sort_order ASC, id ASC
  `).all(...productIds);
  for (const r of rows) {
    if (!map.has(r.product_id)) map.set(r.product_id, []);
    map.get(r.product_id).push({
      id: r.id,
      url: r.url,
      caption: r.caption || '',
      sort_order: Number(r.sort_order || 0)
    });
  }
  return map;
}

const isSafeGalleryUrl = (v) => {
  if (typeof v !== 'string' || !v.trim()) return false;
  const s = v.trim();
  if (s.length < 900000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s)) return true;
  if (s.length <= 500 && /^\/images\/[A-Za-z0-9_\-/]+\.(webp|jpg|jpeg|png)$/i.test(s)) return true;
  if (s.length <= 500 && /^https:\/\/[^\s<>"]+$/i.test(s)) return true;
  return false;
};

const isSafeVideoUrl = (v) => {
  if (v === '' || v === undefined || v === null) return true;
  const s = String(v).trim();
  if (!s) return true;
  if (s.length > 500) return false;
  return /^https?:\/\/[^\s<>"]+$/i.test(s);
};

function parseGalleryInput(raw) {
  if (raw === undefined) return { omitted: true };
  if (!Array.isArray(raw)) return { error: 'لیست تصاویر گالری باید یک آرایه باشد.' };
  if (raw.length > 8) return { error: 'حداکثر ۸ تصویر اضافی برای گالری مجاز است.' };
  const cleaned = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] && typeof raw[i] === 'object' ? raw[i] : {};
    const url = String(item.url ?? '').trim();
    if (!url) continue;
    if (!isSafeGalleryUrl(url)) return { error: `آدرس یا فایل تصویر شماره ${i + 1} گالری نامعتبر است.` };
    const caption = String(item.caption ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
    cleaned.push({ url, caption, sort_order: i });
  }
  return { value: cleaned };
}

function replaceProductGallery(productId, gallery) {
  db.prepare('DELETE FROM product_images WHERE product_id = ?').run(productId);
  if (!gallery.length) return;
  const ins = db.prepare('INSERT INTO product_images (product_id, url, caption, sort_order) VALUES (?, ?, ?, ?)');
  gallery.forEach((g, idx) => ins.run(productId, g.url, g.caption, idx));
}

function rowToProduct(row, variants = [], gallery = []) {
  return { ...row, status: row.status, inStock: row.stock > 0, dedicated_gpu: Number(row.dedicated_gpu) ? 1 : 0, variants, gallery };
}

function formatStorageLabel(gb) {
  const n = Number(gb || 0);
  if (!n) return '';
  if (n >= 1024 && n % 1024 === 0) return `${(n / 1024).toLocaleString('fa-IR')} ترابایت SSD`;
  return `${n.toLocaleString('fa-IR')} گیگ SSD`;
}

function buildSpecsSummary({ cpu, gpu, ram_gb, storage_gb, display, weight_kg }) {
  const parts = [];
  if (cpu) parts.push(cpu);
  if (gpu) parts.push(gpu);
  if (ram_gb > 0) parts.push(`رم ${Number(ram_gb).toLocaleString('fa-IR')} گیگ`);
  if (storage_gb > 0) parts.push(formatStorageLabel(storage_gb));
  if (display) parts.push(`نمایشگر ${display}`);
  if (weight_kg > 0) parts.push(`وزن ${Number(weight_kg).toLocaleString('fa-IR')} کیلوگرم`);
  return parts.join(' | ').slice(0, 1000);
}

// عکس به‌صورت data URL (JPEG/PNG/WebP)، مسیر محلی امن /images/... یا لینک https:// پذیرفته می‌شود
const validImage = (v) => {
  if (v === '') return true;
  if (typeof v !== 'string') return false;
  const s = v.trim();
  if (!s) return true;
  if (s.length < 900000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s)) return true;
  if (s.length <= 500 && !s.includes('..') && /^\/images\/[A-Za-z0-9_\-/]+\.(webp|jpg|jpeg|png)$/i.test(s)) return true;
  if (s.length <= 500 && /^https:\/\/[^\s<>"]+$/i.test(s)) return true;
  return false;
};
router.use((req, res, next) => {
  const img = req.body && req.body.image;
  if (img !== undefined && !validImage(img)) return res.status(400).json({ error: 'عکس نامعتبر یا خیلی بزرگ است.' });
  next();
});

// عدد صحیح در بازه‌ی مجاز؛ برای مقدار خالی/نامعتبر null برمی‌گرداند
function intField(raw, { min, max, fallback }) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

// عدد اعشاری در بازه‌ی مجاز
function floatField(raw, { min, max, fallback, decimals = 2 }) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(n * factor) / factor;
}

// ورودی محصول را اعتبارسنجی و پاک‌سازی می‌کند؛ خروجی یا { value } است یا { error }
function parseProductInput(input, existing) {
  const b = input && typeof input === 'object' ? input : {};
  const pick = (key) => (b[key] !== undefined ? b[key] : existing ? existing[key] : undefined);

  const sku = String(pick('sku') ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);

  const name = String(pick('name') ?? '').trim();
  if (!name) return { error: 'نام محصول الزامی است.' };
  if (name.length > 120) return { error: 'نام محصول نباید بیشتر از ۱۲۰ کاراکتر باشد.' };

  const brand = String(pick('brand') ?? '').trim();
  if (!brand) return { error: 'برند محصول الزامی است.' };
  if (brand.length > 80) return { error: 'نام برند نباید بیشتر از ۸۰ کاراکتر باشد.' };

  const rawCat = pick('category');
  const category = rawCat === undefined || rawCat === null || rawCat === '' ? (existing ? existing.category : 'work') : String(rawCat);
  if (!CATEGORIES.includes(category)) return { error: 'دسته‌بندی انتخاب‌شده معتبر نیست.' };

  const rawStatus = pick('status');
  const status = rawStatus === undefined || rawStatus === null || rawStatus === '' ? (existing ? existing.status : 'on') : String(rawStatus);
  if (!STATUSES.includes(status)) return { error: 'وضعیت محصول باید «فعال» یا «غیرفعال» باشد.' };

  const price = intField(pick('price'), { min: 0, max: MAX_PRICE, fallback: null });
  if (price === null) return { error: 'قیمت محصول باید یک عدد صحیح نامنفی باشد.' };

  const oldPrice = intField(pick('old_price'), { min: 0, max: MAX_PRICE, fallback: 0 });
  if (oldPrice === null) return { error: 'قیمت قبل از تخفیف باید یک عدد صحیح نامنفی باشد.' };

  const stock = intField(pick('stock'), { min: 0, max: 1000000, fallback: 0 });
  if (stock === null) return { error: 'موجودی انبار باید عدد صحیح بین ۰ تا ۱٬۰۰۰٬۰۰۰ باشد.' };

  let rate;
  const rawRate = pick('rate');
  if (rawRate === undefined || rawRate === null || rawRate === '') {
    rate = existing ? existing.rate : 4.5;
  } else {
    rate = Number(rawRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 5) return { error: 'امتیاز محصول باید بین ۰ تا ۵ باشد.' };
    rate = Math.round(rate * 10) / 10;
  }

  const emoji = String(pick('emoji') ?? '').trim() || (existing ? existing.emoji : '💻') || '💻';
  if (Array.from(emoji).length > 4) return { error: 'ایموجی نباید بیشتر از ۴ کاراکتر باشد.' };

  const cpu = String(pick('cpu') ?? '').trim();
  if (cpu.length > 120) return { error: 'مشخصات پردازنده نباید بیشتر از ۱۲۰ کاراکتر باشد.' };

  const gpu = String(pick('gpu') ?? '').trim();
  if (gpu.length > 120) return { error: 'مشخصات کارت گرافیک نباید بیشتر از ۱۲۰ کاراکتر باشد.' };

  const ram_gb = intField(pick('ram_gb'), { min: 0, max: 512, fallback: 0 });
  if (ram_gb === null) return { error: 'حافظه رم باید عدد صحیح بین ۰ تا ۵۱۲ گیگابایت باشد.' };

  const storage_gb = intField(pick('storage_gb'), { min: 0, max: 16384, fallback: 0 });
  if (storage_gb === null) return { error: 'حافظه ذخیره‌سازی باید عدد صحیح بین ۰ تا ۱۶۳۸۴ گیگابایت باشد.' };

  const display = String(pick('display') ?? '').trim();
  if (display.length > 120) return { error: 'مشخصات نمایشگر نباید بیشتر از ۱۲۰ کاراکتر باشد.' };

  const weight_kg = floatField(pick('weight_kg'), { min: 0, max: 15, fallback: 0, decimals: 2 });
  if (weight_kg === null) return { error: 'وزن دستگاه باید عددی بین ۰ تا ۱۵ کیلوگرم باشد.' };

  const rawDedicated = b.dedicated_gpu;
  let dedicated_gpu;
  if (rawDedicated === true || rawDedicated === 1 || rawDedicated === '1' || rawDedicated === 'true') {
    dedicated_gpu = 1;
  } else if (rawDedicated === false || rawDedicated === 0 || rawDedicated === '0' || rawDedicated === 'false') {
    dedicated_gpu = 0;
  } else if (b.gpu !== undefined) {
    dedicated_gpu = DEDICATED_GPU_RE.test(gpu) ? 1 : 0;
  } else if (existing) {
    dedicated_gpu = Number(existing.dedicated_gpu) ? 1 : (DEDICATED_GPU_RE.test(gpu) ? 1 : 0);
  } else {
    dedicated_gpu = DEDICATED_GPU_RE.test(gpu) ? 1 : 0;
  }

  let specs = String(pick('specs') ?? '').trim();
  if (specs.length > 1000) return { error: 'مشخصات فنی نباید بیشتر از ۱۰۰۰ کاراکتر باشد.' };
  if (!specs) {
    specs = buildSpecsSummary({ cpu, gpu, ram_gb, storage_gb, display, weight_kg });
  }

  const description = String(pick('description') ?? '').trim();
  if (description.length > 3000) return { error: 'توضیحات نباید بیشتر از ۳۰۰۰ کاراکتر باشد.' };

  const review_summary = String(pick('review_summary') ?? '').trim();
  if (review_summary.length > 1500) return { error: 'متن بررسی کوتاه نباید بیشتر از ۱۵۰۰ کاراکتر باشد.' };

  const pros = String(pick('pros') ?? '').trim();
  if (pros.length > 1500) return { error: 'متن نقاط قوت نباید بیشتر از ۱۵۰۰ کاراکتر باشد.' };

  const cons = String(pick('cons') ?? '').trim();
  if (cons.length > 1500) return { error: 'متن نقاط ضعف نباید بیشتر از ۱۵۰۰ کاراکتر باشد.' };

  const video_url = String(pick('video_url') ?? '').trim();
  if (!isSafeVideoUrl(video_url)) return { error: 'لینک ویدیوی بررسی باید با http:// یا https:// شروع شود.' };

  const image = typeof pick('image') === 'string' ? pick('image').trim() : '';

  return {
    value: {
      sku, name, brand, category, status, price, old_price: oldPrice, stock, rate, emoji,
      specs, cpu, gpu, ram_gb, storage_gb, display, weight_kg, dedicated_gpu,
      description, review_summary, pros, cons, video_url, image
    }
  };
}

// GET /api/products  (عمومی — برای سایت اصلی)
// کوئری‌های اختیاری: category, brand, search, ramMin, storageMin, gpu=dedicated|integrated, maxWeight, maxPrice, inStock=1, sort=cheap|expensive|popular, onlyActive=1
router.get('/', (req, res) => {
  const { sort, onlyActive, inStock } = req.query;
  const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 40) : '';
  const brand = typeof req.query.brand === 'string' ? req.query.brand.trim().slice(0, 80) : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const gpu = typeof req.query.gpu === 'string' ? req.query.gpu.trim().slice(0, 20) : '';
  const ramMin = Number(req.query.ramMin);
  const storageMin = Number(req.query.storageMin);
  const maxWeight = Number(req.query.maxWeight);
  const maxPrice = Number(req.query.maxPrice);

  let sql = `SELECT ${PUBLIC_COLUMNS} FROM products WHERE 1=1`;
  const params = [];

  if (onlyActive === '1') {
    sql += ' AND status = ?';
    params.push('on');
  }
  if (inStock === '1') {
    sql += ' AND stock > 0';
  }
  if (category && category !== 'all') {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (brand && brand !== 'all') {
    sql += ' AND LOWER(brand) = LOWER(?)';
    params.push(brand);
  }
  if (Number.isFinite(ramMin) && ramMin > 0 && ramMin <= 512) {
    sql += ' AND ram_gb >= ?';
    params.push(Math.floor(ramMin));
  }
  if (Number.isFinite(storageMin) && storageMin > 0 && storageMin <= 16384) {
    sql += ' AND storage_gb >= ?';
    params.push(Math.floor(storageMin));
  }
  if (gpu === 'dedicated') {
    sql += ' AND dedicated_gpu = 1';
  } else if (gpu === 'integrated') {
    sql += ' AND dedicated_gpu = 0';
  }
  if (Number.isFinite(maxWeight) && maxWeight > 0 && maxWeight <= 15) {
    sql += ' AND weight_kg > 0 AND weight_kg <= ?';
    params.push(maxWeight);
  }
  if (Number.isFinite(maxPrice) && maxPrice > 0 && maxPrice <= MAX_PRICE) {
    sql += ' AND price <= ?';
    params.push(Math.floor(maxPrice));
  }
  if (search) {
    sql += ' AND (name LIKE ? OR brand LIKE ? OR sku LIKE ? OR specs LIKE ? OR cpu LIKE ? OR gpu LIKE ? OR display LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q, q, q, q, q);
  }

  if (sort === 'cheap') sql += ' ORDER BY price ASC';
  else if (sort === 'expensive') sql += ' ORDER BY price DESC';
  else if (sort === 'popular') sql += ' ORDER BY rate DESC';
  else sql += ' ORDER BY created_at DESC';

  const rows = db.prepare(sql).all(...params);
  const ids = rows.map((r) => r.id);
  const vMap = getVariantsMap(ids);
  const gMap = getGalleryMap(ids);
  res.json(rows.map((r) => rowToProduct(r, vMap.get(r.id) || [], gMap.get(r.id) || [])));
});

// GET /api/products/:id
router.get('/:id', (req, res) => {
  const row = db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM products WHERE id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'محصول پیدا نشد.' });
  const vMap = getVariantsMap([row.id]);
  const gMap = getGalleryMap([row.id]);
  res.json(rowToProduct(row, vMap.get(row.id) || [], gMap.get(row.id) || []));
});

// POST /api/products  (نیاز به ورود ادمین)
router.post('/', requireAuth, (req, res) => {
  const parsed = parseProductInput(req.body, null);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const vParsed = parseVariantsInput(req.body?.variants);
  if (vParsed.error) return res.status(400).json({ error: vParsed.error });
  const gParsed = parseGalleryInput(req.body?.gallery);
  if (gParsed.error) return res.status(400).json({ error: gParsed.error });
  const v = parsed.value;

  const newId = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO products (sku, name, brand, category, price, old_price, stock, status, emoji, specs, cpu, gpu, ram_gb, storage_gb, display, weight_kg, dedicated_gpu, description, review_summary, pros, cons, video_url, rate, image)
      VALUES (@sku, @name, @brand, @category, @price, @old_price, @stock, @status, @emoji, @specs, @cpu, @gpu, @ram_gb, @storage_gb, @display, @weight_kg, @dedicated_gpu, @description, @review_summary, @pros, @cons, @video_url, @rate, @image)
    `).run(v);
    if (!vParsed.omitted) replaceProductVariants(info.lastInsertRowid, vParsed.value);
    if (!gParsed.omitted) replaceProductGallery(info.lastInsertRowid, gParsed.value);
    return info.lastInsertRowid;
  })();
  const row = db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM products WHERE id = ?`).get(newId);
  const vMap = getVariantsMap([row.id]);
  const gMap = getGalleryMap([row.id]);
  res.status(201).json(rowToProduct(row, vMap.get(row.id) || [], gMap.get(row.id) || []));
});

// PUT /api/products/:id  (نیاز به ورود ادمین)
router.put('/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'محصول پیدا نشد.' });

  const parsed = parseProductInput(req.body, existing);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const vParsed = parseVariantsInput(req.body?.variants);
  if (vParsed.error) return res.status(400).json({ error: vParsed.error });
  const gParsed = parseGalleryInput(req.body?.gallery);
  if (gParsed.error) return res.status(400).json({ error: gParsed.error });
  const v = parsed.value;

  db.transaction(() => {
    db.prepare(`
      UPDATE products SET
        sku = @sku, name = @name, brand = @brand, category = @category, price = @price,
        old_price = @old_price, stock = @stock, status = @status, emoji = @emoji,
        specs = @specs, cpu = @cpu, gpu = @gpu, ram_gb = @ram_gb, storage_gb = @storage_gb,
        display = @display, weight_kg = @weight_kg, dedicated_gpu = @dedicated_gpu,
        description = @description, review_summary = @review_summary, pros = @pros,
        cons = @cons, video_url = @video_url, rate = @rate, image = @image,
        updated_at = datetime('now')
      WHERE id = @id
    `).run({ ...v, id: existing.id });
    if (!vParsed.omitted) replaceProductVariants(existing.id, vParsed.value);
    if (!gParsed.omitted) replaceProductGallery(existing.id, gParsed.value);
  })();

  const row = db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM products WHERE id = ?`).get(existing.id);
  const vMap = getVariantsMap([row.id]);
  const gMap = getGalleryMap([row.id]);
  res.json(rowToProduct(row, vMap.get(row.id) || [], gMap.get(row.id) || []));
});

// DELETE /api/products/:id  (نیاز به ورود ادمین)
// محصولی که در سفارش‌های قبلی استفاده شده را حذف نمی‌کنیم (برای حفظ تاریخچه‌ی
// سفارش‌ها)، بلکه آن را غیرفعال می‌کنیم تا دیگر در سایت نمایش داده نشود.
router.delete('/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'محصول پیدا نشد.' });

  const usedInOrders = db.prepare('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1').get(req.params.id);
  if (usedInOrders) {
    db.prepare(`UPDATE products SET status = 'off', updated_at = datetime('now') WHERE id = ?`).run(req.params.id);
    return res.json({ ok: true, deactivatedInstead: true });
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
