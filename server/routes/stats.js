// server/routes/stats.js
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();
const CANCELLED = 'لغو شده';

// GET /api/stats  (نیاز به ورود ادمین) — برای داشبورد پنل
// محاسبه‌ی «امروز» و ۷ روز اخیر بر اساس ساعت محلی سرور انجام می‌شود
// (created_at در دیتابیس به وقت UTC ذخیره می‌شود) و سفارش‌های لغوشده
// در فروش و تعداد سفارش‌ها حساب نمی‌شوند.
router.get('/', requireAuth, (req, res) => {
  const todaySales = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS total
    FROM orders
    WHERE status <> ? AND date(created_at, 'localtime') = date('now', 'localtime')
  `).get(CANCELLED).total;

  const todayOrders = db.prepare(`
    SELECT COUNT(*) AS n
    FROM orders
    WHERE status <> ? AND date(created_at, 'localtime') = date('now', 'localtime')
  `).get(CANCELLED).n;

  const activeProducts = db.prepare(`SELECT COUNT(*) AS n FROM products WHERE status = 'on'`).get().n;

  const newCustomersThisWeek = db.prepare(`
    SELECT COUNT(*) AS n FROM customers WHERE created_at >= datetime('now', '-7 days')
  `).get().n;

  // همیشه هر ۷ روز (حتی روزهای بدون فروش) با مقدار صفر برگردانده می‌شود تا نمودار پیوسته باشد
  const last7DaysSales = db.prepare(`
    WITH RECURSIVE days(d) AS (
      SELECT date('now', 'localtime', '-6 days')
      UNION ALL
      SELECT date(d, '+1 day') FROM days WHERE d < date('now', 'localtime')
    )
    SELECT days.d AS day,
           COALESCE(SUM(CASE WHEN o.status <> ? THEN o.total_amount ELSE 0 END), 0) AS total
    FROM days
    LEFT JOIN orders o ON date(o.created_at, 'localtime') = days.d
    GROUP BY days.d
    ORDER BY days.d ASC
  `).all(CANCELLED);

  const salesByCategory = db.prepare(`
    SELECT p.category AS category, COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS total
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status <> ?
    GROUP BY p.category
  `).all(CANCELLED);

  const recentOrders = db.prepare(`
    SELECT o.order_number, COALESCE(o.customer_name, c.name) AS customer_name, o.total_amount, o.status,
           o.order_type, o.partner_tier_name,
           (SELECT p.name FROM order_items oi JOIN products p ON p.id = oi.product_id
            WHERE oi.order_id = o.id LIMIT 1) AS first_product
    FROM orders o JOIN customers c ON c.id = o.customer_id
    ORDER BY o.id DESC LIMIT 5
  `).all();

  res.json({
    todaySales,
    todayOrders,
    activeProducts,
    newCustomersThisWeek,
    last7DaysSales,
    salesByCategory,
    recentOrders
  });
});

module.exports = router;
