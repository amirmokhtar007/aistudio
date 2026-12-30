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
const MAX_QTY_PER_ITEM = 20;

// محدودیت نرخ ثبت سفارش: ۱۰ سفارش در ۱۰ دقیقه برای هر IP.
// بدون این محدودیت می‌شد با سفارش‌های جعلی انبار را تخلیه یا دیتابیس را پر کرد.
const orderLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: 'تعداد ثبت سفارش زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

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

function takeStock(productId, quantity) {
  const r = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?').run(quantity, productId, quantity);
  if (!r.changes) {
    const p = db.prepare('SELECT name FROM products WHERE id = ?').get(productId);
    throw new Error(`موجودی «${p ? p.name : 'محصول'}» کافی نیست.`);
  }
}

// POST /api/orders  (عمومی — ثبت سفارش از سبد خرید سایت)
// بدنه: { customer: { name, phone, email? }, items: [{ productId, quantity }] }
router.post('/', orderLimiter, (req, res) => {
  const { customer, items } = req.body || {};
  const name = String(customer?.name ?? '').trim();
  const email = String(customer?.email ?? '').trim();
  const phone = normalizePhone(customer?.phone);
  if (!name || name.length > MAX_NAME || phone.length < 8 || phone.length > 15) {
    return res.status(400).json({ error: 'نام و شماره تماس معتبر الزامی است.' });
  }
  if (!validEmail(email)) {
    return res.status(400).json({ error: 'ایمیل وارد شده معتبر نیست.' });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ error: 'سبد خرید خالی یا نامعتبر است.' });
  }
  const wanted = new Map();
  for (const item of items) {
    const id = Number(item?.productId);
    const quantity = Number(item?.quantity);
    if (!Number.isInteger(id) || id < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_ITEM) {
      return res.status(400).json({ error: 'تعداد یا محصول نامعتبر است.' });
    }
    wanted.set(id, (wanted.get(id) || 0) + quantity);
  }
  for (const quantity of wanted.values()) {
    if (quantity > MAX_QTY_PER_ITEM) return res.status(400).json({ error: 'تعداد یا محصول نامعتبر است.' });
  }

  const createOrder = db.transaction(() => {
    const known = db.prepare('SELECT id, phone FROM customers ORDER BY id').all()
      .find((c) => normalizePhone(c.phone) === phone);
    const customerId = known ? known.id : db.prepare(
      'INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)'
    ).run(name, phone, email || null).lastInsertRowid;

    let total = 0;
    const resolved = [];
    for (const [id, quantity] of wanted) {
      const product = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'on'").get(id);
      if (!product) throw new Error('یکی از محصولات سبد دیگر در دسترس نیست.');
      takeStock(id, quantity);
      total += product.price * quantity;
      resolved.push({ id, quantity, price: product.price });
    }

    const orderId = db.prepare(
      'INSERT INTO orders (order_number, customer_id, customer_name, total_amount, status, stock_deducted) VALUES (?, ?, ?, ?, ?, 1)'
    ).run(nextOrderNumber(), customerId, name, total, STATUSES[0]).lastInsertRowid;

    const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)');
    for (const it of resolved) insertItem.run(orderId, it.id, it.quantity, it.price);
    return orderId;
  });

  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(createOrder());
    res.status(201).json(order);
  } catch (err) {
    // فقط پیام‌های کنترل‌شده‌ی خودمان به کاربر برمی‌گردد؛ خطای داخلی دیتابیس لو نمی‌رود
    const msg = String(err && err.message);
    const known = msg.startsWith('موجودی «') || msg === 'یکی از محصولات سبد دیگر در دسترس نیست.';
    if (!known) console.error('خطای ثبت سفارش:', err && (err.stack || msg));
    res.status(400).json({ error: known ? msg : 'ثبت سفارش ناموفق بود.' });
  }
});

// GET /api/orders  (نیاز به ورود ادمین)
router.get('/', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : '';
  let sql = `
    SELECT o.id, o.order_number, o.total_amount, o.status, o.created_at,
           COALESCE(o.customer_name, c.name) AS customer_name, c.phone AS customer_phone
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
  `;
  const params = [];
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
    sql += ' WHERE (' + parts.join(' OR ') + ')';
  }
  sql += ' ORDER BY o.id DESC';

  const orders = db.prepare(sql).all(...params);
  const itemsStmt = db.prepare(`
    SELECT oi.quantity, oi.unit_price, p.name AS product_name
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
    const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(order.id);
    if (status === CANCELLED && deducted) {
      const back = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
      items.forEach((it) => back.run(it.quantity, it.product_id));
      deducted = 0;
    } else if (status !== CANCELLED && order.status === CANCELLED) {
      items.forEach((it) => takeStock(it.product_id, it.quantity));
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
