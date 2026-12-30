// server/routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();
const { createRateLimiter } = require('../middleware/security');

// محدودیت تلاش ناموفق: ۵ بار در ۱۵ دقیقه برای هر IP (با سقف حافظه در برابر IPهای متنوع)
const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'تلاش ناموفق زیاد بود. ۱۵ دقیقه دیگر دوباره امتحان کنید.'
});

// محدودیت تغییر رمز (جلوگیری از حدس زدن رمز فعلی)
const passwordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'تلاش زیاد بود؛ چند دقیقه دیگر دوباره امتحان کنید.'
});

// POST /api/auth/login  { username, password } -> { token, admin }
router.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ error: 'نام کاربری و رمز عبور را وارد کنید.' });
  }
  if (username.length > 64 || password.length > 200) {
    return res.status(400).json({ error: 'نام کاربری یا رمز عبور نامعتبر است.' });
  }

  const admin = db.prepare('SELECT id, username, password_hash, full_name FROM admins WHERE username = ?').get(username);
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    // شمارنده‌ی همین IP در میدل‌ور محدودکننده از قبل یک واحد جلو رفته است
    return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است.' });
  }

  loginLimiter.reset(req);
  const token = jwt.sign(
    { id: admin.id, username: admin.username },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '12h' }
  );

  res.json({
    token,
    admin: { id: admin.id, username: admin.username, full_name: admin.full_name }
  });
});

// GET /api/auth/me  (نیاز به ورود) -> اطلاعات مدیر واردشده (برای ورود خودکار پنل)
router.get('/me', requireAuth, (req, res) => {
  const admin = db.prepare('SELECT id, username, full_name FROM admins WHERE id = ?').get(req.admin.id);
  if (!admin) return res.status(401).json({ error: 'نشست شما منقضی شده، دوباره وارد شوید.' });
  res.json({ admin });
});

// PUT /api/auth/profile  { full_name } -> تغییر نام نمایشی مدیر
router.put('/profile', requireAuth, (req, res) => {
  const fullName = String(req.body?.full_name ?? '').trim();
  if (!fullName || fullName.length > 80) {
    return res.status(400).json({ error: 'نام نمایشی باید بین ۱ تا ۸۰ کاراکتر باشد.' });
  }
  const r = db.prepare('UPDATE admins SET full_name = ? WHERE id = ?').run(fullName, req.admin.id);
  if (!r.changes) return res.status(401).json({ error: 'حساب مدیر پیدا نشد.' });
  res.json({ admin: { id: req.admin.id, username: req.admin.username, full_name: fullName } });
});

// POST /api/auth/change-password  { currentPassword, newPassword }
router.post('/change-password', requireAuth, passwordLimiter, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'رمز عبور فعلی و رمز عبور جدید را وارد کنید.' });
  }
  if (newPassword.length < 8 || newPassword.length > 200) {
    return res.status(400).json({ error: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.' });
  }
  if (currentPassword.length > 200) {
    return res.status(400).json({ error: 'رمز عبور فعلی نامعتبر است.' });
  }

  const admin = db.prepare('SELECT id, password_hash FROM admins WHERE id = ?').get(req.admin.id);
  if (!admin || !bcrypt.compareSync(currentPassword, admin.password_hash)) {
    return res.status(400).json({ error: 'رمز عبور فعلی اشتباه است.' });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ error: 'رمز عبور جدید باید با رمز فعلی متفاوت باشد.' });
  }

  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 10), admin.id);
  passwordLimiter.reset(req);
  res.json({ ok: true });
});

module.exports = router;
