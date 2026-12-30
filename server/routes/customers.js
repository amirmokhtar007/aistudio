// server/routes/customers.js
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// GET /api/customers  (نیاز به ورود ادمین)
// هر مشتری را با تعداد و مجموع خریدهایش برمی‌گرداند.
// سفارش‌های لغوشده در تعداد خرید و مبلغ خرید حساب نمی‌شوند.
router.get('/', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT c.id, c.name, c.phone, c.email,
           COUNT(CASE WHEN o.status <> 'لغو شده' THEN 1 END) AS buys,
           COALESCE(SUM(CASE WHEN o.status <> 'لغو شده' THEN o.total_amount ELSE 0 END), 0) AS total
    FROM customers c
    LEFT JOIN orders o ON o.customer_id = c.id
    GROUP BY c.id
    ORDER BY total DESC, c.id DESC
  `).all();
  res.json(rows);
});

module.exports = router;
