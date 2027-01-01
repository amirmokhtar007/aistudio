// server/routes/customerAuth.js
// ثبت‌نام و ورود کاربران عادی فروشگاه با تفکیک کامل نقش (role: 'customer') از مدیر و همکار
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();
const ALGORITHM = 'HS256';

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'تعداد درخواست‌های ثبت‌نام زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'تلاش ناموفق زیاد بود؛ ۱۵ دقیقه دیگر دوباره امتحان کنید.'
});

function normalizeDigits(v) {
  return String(v || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function normalizePhone(v) {
  return normalizeDigits(v)
    .replace(/\D/g, '')
    .replace(/^(0098|98)(?=9\d{9}$)/, '0')
    .replace(/^(?=9\d{9}$)/, '0');
}

const validEmail = (v) =>
  v === '' || (typeof v === 'string' && v.length <= 120 && /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v));

function requireCustomerAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return res.status(401).json({ error: 'ورود به حساب کاربری الزامی است.' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITHM] });
    if (!payload || typeof payload !== 'object' || payload.role !== 'customer' || !payload.id) {
      return res.status(401).json({ error: 'نشست شما معتبر نیست؛ دوباره وارد شوید.' });
    }
    const customer = db.prepare('SELECT id, name, phone, email, created_at FROM customers WHERE id = ? AND password_hash IS NOT NULL').get(payload.id);
    if (!customer) return res.status(401).json({ error: 'حساب کاربری پیدا نشد.' });
    req.customer = customer;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'نشست شما منقضی شده؛ دوباره وارد شوید.' });
  }
}

function signCustomerToken(id) {
  return jwt.sign({ id, role: 'customer' }, process.env.JWT_SECRET, { algorithm: ALGORITHM, expiresIn: '12h' });
}

// POST /api/customer-auth/register
router.post('/register', registerLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const name = String(b.name ?? '').trim();
  const phone = normalizePhone(b.phone);
  const email = String(b.email ?? '').trim();
  const password = typeof b.password === 'string' ? b.password : '';

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: 'نام و نام خانوادگی باید بین ۲ تا ۸۰ کاراکتر باشد.' });
  }
  if (phone.length < 10 || phone.length > 15) {
    return res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید.' });
  }
  if (!validEmail(email)) {
    return res.status(400).json({ error: 'ایمیل واردشده معتبر نیست.' });
  }
  if (password.length < 8 || password.length > 200) {
    return res.status(400).json({ error: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' });
  }

  const existing = db.prepare('SELECT id, password_hash FROM customers WHERE phone = ?').get(phone);
  if (existing && existing.password_hash) {
    return res.status(409).json({ error: 'حسابی با این شماره موبایل قبلاً ثبت شده است. لطفاً وارد شوید.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  let customerId;
  if (existing) {
    // ارتقای رکورد خرید مهمان قبلی به حساب کاربری تا سابقه سفارش‌ها حفظ شود
    db.prepare('UPDATE customers SET name = ?, email = ?, password_hash = ? WHERE id = ?')
      .run(name, email || null, hash, existing.id);
    customerId = existing.id;
  } else {
    const info = db.prepare('INSERT INTO customers (name, phone, email, password_hash) VALUES (?, ?, ?, ?)')
      .run(name, phone, email || null, hash);
    customerId = Number(info.lastInsertRowid);
  }

  const customer = db.prepare('SELECT id, name, phone, email FROM customers WHERE id = ?').get(customerId);
  res.status(201).json({ token: signCustomerToken(customer.id), customer });
});

// POST /api/customer-auth/login
router.post('/login', loginLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = normalizePhone(b.phone);
  const password = typeof b.password === 'string' ? b.password : '';
  if (phone.length < 8 || !password || password.length > 200) {
    return res.status(400).json({ error: 'شماره موبایل و رمز عبور را وارد کنید.' });
  }

  const row = db.prepare('SELECT id, name, phone, email, password_hash FROM customers WHERE phone = ? AND password_hash IS NOT NULL').get(phone);
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'شماره موبایل یا رمز عبور اشتباه است.' });
  }

  loginLimiter.reset(req);
  res.json({
    token: signCustomerToken(row.id),
    customer: { id: row.id, name: row.name, phone: row.phone, email: row.email }
  });
});

// GET /api/customer-auth/me
router.get('/me', requireCustomerAuth, (req, res) => {
  res.json({ customer: req.customer });
});

// GET /api/customer-auth/orders
router.get('/orders', requireCustomerAuth, (req, res) => {
  const orders = db.prepare(`
    SELECT id, order_number, total_amount, status, created_at
    FROM orders
    WHERE customer_id = ? AND order_type = 'retail'
    ORDER BY id DESC
  `).all(req.customer.id);
  const itemStmt = db.prepare(`
    SELECT oi.quantity, oi.unit_price, oi.variant_label, p.name AS product_name
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ?
  `);
  res.json(orders.map((o) => ({ ...o, items: itemStmt.all(o.id) })));
});

module.exports = router;
