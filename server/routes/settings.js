// server/routes/settings.js
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

const MAX_TEXT = 400;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

// متن‌های تنظیمات (که در سایت نمایش داده می‌شوند) با سقف طول و بدون کاراکترهای کنترلی
function text(value, fallback) {
  if (value === undefined || value === null) return fallback;
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, MAX_TEXT);
}
// رنگ فقط به شکل #rrggbb پذیرفته می‌شود (جلوگیری از تزریق CSS)
function color(value, fallback) {
  if (value === undefined || value === null) return fallback;
  return HEX_COLOR.test(String(value)) ? String(value).toLowerCase() : fallback;
}
function radius(value, fallback) {
  const n = Number(value);
  if (value === undefined || value === null || !Number.isFinite(n)) return fallback;
  return Math.min(60, Math.max(0, Math.round(n)));
}
function theme(value, fallback) {
  return value === 'dark' || value === 'light' ? value : fallback;
}

function toClientShape(row) {
  return {
    siteName: row.site_name,
    heroBadge: row.hero_badge,
    heroTitleA: row.hero_title_a,
    heroTitleB: row.hero_title_b,
    heroTitleC: row.hero_title_c,
    heroText: row.hero_text,
    heroBtn1: row.hero_btn1,
    heroBtn2: row.hero_btn2,
    phone: row.phone,
    email: row.email,
    address: row.address,
    primaryColor: row.primary_color,
    accentColor: row.accent_color,
    headerBg: row.header_bg,
    cardRadius: row.card_radius,
    defaultTheme: row.default_theme,
    showBrands: !!row.show_brands,
    showFeatures: !!row.show_features,
    showStats: !!row.show_stats,
    showSellButton: !!row.show_sell_button,
    showHeroBtn1: !!row.show_hero_btn1
  };
}

// GET /api/settings  (عمومی — سایت اصلی این را می‌خواند)
router.get('/', (req, res) => {
  const row = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
  res.json(toClientShape(row));
});

// PUT /api/settings  (نیاز به ورود ادمین)
router.put('/', requireAuth, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const existing = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();

  if (b.siteName !== undefined && !String(b.siteName ?? '').trim()) {
    return res.status(400).json({ error: 'نام فروشگاه نمی‌تواند خالی باشد.' });
  }
  if (b.email !== undefined && b.email !== null) {
    const em = String(b.email).trim();
    if (em !== '' && (em.length > 120 || !EMAIL.test(em))) {
      return res.status(400).json({ error: 'ایمیل وارد شده معتبر نیست.' });
    }
  }

  db.prepare(`
    UPDATE site_settings SET
      site_name = @site_name, hero_badge = @hero_badge, hero_title_a = @hero_title_a,
      hero_title_b = @hero_title_b, hero_title_c = @hero_title_c, hero_text = @hero_text,
      hero_btn1 = @hero_btn1, hero_btn2 = @hero_btn2, phone = @phone, email = @email,
      address = @address, primary_color = @primary_color, accent_color = @accent_color,
      header_bg = @header_bg, card_radius = @card_radius, default_theme = @default_theme,
      show_brands = @show_brands, show_features = @show_features, show_stats = @show_stats,
      show_sell_button = @show_sell_button, show_hero_btn1 = @show_hero_btn1,
      updated_at = datetime('now')
    WHERE id = 1
  `).run({
    site_name: text(b.siteName, existing.site_name),
    hero_badge: text(b.heroBadge, existing.hero_badge),
    hero_title_a: text(b.heroTitleA, existing.hero_title_a),
    hero_title_b: text(b.heroTitleB, existing.hero_title_b),
    hero_title_c: text(b.heroTitleC, existing.hero_title_c),
    hero_text: text(b.heroText, existing.hero_text),
    hero_btn1: text(b.heroBtn1, existing.hero_btn1),
    hero_btn2: text(b.heroBtn2, existing.hero_btn2),
    phone: text(b.phone, existing.phone),
    email: text(b.email, existing.email),
    address: text(b.address, existing.address),
    primary_color: color(b.primaryColor, existing.primary_color),
    accent_color: color(b.accentColor, existing.accent_color),
    header_bg: color(b.headerBg, existing.header_bg),
    card_radius: radius(b.cardRadius, existing.card_radius),
    default_theme: theme(b.defaultTheme, existing.default_theme),
    show_brands: b.showBrands !== undefined ? (b.showBrands ? 1 : 0) : existing.show_brands,
    show_features: b.showFeatures !== undefined ? (b.showFeatures ? 1 : 0) : existing.show_features,
    show_stats: b.showStats !== undefined ? (b.showStats ? 1 : 0) : existing.show_stats,
    show_sell_button: b.showSellButton !== undefined ? (b.showSellButton ? 1 : 0) : existing.show_sell_button,
    show_hero_btn1: b.showHeroBtn1 !== undefined ? (b.showHeroBtn1 ? 1 : 0) : existing.show_hero_btn1
  });

  const row = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
  res.json(toClientShape(row));
});

module.exports = router;
