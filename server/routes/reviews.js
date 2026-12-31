// server/routes/reviews.js
// ثبت نظرات واقعی کاربران با تایید ادمین و به‌روزرسانی خودکار امتیاز محصولات
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

const ALLOWED_STATUSES = ['pending', 'approved', 'rejected'];
const reviewLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'تعداد ثبت نظر زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

function recomputeProductRating(productId) {
  const stats = db
    .prepare("SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE product_id = ? AND status = 'approved'")
    .get(productId);
  const nextRate = stats && stats.n > 0 ? Math.round(Number(stats.avg) * 10) / 10 : 4.5;
  db.prepare("UPDATE products SET rate = ?, updated_at = datetime('now') WHERE id = ?").run(nextRate, productId);
  return nextRate;
}

// GET /api/reviews?productId=ID  (عمومی — فقط نظرات تاییدشده)
router.get('/', (req, res) => {
  const productId = Number(req.query.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: 'شناسه محصول معتبر نیست.' });
  }
  const items = db
    .prepare(
      "SELECT id, product_id, author_name, rating, comment, created_at FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY id DESC"
    )
    .all(productId);
  const count = items.length;
  const average = count ? Math.round((items.reduce((s, r) => s + Number(r.rating), 0) / count) * 10) / 10 : 0;
  res.json({ items, count, average });
});

// POST /api/reviews  (عمومی — ثبت نظر در وضعیت در انتظار تایید)
router.post('/', reviewLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const productId = Number(b.productId);
  const authorName = String(b.authorName ?? '').trim();
  const rating = Number(b.rating);
  const comment = String(b.comment ?? '').trim();

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: 'شناسه محصول معتبر نیست.' });
  }
  const product = db.prepare("SELECT id FROM products WHERE id = ? AND status = 'on'").get(productId);
  if (!product) {
    return res.status(404).json({ error: 'محصول مورد نظر پیدا نشد.' });
  }
  if (authorName.length < 2 || authorName.length > 60) {
    return res.status(400).json({ error: 'نام باید بین ۲ تا ۶۰ کاراکتر باشد.' });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'امتیاز باید عددی صحیح بین ۱ تا ۵ باشد.' });
  }
  if (comment.length < 5 || comment.length > 1000) {
    return res.status(400).json({ error: 'متن نظر باید بین ۵ تا ۱۰۰۰ کاراکتر باشد.' });
  }

  const info = db
    .prepare("INSERT INTO reviews (product_id, author_name, rating, comment, status) VALUES (?, ?, ?, ?, 'pending')")
    .run(productId, authorName, rating, comment);

  res.status(201).json({
    ok: true,
    id: info.lastInsertRowid,
    message: 'نظر شما ثبت شد و پس از تایید مدیر نمایش داده می‌شود.'
  });
});

// GET /api/reviews/admin  (نیاز به ورود ادمین)
router.get('/admin', requireAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  let sql = `
    SELECT r.id, r.product_id, r.author_name, r.rating, r.comment, r.status, r.created_at,
           p.name AS product_name
    FROM reviews r
    JOIN products p ON p.id = r.product_id
  `;
  const params = [];
  if (status && status !== 'all' && ALLOWED_STATUSES.includes(status)) {
    sql += ' WHERE r.status = ?';
    params.push(status);
  }
  sql += " ORDER BY (r.status = 'pending') DESC, r.id DESC";

  const items = db.prepare(sql).all(...params);
  const pendingCount = db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'").get().n;
  res.json({ items, pendingCount });
});

// PATCH /api/reviews/:id/status  (نیاز به ورود ادمین)
router.patch('/:id/status', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '').trim();
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه نظر معتبر نیست.' });
  if (!ALLOWED_STATUSES.includes(status)) return res.status(400).json({ error: 'وضعیت نظر معتبر نیست.' });

  const existing = db.prepare('SELECT id, product_id FROM reviews WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'نظر پیدا نشد.' });

  db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, id);
  const newRate = recomputeProductRating(existing.product_id);
  res.json({ ok: true, status, productRate: newRate });
});

// DELETE /api/reviews/:id  (نیاز به ورود ادمین)
router.delete('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه نظر معتبر نیست.' });

  const existing = db.prepare('SELECT id, product_id FROM reviews WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'نظر پیدا نشد.' });

  db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
  const newRate = recomputeProductRating(existing.product_id);
  res.json({ ok: true, productRate: newRate });
});

module.exports = router;
