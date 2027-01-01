// server/routes/orders.js
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

function nextOrderNumber() {
  const last = db.prepare('SELECT id FROM orders ORDER BY id DESC LIMIT 1').get();
  const n = (last ? last.id : 0) + 1001;
  return `LK-${n}`;
}

const STATUSES = ['در حال بررسی', 'پرداخت شده', 'در حال ارسال', 'تحویل شده', 'لغو شده'];
const CANCELLED = 'لغو شده';
// جستجو با شماره تلفن (ارقام فارسی/عربی یا لاتین) تا وقتی ورودی شبیه شماره باشد
const PHONE_LIKE = /^[\d\u06F0-\u06F9\u0660-\u0669+\-\s()]+$/;

// سقف طول ورودی‌های مشتری و سقف تعداد هر قلم کالا
const MAX_NAME = 80;
const MAX_EMAIL = 120;
const MAX_ADDRESS = 400;
const MAX_NOTE = 300;
const MAX_QTY_PER_ITEM = 20;

// محدودیت نرخ ثبت سفارش: ۱۰ سفارش در ۱۰ دقیقه برای هر IP.
// بدون این محدودیت می‌شد با سفارش‌های جعلی انبار را تخلیه یا دیتابیس را پر کرد.
const orderLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: 'تعداد ثبت سفارش زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

const trackLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  message: 'تعداد تلاش‌های پیگیری زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

function normalizeDigits(v) {
  return String(v || '')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}

// فقط ایمیل خالی یا با قالب ساده‌ی معتبر پذیرفته می‌شود
const validEmail = (v) =>
  v === '' || (typeof v === 'string' && v.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v));

// ارقام فارسی/عربی، فاصله و پیش‌شماره‌ی ۹۸ یکسان‌سازی می‌شوند
function normalizePhone(v) {
  return String(v || '')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/\D/g, '')
    .replace(/^(0098|98)(?=9\d{9}$)/, '0')
    .replace(/^(?=9\d{9}$)/, '0');
}

function formatVariantLabel(v) {
  if (v && v.label && String(v.label).trim()) return String(v.label).trim();
  const parts = [];
  if (Number(v?.ram_gb) > 0) parts.push(`${Number(v.ram_gb)}GB RAM`);
  if (Number(v?.storage_gb) > 0) {
    const s = Number(v.storage_gb);
    parts.push(s >= 1024 && s % 1024 === 0 ? `${s / 1024}TB SSD` : `${s}GB SSD`);
  }
  return parts.join(' / ') || 'کانفیگ پایه';
}

function takeStock(productId, quantity, variantId = null) {
  if (variantId) {
    const rv = db.prepare('UPDATE product_variants SET stock = stock - ? WHERE id = ? AND product_id = ? AND stock >= ?').run(quantity, variantId, productId, quantity);
    if (!rv.changes) {
      const p = db.prepare('SELECT name FROM products WHERE id = ?').get(productId);
      throw new Error(`موجودی «${p ? p.name : 'محصول'}» برای کانفیگ انتخاب‌شده کافی نیست.`);
    }
    return;
  }
  const r = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?').run(quantity, productId, quantity);
  if (!r.changes) {
    const p = db.prepare('SELECT name FROM products WHERE id = ?').get(productId);
    throw new Error(`موجودی «${p ? p.name : 'محصول'}» کافی نیست.`);
  }
}

// POST /api/orders  (عمومی — ثبت سفارش از سبد خرید سایت)
// بدنه: { customer: { name, phone, email?, address, postalCode, note? }, items: [{ productId, quantity }] }
router.post('/', orderLimiter, (req, res) => {
  const { customer, items } = req.body || {};
  const name = String(customer?.name ?? '').trim();
  const email = String(customer?.email ?? '').trim();
  const phone = normalizePhone(customer?.phone);
  const address = String(customer?.address ?? '').trim();
  const postalCode = normalizeDigits(customer?.postalCode).replace(/\D/g, '');
  const note = String(customer?.note ?? '').trim();
  if (!name || name.length > MAX_NAME || phone.length < 8 || phone.length > 15) {
    return res.status(400).json({ error: 'نام و شماره تماس معتبر الزامی است.' });
  }
  if (!validEmail(email)) {
    return res.status(400).json({ error: 'ایمیل وارد شده معتبر نیست.' });
  }
  if (address.length < 8 || address.length > MAX_ADDRESS) {
    return res.status(400).json({ error: 'آدرس کامل (حداقل ۸ کاراکتر) را وارد کنید.' });
  }
  if (!/^\d{10}$/.test(postalCode)) {
    return res.status(400).json({ error: 'کد پستی باید دقیقاً ۱۰ رقم باشد.' });
  }
  if (note.length > MAX_NOTE) {
    return res.status(400).json({ error: 'یادداشت سفارش نباید بیشتر از ۳۰۰ کاراکتر باشد.' });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ error: 'سبد خرید خالی یا نامعتبر است.' });
  }
  const wanted = new Map();
  for (const item of items) {
    const id = Number(item?.productId);
    const variantId = item?.variantId ? Number(item.variantId) : null;
    const quantity = Number(item?.quantity);
    if (
      !Number.isInteger(id) || id < 1 ||
      (variantId !== null && (!Number.isInteger(variantId) || variantId < 1)) ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_ITEM
    ) {
      return res.status(400).json({ error: 'تعداد یا محصول نامعتبر است.' });
    }
    const key = `${id}:${variantId || 0}`;
    const prev = wanted.get(key) || { id, variantId, quantity: 0 };
    prev.quantity += quantity;
    if (prev.quantity > MAX_QTY_PER_ITEM) {
      return res.status(400).json({ error: 'تعداد یا محصول نامعتبر است.' });
    }
    wanted.set(key, prev);
  }

  const createOrder = db.transaction(() => {
    const known = db.prepare('SELECT id, phone FROM customers ORDER BY id').all()
      .find((c) => normalizePhone(c.phone) === phone);
    const customerId = known ? known.id : db.prepare(
      'INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)'
    ).run(name, phone, email || null).lastInsertRowid;

    let total = 0;
    const resolved = [];
    for (const { id, variantId, quantity } of wanted.values()) {
      const product = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'on'").get(id);
      if (!product) throw new Error('یکی از محصولات سبد دیگر در دسترس نیست.');
      let unitPrice = Number(product.price || 0);
      let variantLabel = '';
      let usedVariantId = null;
      if (variantId) {
        const variant = db.prepare('SELECT * FROM product_variants WHERE id = ? AND product_id = ?').get(variantId, id);
        if (!variant) throw new Error('کانفیگ انتخاب‌شده برای یکی از محصولات معتبر نیست.');
        unitPrice = Math.max(0, Number(product.price || 0) + Number(variant.price_delta || 0));
        variantLabel = formatVariantLabel(variant);
        usedVariantId = variant.id;
      }
      takeStock(id, quantity, usedVariantId);
      total += unitPrice * quantity;
      resolved.push({ id, variantId: usedVariantId, variantLabel, quantity, price: unitPrice });
    }

    const orderId = db.prepare(
      'INSERT INTO orders (order_number, customer_id, customer_name, total_amount, status, stock_deducted, address, postal_code, note) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)'
    ).run(nextOrderNumber(), customerId, name, total, STATUSES[0], address, postalCode, note).lastInsertRowid;

    const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, variant_id, variant_label, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?)');
    for (const it of resolved) insertItem.run(orderId, it.id, it.variantId, it.variantLabel, it.quantity, it.price);
    return orderId;
  });

  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(createOrder());
    res.status(201).json(order);
  } catch (err) {
    // فقط پیام‌های کنترل‌شده‌ی خودمان به کاربر برمی‌گردد؛ خطای داخلی دیتابیس لو نمی‌رود
    const msg = String(err && err.message);
    const known = msg.startsWith('موجودی «') || msg === 'یکی از محصولات سبد دیگر در دسترس نیست.' || msg.includes('کانفیگ انتخاب‌شده');
    if (!known) console.error('خطای ثبت سفارش:', err && (err.stack || msg));
    res.status(400).json({ error: known ? msg : 'ثبت سفارش ناموفق بود.' });
  }
});

// POST /api/orders/track  (عمومی — نیازمند تطابق کد رهگیری و شماره تماس ثبت‌شده)
router.post('/track', trackLimiter, (req, res) => {
  const orderNumber = normalizeDigits(req.body?.orderNumber).trim().toUpperCase();
  const phone = normalizePhone(req.body?.phone);
  if (!orderNumber || !/^LK-\d{3,10}$/.test(orderNumber) || phone.length < 8) {
    return res.status(400).json({ error: 'کد رهگیری (مثلاً LK-1001) و شماره تماس ثبت‌شده را صحیح وارد کنید.' });
  }

  const order = db.prepare(`
    SELECT o.id, o.order_number, o.total_amount, o.status, o.address, o.postal_code, o.note, o.created_at,
           COALESCE(o.customer_name, c.name) AS customer_name, c.phone AS customer_phone
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    WHERE UPPER(o.order_number) = ?
  `).get(orderNumber);

  if (!order || normalizePhone(order.customer_phone) !== phone) {
    return res.status(404).json({ error: 'سفارشی با این کد رهگیری و شماره تماس پیدا نشد.' });
  }

  const items = db.prepare(`
    SELECT oi.quantity, oi.unit_price, oi.variant_id, oi.variant_label, p.name AS product_name, p.id AS product_id
    FROM order_items oi JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ?
  `).all(order.id);

  res.json({
    order_number: order.order_number,
    customer_name: order.customer_name,
    status: order.status,
    total_amount: order.total_amount,
    address: order.address || '',
    postal_code: order.postal_code || '',
    note: order.note || '',
    created_at: order.created_at,
    items
  });
});

// GET /api/orders  (نیاز به ورود ادمین)
router.get('/', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : '';
  const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
  let sql = `
    SELECT o.id, o.order_number, o.total_amount, o.status, o.address, o.postal_code, o.note,
           o.order_type, o.partner_tier_name, o.created_at,
           COALESCE(o.customer_name, c.name) AS customer_name, c.phone AS customer_phone
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
  `;
  const where = [];
  const params = [];
  if (type === 'partner' || type === 'retail') {
    where.push('o.order_type = ?');
    params.push(type);
  }
  if (search) {
    const parts = ['o.order_number LIKE ?', 'COALESCE(o.customer_name, c.name) LIKE ?', 'c.phone LIKE ?'];
    const q = `%${search}%`;
    params.push(q, q, q);
    // اگر ادمین شماره را با ارقام فارسی/عربی یا با فاصله و خط تیره وارد کند
    const normalized = normalizePhone(search);
    if (PHONE_LIKE.test(search) && normalized && normalized !== search && normalized.length >= 4) {
      parts.push('c.phone LIKE ?');
      params.push(`%${normalized}%`);
    }
    where.push('(' + parts.join(' OR ') + ')');
  }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY o.id DESC';

  const orders = db.prepare(sql).all(...params);
  const itemsStmt = db.prepare(`
    SELECT oi.quantity, oi.unit_price, oi.variant_id, oi.variant_label, p.name AS product_name
    FROM order_items oi JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ?
  `);
  const withItems = orders.map((o) => ({ ...o, items: itemsStmt.all(o.id) }));
  res.json(withItems);
});

// PATCH /api/orders/:id/status  (نیاز به ورود ادمین)
router.patch('/:id/status', requireAuth, (req, res) => {
  const { status } = req.body || {};
  if (!status) return res.status(400).json({ error: 'وضعیت جدید را ارسال کنید.' });

  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'وضعیت نامعتبر است.' });

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'سفارش پیدا نشد.' });

  // لغو سفارش کالا را به انبار برمی‌گرداند و خارج کردن از لغو دوباره کم می‌کند
  const update = db.transaction(() => {
    let deducted = order.stock_deducted;
    const items = db.prepare('SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ?').all(order.id);
    if (status === CANCELLED && deducted) {
      const backProd = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
      const backVar = db.prepare('UPDATE product_variants SET stock = stock + ? WHERE id = ? AND product_id = ?');
      items.forEach((it) => {
        if (it.variant_id) backVar.run(it.quantity, it.variant_id, it.product_id);
        else backProd.run(it.quantity, it.product_id);
      });
      deducted = 0;
    } else if (status !== CANCELLED && order.status === CANCELLED) {
      items.forEach((it) => takeStock(it.product_id, it.quantity, it.variant_id || null));
      deducted = 1;
    }
    db.prepare('UPDATE orders SET status = ?, stock_deducted = ? WHERE id = ?').run(status, deducted, order.id);
  });

  try {
    update();
    res.json({ ok: true });
  } catch (err) {
    // فقط پیام‌های کنترل‌شده‌ی خودمان (مثلاً کمبود موجودی) به ادمین برمی‌گردد
    const msg = String(err && err.message);
    const known = msg.startsWith('موجودی «');
    if (!known) console.error('خطای تغییر وضعیت سفارش:', err && (err.stack || msg));
    res.status(400).json({ error: known ? msg : 'تغییر وضعیت سفارش ناموفق بود.' });
  }
});

module.exports = router;
