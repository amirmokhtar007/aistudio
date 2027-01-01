// server/middleware/partnerAuth.js
// بررسی توکن ورود همکاران (JWT با role: 'partner') و تأیید فعال بودن حساب در دیتابیس
const jwt = require('jsonwebtoken');
const db = require('../db');

const ALGORITHM = 'HS256';

function requirePartnerAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'برای مشاهده قیمت‌های همکاری وارد حساب خود شوید.' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITHM] });
    if (!payload || typeof payload !== 'object' || payload.role !== 'partner' || !payload.id) {
      return res.status(401).json({ error: 'نشست همکاری نامعتبر یا منقضی است.' });
    }

    const partner = db.prepare(`
      SELECT p.id, p.store_name, p.contact_name, p.phone, p.city, p.address, p.tier_id, p.status,
             COALESCE(t.name, '') AS tier_name
      FROM partners p
      LEFT JOIN partner_tiers t ON t.id = p.tier_id
      WHERE p.id = ?
    `).get(payload.id);

    if (!partner) {
      return res.status(401).json({ error: 'حساب همکار پیدا نشد.' });
    }
    if (partner.status !== 'approved') {
      return res.status(403).json({ error: 'حساب همکاری شما در حال حاضر فعال نیست.' });
    }
    if (!partner.tier_id || !partner.tier_name) {
      return res.status(403).json({ error: 'سطح همکاری برای حساب شما هنوز تعیین نشده است.' });
    }

    req.partner = partner;
    next();
  } catch {
    return res.status(401).json({ error: 'نشست همکاری منقضی شده، دوباره وارد شوید.' });
  }
}

module.exports = requirePartnerAuth;
