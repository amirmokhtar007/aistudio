// server/routes/partners.js
// مدیریت بخش همکاری (فروش همکار) با ثبت درخواست، تایید ادمین، سطوح چندگانه و قیمت‌گذاری اختصاصی هر محصول
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const requireAuth = require('../middleware/auth');
const requirePartnerAuth = require('../middleware/partnerAuth');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

const PARTNER_STATUSES = ['pending', 'approved', 'rejected', 'suspended'];
const MAX_QTY_PER_ITEM = 50;
const MAX_PRICE = 1e12;

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'تعداد درخواست‌های ثبت‌نام زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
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

function nextOrderNumber() {
  const last = db.prepare('SELECT id FROM orders ORDER BY id DESC LIMIT 1').get();
  const n = (last ? last.id : 0) + 1001;
  return `LK-${n}`;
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

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function buildPartnerCatalog(tierId, query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const category = typeof query.category === 'string' ? query.category.trim().slice(0, 40) : '';
  const brand = typeof query.brand === 'string' ? query.brand.trim().slice(0, 80) : '';
  const inStock = query.inStock === '1';

  let sql = `
    SELECT p.id, p.sku, p.name, p.brand, p.category, p.price AS retail_price,
           p.stock, p.specs, p.cpu, p.gpu, p.ram_gb, p.storage_gb, p.display, p.weight_kg, p.image,
           pp.price AS explicit_partner_price
    FROM products p
    LEFT JOIN product_partner_prices pp
      ON pp.product_id = p.id AND pp.tier_id = ?
    WHERE p.status = 'on'
  `;
  const params = [tierId];
  if (inStock) sql += ' AND p.stock > 0';
  if (category && category !== 'all') {
    sql += ' AND p.category = ?';
    params.push(category);
  }
  if (brand && brand !== 'all') {
    sql += ' AND LOWER(p.brand) = LOWER(?)';
    params.push(brand);
  }
  if (search) {
    sql += ' AND (p.name LIKE ? OR p.brand LIKE ? OR p.sku LIKE ? OR p.specs LIKE ? OR p.cpu LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q, q, q);
  }
  sql += ' ORDER BY (pp.price IS NOT NULL) DESC, p.brand ASC, p.name ASC';

  const rows = db.prepare(sql).all(...params);
  const ids = rows.map((r) => r.id);
  const vMap = new Map();
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    const vRows = db.prepare(`
      SELECT id, product_id, ram_gb, storage_gb, label, price_delta, stock, is_default
      FROM product_variants
      WHERE product_id IN (${ph})
      ORDER BY is_default DESC, sort_order ASC, id ASC
    `).all(...ids);
    for (const v of vRows) {
      if (!vMap.has(v.product_id)) vMap.set(v.product_id, []);
      vMap.get(v.product_id).push({
        id: v.id,
        label: formatVariantLabel(v),
        price_delta: Number(v.price_delta || 0),
        stock: Number(v.stock || 0),
        is_default: Number(v.is_default) ? 1 : 0
      });
    }
  }

  return rows.map((r) => {
    const hasExplicit = r.explicit_partner_price !== null && r.explicit_partner_price !== undefined;
    const partnerPrice = hasExplicit ? Number(r.explicit_partner_price) : Number(r.retail_price);
    const retailPrice = Number(r.retail_price);
    return {
      id: r.id,
      sku: r.sku || '',
      name: r.name,
      brand: r.brand,
      category: r.category,
      retail_price: retailPrice,
      partner_price: partnerPrice,
      has_partner_price: hasExplicit,
      savings: Math.max(0, retailPrice - partnerPrice),
      stock: Number(r.stock || 0),
      specs: r.specs || '',
      cpu: r.cpu || '',
      gpu: r.gpu || '',
      ram_gb: Number(r.ram_gb || 0),
      storage_gb: Number(r.storage_gb || 0),
      display: r.display || '',
      weight_kg: Number(r.weight_kg || 0),
      image: r.image || '',
      variants: vMap.get(r.id) || []
    };
  });
}

// =====================================================================
// مسیرهای عمومی ثبت درخواست همکاری و ورود همکاران
// =====================================================================

// POST /api/partners/register
router.post('/register', registerLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const storeName = String(b.store_name ?? '').trim();
  const contactName = String(b.contact_name ?? '').trim();
  const phone = normalizePhone(b.phone);
  const city = String(b.city ?? '').trim();
  const address = String(b.address ?? '').trim();
  const note = String(b.note ?? '').trim();
  const password = typeof b.password === 'string' ? b.password : '';

  if (storeName.length < 2 || storeName.length > 100) {
    return res.status(400).json({ error: 'نام فروشگاه یا مجموعه باید بین ۲ تا ۱۰۰ کاراکتر باشد.' });
  }
  if (contactName.length < 2 || contactName.length > 80) {
    return res.status(400).json({ error: 'نام رابط باید بین ۲ تا ۸۰ کاراکتر باشد.' });
  }
  if (phone.length < 10 || phone.length > 15) {
    return res.status(400).json({ error: 'شماره تماس معتبر وارد کنید.' });
  }
  if (city.length < 2 || city.length > 60) {
    return res.status(400).json({ error: 'نام شهر را وارد کنید.' });
  }
  if (address.length > 300 || note.length > 600) {
    return res.status(400).json({ error: 'طول آدرس یا توضیحات بیش از حد مجاز است.' });
  }
  if (password.length < 8 || password.length > 200) {
    return res.status(400).json({ error: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' });
  }

  const existing = db.prepare('SELECT id, status FROM partners WHERE phone = ?').get(phone);
  if (existing) {
    return res.status(409).json({
      error: existing.status === 'pending'
        ? 'درخواستی با این شماره تماس قبلاً ثبت شده و در انتظار تایید مدیر است.'
        : 'حسابی با این شماره تماس قبلاً ثبت شده است. لطفاً وارد شوید.'
    });
  }

  const defaultTier = db.prepare('SELECT id FROM partner_tiers ORDER BY sort_order ASC, id ASC LIMIT 1').get();
  const hash = bcrypt.hashSync(password, 10);

  db.prepare(`
    INSERT INTO partners (store_name, contact_name, phone, city, address, note, password_hash, tier_id, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
  `).run(storeName, contactName, phone, city, address, note, hash, defaultTier ? defaultTier.id : null);

  res.status(201).json({
    ok: true,
    message: 'درخواست همکاری شما با موفقیت ثبت شد. پس از بررسی و تایید مدیر می‌توانید با همین شماره تماس و رمز عبور وارد شوید.'
  });
});

// POST /api/partners/login
router.post('/login', loginLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = normalizePhone(b.phone);
  const password = typeof b.password === 'string' ? b.password : '';
  if (phone.length < 8 || !password || password.length > 200) {
    return res.status(400).json({ error: 'شماره تماس و رمز عبور را وارد کنید.' });
  }

  const partner = db.prepare(`
    SELECT p.id, p.store_name, p.contact_name, p.phone, p.city, p.address, p.password_hash, p.tier_id, p.status,
           COALESCE(t.name, '') AS tier_name
    FROM partners p
    LEFT JOIN partner_tiers t ON t.id = p.tier_id
    WHERE p.phone = ?
  `).get(phone);

  if (!partner || !bcrypt.compareSync(password, partner.password_hash)) {
    return res.status(401).json({ error: 'شماره تماس یا رمز عبور اشتباه است.' });
  }
  if (partner.status === 'pending') {
    return res.status(403).json({ error: 'درخواست همکاری شما هنوز در انتظار تایید مدیر است.' });
  }
  if (partner.status === 'rejected') {
    return res.status(403).json({ error: 'درخواست همکاری شما تایید نشده است. برای بررسی مجدد با پشتیبانی تماس بگیرید.' });
  }
  if (partner.status === 'suspended') {
    return res.status(403).json({ error: 'حساب همکاری شما موقتاً غیرفعال شده است.' });
  }
  if (!partner.tier_id || !partner.tier_name) {
    return res.status(403).json({ error: 'سطح همکاری برای حساب شما هنوز تعیین نشده است.' });
  }

  loginLimiter.reset(req);
  const token = jwt.sign(
    { id: partner.id, role: 'partner' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '12h' }
  );

  res.json({
    token,
    partner: {
      id: partner.id,
      store_name: partner.store_name,
      contact_name: partner.contact_name,
      phone: partner.phone,
      city: partner.city,
      address: partner.address,
      tier_id: partner.tier_id,
      tier_name: partner.tier_name
    }
  });
});

// درخواست بازیابی رمز عبور همکار با پیامک (آماده اتصال به پنل پیامکی)
const resetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'تعداد درخواست‌های بازیابی رمز زیاد بود؛ ۱۵ دقیقه دیگر دوباره تلاش کنید.'
});

router.post('/password-reset/request', resetLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = normalizePhone(b.phone);
  if (phone.length < 10 || phone.length > 15) {
    return res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید.' });
  }

  const smsConfigured = Boolean(process.env.SMS_PROVIDER && process.env.SMS_API_KEY);
  if (!smsConfigured) {
    return res.status(503).json({
      error: 'سرویس پیامک هنوز روی سایت فعال نشده است. پس از فعال‌سازی سامانه پیامکی، کد بازیابی به شماره شما ارسال می‌شود؛ فعلاً برای تغییر رمز با مدیر فروشگاه هماهنگ کنید.'
    });
  }

  // محل اتصال آینده به سرویس پیامک (OTP یک‌بارمصرف هش‌شده با تاریخ انقضا)
  // پاسخ یکسان برای جلوگیری از افشای وجود یا عدم وجود شماره در سیستم
  return res.json({
    ok: true,
    message: 'در صورت ثبت‌بودن این شماره، پیامک بازیابی رمز عبور برای شما ارسال می‌شود.'
  });
});

// =====================================================================
// مسیرهای اختصاصی همکاران تاییدشده (نیاز به توکن همکار)
// =====================================================================

router.get('/me', requirePartnerAuth, (req, res) => {
  res.json({ partner: req.partner });
});

router.get('/catalog', requirePartnerAuth, (req, res) => {
  const items = buildPartnerCatalog(req.partner.tier_id, req.query);
  res.json({
    tier_name: req.partner.tier_name,
    items
  });
});

router.get('/catalog/csv', requirePartnerAuth, (req, res) => {
  const items = buildPartnerCatalog(req.partner.tier_id, req.query);
  const rows = [['کد', 'نام محصول', 'برند', 'دسته‌بندی', 'مشخصات', 'موجودی', 'قیمت خرده (تومان)', `قیمت همکار - ${req.partner.tier_name} (تومان)`]];
  for (const p of items) {
    rows.push([
      p.sku || '',
      p.name,
      p.brand,
      p.category,
      p.specs || '',
      p.stock,
      p.retail_price,
      p.has_partner_price ? p.partner_price : 'ثبت نشده'
    ]);
  }
  const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="partner-price-list.csv"');
  res.send(csv);
});

router.post('/orders', requirePartnerAuth, (req, res) => {
  const { items, note, address, postalCode } = req.body || {};
  const cleanNote = String(note ?? '').trim().slice(0, 300);
  const cleanAddr = String(address ?? req.partner.address ?? '').trim().slice(0, 400);
  const cleanPostal = normalizeDigits(postalCode ?? '').replace(/\D/g, '').slice(0, 10);

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ error: 'حداقل یک محصول برای ثبت سفارش همکار انتخاب کنید.' });
  }
  if (cleanPostal && cleanPostal.length !== 10) {
    return res.status(400).json({ error: 'کد پستی باید ۱۰ رقم باشد یا خالی بماند.' });
  }

  const wanted = new Map();
  for (const it of items) {
    const id = Number(it?.productId);
    const variantId = it?.variantId ? Number(it.variantId) : null;
    const quantity = Number(it?.quantity);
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
      return res.status(400).json({ error: 'حداکثر تعداد مجاز از هر مدل در یک سفارش ۵۰ عدد است.' });
    }
    wanted.set(key, prev);
  }

  const pInfo = req.partner;
  const createOrder = db.transaction(() => {
    const displayName = `${pInfo.store_name} (${pInfo.contact_name})`.slice(0, 80);
    let customer = db.prepare('SELECT id FROM customers WHERE phone = ?').get(pInfo.phone);
    if (!customer) {
      const ci = db.prepare('INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)').run(displayName, pInfo.phone, null);
      customer = { id: ci.lastInsertRowid };
    }

    let total = 0;
    const resolved = [];
    for (const { id, variantId, quantity } of wanted.values()) {
      const product = db.prepare("SELECT id, name, price FROM products WHERE id = ? AND status = 'on'").get(id);
      if (!product) throw new Error('یکی از محصولات انتخاب‌شده دیگر در دسترس نیست.');

      const pp = db.prepare('SELECT price FROM product_partner_prices WHERE product_id = ? AND tier_id = ?').get(id, pInfo.tier_id);
      const basePartnerPrice = pp ? Number(pp.price) : Number(product.price);

      let unitPrice = basePartnerPrice;
      let variantLabel = '';
      let usedVariantId = null;

      if (variantId) {
        const variant = db.prepare('SELECT * FROM product_variants WHERE id = ? AND product_id = ?').get(variantId, id);
        if (!variant) throw new Error('کانفیگ انتخاب‌شده معتبر نیست.');
        unitPrice = Math.max(0, basePartnerPrice + Number(variant.price_delta || 0));
        variantLabel = formatVariantLabel(variant);
        usedVariantId = variant.id;
        const rv = db.prepare('UPDATE product_variants SET stock = stock - ? WHERE id = ? AND product_id = ? AND stock >= ?').run(quantity, variantId, id, quantity);
        if (!rv.changes) throw new Error(`موجودی «${product.name}» برای کانفیگ انتخاب‌شده کافی نیست.`);
      } else {
        const rp = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?').run(quantity, id, quantity);
        if (!rp.changes) throw new Error(`موجودی «${product.name}» کافی نیست.`);
      }

      total += unitPrice * quantity;
      resolved.push({ id, variantId: usedVariantId, variantLabel, quantity, price: unitPrice });
    }

    const orderId = db.prepare(`
      INSERT INTO orders (order_number, customer_id, customer_name, total_amount, status, stock_deducted, address, postal_code, note, order_type, partner_id, partner_tier_name)
      VALUES (?, ?, ?, ?, 'در حال بررسی', 1, ?, ?, ?, 'partner', ?, ?)
    `).run(
      nextOrderNumber(), customer.id, displayName, total,
      cleanAddr, cleanPostal, cleanNote, pInfo.id, pInfo.tier_name
    ).lastInsertRowid;

    const insItem = db.prepare('INSERT INTO order_items (order_id, product_id, variant_id, variant_label, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?)');
    for (const it of resolved) insItem.run(orderId, it.id, it.variantId, it.variantLabel, it.quantity, it.price);
    return orderId;
  });

  try {
    const order = db.prepare('SELECT id, order_number, total_amount, status, partner_tier_name, created_at FROM orders WHERE id = ?').get(createOrder());
    res.status(201).json(order);
  } catch (err) {
    const msg = String(err && err.message);
    const known = msg.startsWith('موجودی «') || msg.includes('در دسترس نیست') || msg.includes('کانفیگ انتخاب‌شده');
    if (!known) console.error('خطای ثبت سفارش همکار:', err && (err.stack || msg));
    res.status(400).json({ error: known ? msg : 'ثبت سفارش همکار ناموفق بود.' });
  }
});

router.get('/orders', requirePartnerAuth, (req, res) => {
  const orders = db.prepare(`
    SELECT id, order_number, total_amount, status, partner_tier_name, note, address, created_at
    FROM orders
    WHERE partner_id = ?
    ORDER BY id DESC
  `).all(req.partner.id);
  const itemStmt = db.prepare(`
    SELECT oi.quantity, oi.unit_price, oi.variant_label, p.name AS product_name
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ?
  `);
  res.json(orders.map((o) => ({ ...o, items: itemStmt.all(o.id) })));
});

// =====================================================================
// مسیرهای مدیریتی پنل ادمین (نیاز به توکن ادمین)
// =====================================================================

// سطوح همکاری
router.get('/admin/tiers', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT t.id, t.name, t.sort_order, t.created_at,
           (SELECT COUNT(*) FROM partners p WHERE p.tier_id = t.id) AS partner_count,
           (SELECT COUNT(*) FROM product_partner_prices pp WHERE pp.tier_id = t.id) AS priced_count
    FROM partner_tiers t
    ORDER BY t.sort_order ASC, t.id ASC
  `).all();
  res.json({ items: rows });
});

router.post('/admin/tiers', requireAuth, (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  if (name.length < 2 || name.length > 40) {
    return res.status(400).json({ error: 'نام سطح همکاری باید بین ۲ تا ۴۰ کاراکتر باشد.' });
  }
  const dup = db.prepare('SELECT id FROM partner_tiers WHERE LOWER(name) = LOWER(?)').get(name);
  if (dup) return res.status(409).json({ error: 'سطح همکاری با این نام وجود دارد.' });
  const maxSort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM partner_tiers').get().m;
  const info = db.prepare('INSERT INTO partner_tiers (name, sort_order) VALUES (?, ?)').run(name, maxSort + 1);
  res.status(201).json({ id: info.lastInsertRowid, name, sort_order: maxSort + 1 });
});

router.put('/admin/tiers/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name ?? '').trim();
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه سطح نامعتبر است.' });
  if (name.length < 2 || name.length > 40) return res.status(400).json({ error: 'نام سطح همکاری باید بین ۲ تا ۴۰ کاراکتر باشد.' });
  const existing = db.prepare('SELECT id FROM partner_tiers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'سطح همکاری پیدا نشد.' });
  const dup = db.prepare('SELECT id FROM partner_tiers WHERE LOWER(name) = LOWER(?) AND id <> ?').get(name, id);
  if (dup) return res.status(409).json({ error: 'سطح همکاری دیگری با این نام وجود دارد.' });
  db.prepare('UPDATE partner_tiers SET name = ? WHERE id = ?').run(name, id);
  res.json({ ok: true, id, name });
});

router.delete('/admin/tiers/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه سطح نامعتبر است.' });
  const used = db.prepare('SELECT COUNT(*) AS n FROM partners WHERE tier_id = ?').get(id).n;
  if (used > 0) {
    return res.status(400).json({ error: 'این سطح به برخی همکاران اختصاص داده شده است؛ ابتدا سطح آن‌ها را تغییر دهید.' });
  }
  const totalTiers = db.prepare('SELECT COUNT(*) AS n FROM partner_tiers').get().n;
  if (totalTiers <= 1) {
    return res.status(400).json({ error: 'حداقل یک سطح همکاری باید باقی بماند.' });
  }
  const info = db.prepare('DELETE FROM partner_tiers WHERE id = ?').run(id);
  if (!info.changes) return res.status(404).json({ error: 'سطح همکاری پیدا نشد.' });
  res.json({ ok: true });
});

// لیست و مدیریت همکاران
router.get('/admin/list', requireAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  let sql = `
    SELECT p.id, p.store_name, p.contact_name, p.phone, p.city, p.address, p.note,
           p.tier_id, COALESCE(t.name, '') AS tier_name, p.status, p.admin_note, p.created_at,
           (SELECT COUNT(*) FROM orders o WHERE o.partner_id = p.id) AS order_count,
           (SELECT COALESCE(SUM(CASE WHEN o.status <> 'لغو شده' THEN o.total_amount ELSE 0 END), 0) FROM orders o WHERE o.partner_id = p.id) AS total_spent
    FROM partners p
    LEFT JOIN partner_tiers t ON t.id = p.tier_id
  `;
  const params = [];
  if (status && status !== 'all' && PARTNER_STATUSES.includes(status)) {
    sql += ' WHERE p.status = ?';
    params.push(status);
  }
  sql += " ORDER BY (p.status = 'pending') DESC, p.id DESC";
  const items = db.prepare(sql).all(...params);
  const pendingCount = db.prepare("SELECT COUNT(*) AS n FROM partners WHERE status = 'pending'").get().n;
  res.json({ items, pendingCount });
});

router.patch('/admin/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه همکار نامعتبر است.' });
  const existing = db.prepare('SELECT * FROM partners WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'همکار پیدا نشد.' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const nextStatus = b.status !== undefined ? String(b.status).trim() : existing.status;
  if (!PARTNER_STATUSES.includes(nextStatus)) return res.status(400).json({ error: 'وضعیت همکار معتبر نیست.' });

  let nextTierId = existing.tier_id;
  if (b.tier_id !== undefined && b.tier_id !== null && b.tier_id !== '') {
    const tid = Number(b.tier_id);
    const tierExists = Number.isInteger(tid) && db.prepare('SELECT id FROM partner_tiers WHERE id = ?').get(tid);
    if (!tierExists) return res.status(400).json({ error: 'سطح همکاری انتخاب‌شده معتبر نیست.' });
    nextTierId = tid;
  }

  const adminNote = b.admin_note !== undefined ? String(b.admin_note ?? '').trim().slice(0, 400) : existing.admin_note;

  db.prepare(`
    UPDATE partners
    SET status = ?, tier_id = ?, admin_note = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, nextTierId, adminNote, id);

  res.json({ ok: true, id, status: nextStatus, tier_id: nextTierId, admin_note: adminNote });
});

router.patch('/admin/:id/password', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه همکار نامعتبر است.' });
  const existing = db.prepare('SELECT id FROM partners WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'همکار پیدا نشد.' });

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 200) {
    return res.status(400).json({ error: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.' });
  }
  const hash = bcrypt.hashSync(password, 10);
  db.prepare("UPDATE partners SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(hash, id);
  res.json({ ok: true });
});

router.delete('/admin/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه همکار نامعتبر است.' });
  const existing = db.prepare('SELECT id FROM partners WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'همکار پیدا نشد.' });
  const hasOrders = db.prepare('SELECT 1 FROM orders WHERE partner_id = ? LIMIT 1').get(id);
  if (hasOrders) {
    db.prepare("UPDATE partners SET status = 'suspended', updated_at = datetime('now') WHERE id = ?").run(id);
    return res.json({ ok: true, suspendedInstead: true });
  }
  db.prepare('DELETE FROM partners WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ماتریس قیمت‌گذاری اختصاصی همکاران
router.get('/admin/matrix', requireAuth, (req, res) => {
  const tiers = db.prepare('SELECT id, name, sort_order FROM partner_tiers ORDER BY sort_order ASC, id ASC').all();
  const products = db.prepare('SELECT id, sku, name, brand, category, price, stock, status FROM products ORDER BY id DESC').all();
  const priceRows = db.prepare('SELECT product_id, tier_id, price FROM product_partner_prices').all();
  const priceMap = new Map();
  for (const r of priceRows) {
    if (!priceMap.has(r.product_id)) priceMap.set(r.product_id, {});
    priceMap.get(r.product_id)[r.tier_id] = Number(r.price);
  }
  res.json({
    tiers,
    products: products.map((p) => ({ ...p, prices: priceMap.get(p.id) || {} }))
  });
});

router.put('/admin/prices/bulk', requireAuth, (req, res) => {
  const entries = req.body?.entries;
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 5000) {
    return res.status(400).json({ error: 'لیست قیمت‌ها نامعتبر است.' });
  }
  const validProducts = new Set(db.prepare('SELECT id FROM products').all().map((r) => r.id));
  const validTiers = new Set(db.prepare('SELECT id FROM partner_tiers').all().map((r) => r.id));
  const upsert = db.prepare(`
    INSERT INTO product_partner_prices (product_id, tier_id, price)
    VALUES (?, ?, ?)
    ON CONFLICT(product_id, tier_id) DO UPDATE SET price = excluded.price
  `);
  const del = db.prepare('DELETE FROM product_partner_prices WHERE product_id = ? AND tier_id = ?');

  let updated = 0;
  let cleared = 0;
  db.transaction(() => {
    for (const e of entries) {
      const pid = Number(e?.product_id);
      const tid = Number(e?.tier_id);
      if (!validProducts.has(pid) || !validTiers.has(tid)) continue;
      if (e.price === '' || e.price === null || e.price === undefined || Number(e.price) === 0) {
        del.run(pid, tid);
        cleared++;
        continue;
      }
      const price = Math.round(Number(e.price));
      if (!Number.isFinite(price) || price < 0 || price > MAX_PRICE) continue;
      upsert.run(pid, tid, price);
      updated++;
    }
  })();

  res.json({ ok: true, updated, cleared });
});

router.get('/admin/prices/:productId', requireAuth, (req, res) => {
  const pid = Number(req.params.productId);
  if (!Number.isInteger(pid) || pid <= 0) return res.status(400).json({ error: 'شناسه محصول نامعتبر است.' });
  const tiers = db.prepare(`
    SELECT t.id AS tier_id, t.name AS tier_name, pp.price
    FROM partner_tiers t
    LEFT JOIN product_partner_prices pp
      ON pp.tier_id = t.id AND pp.product_id = ?
    ORDER BY t.sort_order ASC, t.id ASC
  `).all(pid);
  res.json({ items: tiers });
});

router.put('/admin/prices/:productId', requireAuth, (req, res) => {
  const pid = Number(req.params.productId);
  if (!Number.isInteger(pid) || pid <= 0) return res.status(400).json({ error: 'شناسه محصول نامعتبر است.' });
  const prod = db.prepare('SELECT id FROM products WHERE id = ?').get(pid);
  if (!prod) return res.status(404).json({ error: 'محصول پیدا نشد.' });

  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const validTiers = new Set(db.prepare('SELECT id FROM partner_tiers').all().map((r) => r.id));
  const upsert = db.prepare(`
    INSERT INTO product_partner_prices (product_id, tier_id, price)
    VALUES (?, ?, ?)
    ON CONFLICT(product_id, tier_id) DO UPDATE SET price = excluded.price
  `);
  const del = db.prepare('DELETE FROM product_partner_prices WHERE product_id = ? AND tier_id = ?');

  db.transaction(() => {
    for (const it of items) {
      const tid = Number(it?.tier_id);
      if (!validTiers.has(tid)) continue;
      if (it.price === '' || it.price === null || it.price === undefined || Number(it.price) === 0) {
        del.run(pid, tid);
        continue;
      }
      const price = Math.round(Number(it.price));
      if (!Number.isFinite(price) || price < 0 || price > MAX_PRICE) continue;
      upsert.run(pid, tid, price);
    }
  })();

  res.json({ ok: true });
});

module.exports = router;
