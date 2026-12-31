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

const ROBOTS_ALLOWED = ['index, follow', 'noindex, follow', 'index, nofollow', 'noindex, nofollow'];
const VERIFY_TOKEN = /^[A-Za-z0-9._-]{6,120}$/;

function cleanText(value, fallback, maxLen = MAX_TEXT) {
  if (value === undefined || value === null) return fallback;
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
}
function validHttpUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}
function cleanCanonicalUrl(value, fallback) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  const s = String(value).trim().replace(/\/+$/, '');
  if (!s) return { ok: true, value: '' };
  if (s.length > 200 || !validHttpUrl(s)) {
    return { ok: false, error: 'آدرس اصلی سایت باید با http:// یا https:// شروع شود.' };
  }
  return { ok: true, value: s };
}
function cleanOgImage(value, fallback) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  const s = String(value).trim();
  if (!s) return { ok: true, value: '' };
  if (s.length > 300) return { ok: false, error: 'آدرس تصویر اشتراک‌گذاری خیلی طولانی است.' };
  if (s.startsWith('/') && !s.startsWith('//')) return { ok: true, value: s };
  if (validHttpUrl(s)) return { ok: true, value: s };
  return { ok: false, error: 'آدرس تصویر اشتراک‌گذاری باید مسیر محلی (مثل /images/day.webp) یا لینک https:// باشد.' };
}
function cleanRobots(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const s = String(value).trim();
  return ROBOTS_ALLOWED.includes(s) ? s : fallback;
}
function cleanGoogleVerification(value, fallback) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  const s = String(value).trim();
  if (!s) return { ok: true, value: '' };
  if (!VERIFY_TOKEN.test(s)) {
    return { ok: false, error: 'کد تایید سرچ کنسول نامعتبر است؛ فقط مقدار content را وارد کنید.' };
  }
  return { ok: true, value: s };
}

const FORMULAS_ALLOWED = ['flat', 'compound'];
const ROUNDING_ALLOWED = [1, 1000, 10000, 50000, 100000];

function cleanFormula(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const s = String(value).trim();
  return FORMULAS_ALLOWED.includes(s) ? s : fallback;
}
function cleanPercent(value, fallback, min = 0, max = 100, decimals = 2) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(max, Math.max(min, n));
  const f = Math.pow(10, decimals);
  return Math.round(clamped * f) / f;
}
function cleanIntRange(value, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}
function cleanMonthsList(value, fallback) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  const raw = Array.isArray(value) ? value.join(',') : String(value);
  const parts = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/،/g, ',')
    .split(/[\s,]+/)
    .map((x) => Number(x))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 60)
    .map((n) => Math.round(n));
  const unique = [...new Set(parts)].sort((a, b) => a - b).slice(0, 6);
  if (!unique.length) {
    return { ok: false, error: 'حداقل یک دوره اقساط معتبر بین ۱ تا ۶۰ ماه وارد کنید (مثلاً 6,12,18,24).' };
  }
  return { ok: true, value: unique.join(',') };
}
function cleanRounding(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const n = Number(value);
  return ROUNDING_ALLOWED.includes(n) ? n : fallback;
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
    showHeroBtn1: !!row.show_hero_btn1,
    showInStockFilter: !!row.show_in_stock_filter,
    seoTitle: row.seo_title || '',
    seoDescription: row.seo_description || '',
    seoKeywords: row.seo_keywords || '',
    seoCanonicalUrl: row.seo_canonical_url || '',
    seoOgImage: row.seo_og_image || '/images/day.webp',
    seoRobots: row.seo_robots || 'index, follow',
    seoGoogleVerification: row.seo_google_verification || '',
    installmentEnabled: row.installment_enabled === undefined ? true : !!row.installment_enabled,
    installmentFormula: FORMULAS_ALLOWED.includes(row.installment_formula) ? row.installment_formula : 'flat',
    installmentMonthlyRate: Number.isFinite(Number(row.installment_monthly_rate)) ? Number(row.installment_monthly_rate) : 2.5,
    installmentMinDownPct: Number.isFinite(Number(row.installment_min_down_pct)) ? Number(row.installment_min_down_pct) : 20,
    installmentMaxDownPct: Number.isFinite(Number(row.installment_max_down_pct)) ? Number(row.installment_max_down_pct) : 80,
    installmentDefaultDownPct: Number.isFinite(Number(row.installment_default_down_pct)) ? Number(row.installment_default_down_pct) : 30,
    installmentMonthsList: row.installment_months_list || '6,12,18,24',
    installmentFeePct: Number.isFinite(Number(row.installment_fee_pct)) ? Number(row.installment_fee_pct) : 0,
    installmentMinPrice: Number.isFinite(Number(row.installment_min_price)) ? Number(row.installment_min_price) : 0,
    installmentRounding: ROUNDING_ALLOWED.includes(Number(row.installment_rounding)) ? Number(row.installment_rounding) : 10000,
    installmentNote: row.installment_note || 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.'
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
  const canonical = cleanCanonicalUrl(b.seoCanonicalUrl, existing.seo_canonical_url || '');
  if (!canonical.ok) return res.status(400).json({ error: canonical.error });
  const ogImage = cleanOgImage(b.seoOgImage, existing.seo_og_image || '/images/day.webp');
  if (!ogImage.ok) return res.status(400).json({ error: ogImage.error });
  const gVerify = cleanGoogleVerification(b.seoGoogleVerification, existing.seo_google_verification || '');
  if (!gVerify.ok) return res.status(400).json({ error: gVerify.error });

  const monthsRes = cleanMonthsList(b.installmentMonthsList, existing.installment_months_list || '6,12,18,24');
  if (!monthsRes.ok) return res.status(400).json({ error: monthsRes.error });

  const minDown = cleanIntRange(b.installmentMinDownPct, existing.installment_min_down_pct ?? 20, 0, 90);
  const maxDown = cleanIntRange(b.installmentMaxDownPct, existing.installment_max_down_pct ?? 80, minDown, 95);
  const defaultDown = cleanIntRange(b.installmentDefaultDownPct, existing.installment_default_down_pct ?? 30, minDown, maxDown);

  db.prepare(`
    UPDATE site_settings SET
      site_name = @site_name, hero_badge = @hero_badge, hero_title_a = @hero_title_a,
      hero_title_b = @hero_title_b, hero_title_c = @hero_title_c, hero_text = @hero_text,
      hero_btn1 = @hero_btn1, hero_btn2 = @hero_btn2, phone = @phone, email = @email,
      address = @address, primary_color = @primary_color, accent_color = @accent_color,
      header_bg = @header_bg, card_radius = @card_radius, default_theme = @default_theme,
      show_brands = @show_brands, show_features = @show_features, show_stats = @show_stats,
      show_sell_button = @show_sell_button, show_hero_btn1 = @show_hero_btn1,
      show_in_stock_filter = @show_in_stock_filter,
      seo_title = @seo_title, seo_description = @seo_description, seo_keywords = @seo_keywords,
      seo_canonical_url = @seo_canonical_url, seo_og_image = @seo_og_image,
      seo_robots = @seo_robots, seo_google_verification = @seo_google_verification,
      installment_enabled = @installment_enabled,
      installment_formula = @installment_formula,
      installment_monthly_rate = @installment_monthly_rate,
      installment_min_down_pct = @installment_min_down_pct,
      installment_max_down_pct = @installment_max_down_pct,
      installment_default_down_pct = @installment_default_down_pct,
      installment_months_list = @installment_months_list,
      installment_fee_pct = @installment_fee_pct,
      installment_min_price = @installment_min_price,
      installment_rounding = @installment_rounding,
      installment_note = @installment_note,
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
    show_hero_btn1: b.showHeroBtn1 !== undefined ? (b.showHeroBtn1 ? 1 : 0) : existing.show_hero_btn1,
    show_in_stock_filter: b.showInStockFilter !== undefined ? (b.showInStockFilter ? 1 : 0) : existing.show_in_stock_filter,
    seo_title: cleanText(b.seoTitle, existing.seo_title || 'لپ تاپ خانه | فروشگاه تخصصی لپ‌تاپ', 120),
    seo_description: cleanText(b.seoDescription, existing.seo_description || '', 300),
    seo_keywords: cleanText(b.seoKeywords, existing.seo_keywords || '', 300),
    seo_canonical_url: canonical.value,
    seo_og_image: ogImage.value,
    seo_robots: cleanRobots(b.seoRobots, existing.seo_robots || 'index, follow'),
    seo_google_verification: gVerify.value,
    installment_enabled: b.installmentEnabled !== undefined ? (b.installmentEnabled ? 1 : 0) : (existing.installment_enabled ?? 1),
    installment_formula: cleanFormula(b.installmentFormula, existing.installment_formula || 'flat'),
    installment_monthly_rate: cleanPercent(b.installmentMonthlyRate, existing.installment_monthly_rate ?? 2.5, 0, 25, 2),
    installment_min_down_pct: minDown,
    installment_max_down_pct: maxDown,
    installment_default_down_pct: defaultDown,
    installment_months_list: monthsRes.value,
    installment_fee_pct: cleanPercent(b.installmentFeePct, existing.installment_fee_pct ?? 0, 0, 25, 2),
    installment_min_price: cleanIntRange(b.installmentMinPrice, existing.installment_min_price ?? 0, 0, 5000000000),
    installment_rounding: cleanRounding(b.installmentRounding, existing.installment_rounding ?? 10000),
    installment_note: cleanText(b.installmentNote, existing.installment_note || 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.', 240)
  });

  const row = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
  res.json(toClientShape(row));
});

module.exports = router;
