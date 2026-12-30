// server/routes/products.js
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// ستون‌های قابل نمایش در مسیرهای عمومی (بدون افشای ستون‌های داخلی احتمالی آینده)
const PUBLIC_COLUMNS = 'id, name, brand, category, price, old_price, stock, status, emoji, specs, description, rate, image, created_at, updated_at';

const CATEGORIES = ['gaming', 'work', 'ultrabook', 'student', 'engineering'];
const STATUSES = ['on', 'off'];
const MAX_PRICE = 1e12;

function rowToProduct(row) {
  return { ...row, status: row.status, inStock: row.stock > 0 };
}

// عکس فقط به‌صورت data URL از نوع JPEG/PNG/WebP پذیرفته می‌شود
const validImage = (v) => v === '' || (typeof v === 'string' && v.length < 900000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v));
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

// ورودی محصول را اعتبارسنجی و پاک‌سازی می‌کند؛ خروجی یا { value } است یا { error }
function parseProductInput(input, existing) {
  const b = input && typeof input === 'object' ? input : {};
  const pick = (key) => (b[key] !== undefined ? b[key] : existing ? existing[key] : undefined);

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

  const specs = String(pick('specs') ?? '').trim();
  if (specs.length > 1000) return { error: 'مشخصات فنی نباید بیشتر از ۱۰۰۰ کاراکتر باشد.' };

  const description = String(pick('description') ?? '').trim();
  if (description.length > 3000) return { error: 'توضیحات نباید بیشتر از ۳۰۰۰ کاراکتر باشد.' };

  const image = pick('image') || '';

  return { value: { name, brand, category, status, price, old_price: oldPrice, stock, rate, emoji, specs, description, image } };
}

// GET /api/products  (عمومی — برای سایت اصلی)
// کوئری‌های اختیاری: category, search, sort=cheap|expensive|popular, onlyActive=1
router.get('/', (req, res) => {
  const { sort, onlyActive } = req.query;
  const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 40) : '';
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : '';

  let sql = `SELECT ${PUBLIC_COLUMNS} FROM products WHERE 1=1`;
  const params = [];

  if (onlyActive === '1') {
    sql += ' AND status = ?';
    params.push('on');
  }
  if (category && category !== 'all') {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (search) {
    sql += ' AND (name LIKE ? OR brand LIKE ? OR specs LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q);
  }

  if (sort === 'cheap') sql += ' ORDER BY price ASC';
  else if (sort === 'expensive') sql += ' ORDER BY price DESC';
  else if (sort === 'popular') sql += ' ORDER BY rate DESC';
  else sql += ' ORDER BY created_at DESC';

  const rows = db.prepare(sql).all(...params);
  res.json(rows.map(rowToProduct));
});

// GET /api/products/:id
router.get('/:id', (req, res) => {
  const row = db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM products WHERE id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'محصول پیدا نشد.' });
  res.json(rowToProduct(row));
});

// POST /api/products  (نیاز به ورود ادمین)
router.post('/', requireAuth, (req, res) => {
  const parsed = parseProductInput(req.body, null);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const v = parsed.value;

  const info = db.prepare(`
    INSERT INTO products (name, brand, category, price, old_price, stock, status, emoji, specs, description, rate, image)
    VALUES (@name, @brand, @category, @price, @old_price, @stock, @status, @emoji, @specs, @description, @rate, @image)
  `).run(v);
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(rowToProduct(row));
});

// PUT /api/products/:id  (نیاز به ورود ادمین)
router.put('/:id', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'محصول پیدا نشد.' });

  const parsed = parseProductInput(req.body, existing);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const v = parsed.value;

  db.prepare(`
    UPDATE products SET
      name = @name, brand = @brand, category = @category, price = @price,
      old_price = @old_price, stock = @stock, status = @status, emoji = @emoji,
      specs = @specs, description = @description, rate = @rate, image = @image,
      updated_at = datetime('now')
    WHERE id = @id
  `).run({ ...v, id: existing.id });

  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id);
  res.json(rowToProduct(row));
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
