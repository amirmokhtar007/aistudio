// server/middleware/auth.js
// بررسی توکن ورود (JWT) روی مسیرهایی که فقط ادمین باید به آن‌ها دسترسی داشته باشد.

const jwt = require('jsonwebtoken');

const ALGORITHM = 'HS256';

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'ورود الزامی است.' });
  }

  try {
    // الگوریتم صریحاً ثابت می‌شود تا توکن‌های alg:none یا الگوریتم‌های ناخواسته پذیرفته نشوند
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITHM] });
    if (!payload || typeof payload !== 'object' || !payload.id || (payload.role && payload.role !== 'admin')) {
      return res.status(401).json({ error: 'نشست شما منقضی شده، دوباره وارد شوید.' });
    }
    req.admin = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'نشست شما منقضی شده، دوباره وارد شوید.' });
  }
}

module.exports = requireAuth;

