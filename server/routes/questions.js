// server/routes/questions.js
// بخش پرسش و پاسخ فنی (Q&A) جدا از نظرات، با تایید و پاسخ ادمین
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

const ALLOWED_STATUSES = ['pending', 'approved', 'rejected'];
const questionLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'تعداد ارسال پرسش زیاد بود؛ چند دقیقه دیگر دوباره تلاش کنید.'
});

// GET /api/questions?productId=ID  (عمومی — فقط پرسش‌های تاییدشده)
router.get('/', (req, res) => {
  const productId = Number(req.query.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: 'شناسه محصول معتبر نیست.' });
  }
  const items = db
    .prepare(
      `SELECT id, product_id, author_name, question, answer, answered_by, answered_at, created_at
       FROM product_questions
       WHERE product_id = ? AND status = 'approved'
       ORDER BY (answer != '') DESC, id DESC`
    )
    .all(productId);
  res.json({ items, count: items.length });
});

// POST /api/questions  (عمومی — ثبت پرسش در انتظار بررسی و پاسخ کارشناس)
router.post('/', questionLimiter, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const productId = Number(b.productId);
  const authorName = String(b.authorName ?? '').trim();
  const question = String(b.question ?? '').trim();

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
  if (question.length < 8 || question.length > 600) {
    return res.status(400).json({ error: 'متن پرسش باید بین ۸ تا ۶۰۰ کاراکتر باشد.' });
  }

  const info = db
    .prepare(
      "INSERT INTO product_questions (product_id, author_name, question, status) VALUES (?, ?, ?, 'pending')"
    )
    .run(productId, authorName, question);

  res.status(201).json({
    ok: true,
    id: info.lastInsertRowid,
    message: 'پرسش فنی شما ثبت شد و پس از پاسخ کارشناس و تایید مدیر نمایش داده می‌شود.'
  });
});

// GET /api/questions/admin  (نیاز به ورود ادمین)
router.get('/admin', requireAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  let sql = `
    SELECT q.id, q.product_id, q.author_name, q.question, q.answer, q.answered_by, q.answered_at, q.status, q.created_at,
           p.name AS product_name
    FROM product_questions q
    JOIN products p ON p.id = q.product_id
  `;
  const params = [];
  if (status && status !== 'all' && ALLOWED_STATUSES.includes(status)) {
    sql += ' WHERE q.status = ?';
    params.push(status);
  }
  sql += " ORDER BY (q.status = 'pending') DESC, (q.answer = '') DESC, q.id DESC";

  const items = db.prepare(sql).all(...params);
  const pendingCount = db.prepare("SELECT COUNT(*) AS n FROM product_questions WHERE status = 'pending'").get().n;
  res.json({ items, pendingCount });
});

// PATCH /api/questions/:id  (نیاز به ورود ادمین — ثبت/ویرایش پاسخ و تغییر وضعیت)
router.patch('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'شناسه پرسش معتبر نیست.' });
  }
  const existing = db.prepare('SELECT id, answer, status FROM product_questions WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'پرسش پیدا نشد.' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const nextStatus = b.status !== undefined ? String(b.status).trim() : existing.status;
  if (!ALLOWED_STATUSES.includes(nextStatus)) {
    return res.status(400).json({ error: 'وضعیت پرسش معتبر نیست.' });
  }

  const hasAnswerInput = b.answer !== undefined;
  const nextAnswer = hasAnswerInput ? String(b.answer ?? '').trim() : existing.answer;
  if (nextAnswer.length > 1500) {
    return res.status(400).json({ error: 'متن پاسخ نباید بیشتر از ۱۵۰۰ کاراکتر باشد.' });
  }

  if (hasAnswerInput && nextAnswer) {
    const adminRow = req.admin && req.admin.id
      ? db.prepare('SELECT full_name, username FROM admins WHERE id = ?').get(req.admin.id)
      : null;
    const answeredBy = (adminRow && (adminRow.full_name || adminRow.username)
      ? String(adminRow.full_name || adminRow.username).trim().slice(0, 60)
      : '') || 'تیم فنی فروشگاه';
    db.prepare(
      "UPDATE product_questions SET answer = ?, answered_by = ?, answered_at = datetime('now'), status = ? WHERE id = ?"
    ).run(nextAnswer, answeredBy, nextStatus, id);
  } else if (hasAnswerInput && !nextAnswer) {
    db.prepare(
      "UPDATE product_questions SET answer = '', answered_by = '', answered_at = NULL, status = ? WHERE id = ?"
    ).run(nextStatus, id);
  } else {
    db.prepare('UPDATE product_questions SET status = ? WHERE id = ?').run(nextStatus, id);
  }

  const updated = db.prepare('SELECT id, answer, answered_by, answered_at, status FROM product_questions WHERE id = ?').get(id);
  res.json({ ok: true, ...updated });
});

// DELETE /api/questions/:id  (نیاز به ورود ادمین)
router.delete('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'شناسه پرسش معتبر نیست.' });
  }
  const existing = db.prepare('SELECT id FROM product_questions WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'پرسش پیدا نشد.' });

  db.prepare('DELETE FROM product_questions WHERE id = ?').run(id);
  res.json({ ok: true });
});

module.exports = router;
