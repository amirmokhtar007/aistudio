// server/db.js
// راه‌اندازی دیتابیس SQLite با ماژول داخلی node:sqlite (سازگار با Node.js 22 بدون نیاز به کامپایل native)
// رابط سازگار با better-sqlite3 فراهم شده تا تمام routeها بدون تغییر کار کنند.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, 'data', 'store.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const rawDb = new DatabaseSync(DB_PATH);

function toPlain(row) {
  return row ? Object.assign({}, row) : undefined;
}

const db = {
  exec(sql) {
    return rawDb.exec(sql);
  },
  pragma(statement) {
    return rawDb.exec(`PRAGMA ${statement}`);
  },
  prepare(sql) {
    const stmt = rawDb.prepare(sql);
    return {
      get(...params) {
        return toPlain(stmt.get(...params));
      },
      all(...params) {
        return stmt.all(...params).map((r) => Object.assign({}, r));
      },
      run(...params) {
        const res = stmt.run(...params);
        return {
          lastInsertRowid: Number(res.lastInsertRowid),
          changes: Number(res.changes)
        };
      }
    };
  },
  transaction(fn) {
    return (...args) => {
      rawDb.exec('BEGIN');
      try {
        const result = fn(...args);
        rawDb.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          rawDb.exec('ROLLBACK');
        } catch (_) {
          // ignore rollback error if transaction already closed
        }
        throw err;
      }
    };
  }
};

db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name     TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  sku           TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL,
  brand         TEXT NOT NULL,
  category      TEXT NOT NULL,          -- gaming | work | ultrabook | student | engineering
  price         INTEGER NOT NULL DEFAULT 0,
  old_price     INTEGER NOT NULL DEFAULT 0,
  stock         INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'on',   -- on | off
  emoji         TEXT NOT NULL DEFAULT '💻',
  specs         TEXT NOT NULL DEFAULT '',
  cpu           TEXT NOT NULL DEFAULT '',
  gpu           TEXT NOT NULL DEFAULT '',
  ram_gb        INTEGER NOT NULL DEFAULT 0,
  storage_gb    INTEGER NOT NULL DEFAULT 0,
  display       TEXT NOT NULL DEFAULT '',
  weight_kg     REAL NOT NULL DEFAULT 0,
  dedicated_gpu INTEGER NOT NULL DEFAULT 0,
  description   TEXT NOT NULL DEFAULT '',
  rate          REAL NOT NULL DEFAULT 4.5,
  image         TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  email      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number   TEXT UNIQUE NOT NULL,
  customer_id    INTEGER NOT NULL REFERENCES customers(id),
  customer_name  TEXT,
  total_amount   INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'در حال بررسی',
  stock_deducted INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  INTEGER NOT NULL REFERENCES products(id),
  quantity    INTEGER NOT NULL DEFAULT 1,
  unit_price  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS site_settings (
  id               INTEGER PRIMARY KEY CHECK (id = 1),
  site_name        TEXT NOT NULL DEFAULT 'لپ تاپ خانه',
  hero_badge       TEXT NOT NULL DEFAULT 'جشنواره فروش ویژه تا ۲۵٪ تخفیف',
  hero_title_a     TEXT NOT NULL DEFAULT 'لپ‌تاپی انتخاب کن که',
  hero_title_b     TEXT NOT NULL DEFAULT 'با سبک زندگی‌ات',
  hero_title_c     TEXT NOT NULL DEFAULT 'هماهنگ باشد',
  hero_text        TEXT NOT NULL DEFAULT 'از لپ‌تاپ‌های قدرتمند گیمینگ تا اولترابوک‌های سبک و شیک؛ با ضمانت معتبر، ارسال سریع و امکان خرید اقساطی.',
  hero_btn1        TEXT NOT NULL DEFAULT 'مشاهده محصولات',
  hero_btn2        TEXT NOT NULL DEFAULT 'چرا ما؟',
  phone            TEXT NOT NULL DEFAULT '۰۲۱-۹۱۰۰۰۰۰۰',
  email            TEXT NOT NULL DEFAULT 'info@laptopkhaneh.ir',
  address          TEXT NOT NULL DEFAULT '',
  primary_color    TEXT NOT NULL DEFAULT '#12b76a',
  accent_color     TEXT NOT NULL DEFAULT '#2563eb',
  header_bg        TEXT NOT NULL DEFAULT '#ffffff',
  card_radius      INTEGER NOT NULL DEFAULT 22,
  default_theme    TEXT NOT NULL DEFAULT 'light',
  show_brands      INTEGER NOT NULL DEFAULT 1,
  show_features    INTEGER NOT NULL DEFAULT 1,
  show_stats       INTEGER NOT NULL DEFAULT 1,
  show_sell_button INTEGER NOT NULL DEFAULT 1,
  show_hero_btn1          INTEGER NOT NULL DEFAULT 1,
  show_in_stock_filter    INTEGER NOT NULL DEFAULT 0,
  seo_title               TEXT NOT NULL DEFAULT 'لپ تاپ خانه | فروشگاه تخصصی لپ‌تاپ',
  seo_description         TEXT NOT NULL DEFAULT 'فروشگاه تخصصی لپ‌تاپ خانه: بررسی، مقایسه و خرید لپ‌تاپ‌های گیمینگ، مهندسی، اداری، اولترابوک و دانشجویی با گارانتی معتبر و مشاوره تخصصی خرید.',
  seo_keywords            TEXT NOT NULL DEFAULT 'خرید لپ تاپ, فروشگاه لپ تاپ, لپ تاپ گیمینگ, لپ تاپ مهندسی, لپ تاپ دانشجویی',
  seo_canonical_url       TEXT NOT NULL DEFAULT '',
  seo_og_image            TEXT NOT NULL DEFAULT '/images/day.webp',
  seo_robots              TEXT NOT NULL DEFAULT 'index, follow',
  seo_google_verification TEXT NOT NULL DEFAULT '',
  installment_enabled          INTEGER NOT NULL DEFAULT 1,
  installment_formula          TEXT NOT NULL DEFAULT 'flat',
  installment_monthly_rate     REAL NOT NULL DEFAULT 2.5,
  installment_min_down_pct     INTEGER NOT NULL DEFAULT 20,
  installment_max_down_pct     INTEGER NOT NULL DEFAULT 80,
  installment_default_down_pct INTEGER NOT NULL DEFAULT 30,
  installment_months_list      TEXT NOT NULL DEFAULT '6,12,18,24',
  installment_fee_pct          REAL NOT NULL DEFAULT 0,
  installment_min_price        INTEGER NOT NULL DEFAULT 0,
  installment_rounding         INTEGER NOT NULL DEFAULT 10000,
  installment_note             TEXT NOT NULL DEFAULT 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.',
  updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// مهاجرت‌های سازگاری با نسخه‌های قبلی دیتابیس
const settingsCols = db.prepare('PRAGMA table_info(site_settings)').all().map((c) => c.name);
if (!settingsCols.includes('show_hero_btn1')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN show_hero_btn1 INTEGER NOT NULL DEFAULT 1');
}
if (!settingsCols.includes('show_in_stock_filter')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN show_in_stock_filter INTEGER NOT NULL DEFAULT 0');
}
if (!settingsCols.includes('seo_title')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_title TEXT NOT NULL DEFAULT 'لپ تاپ خانه | فروشگاه تخصصی لپ‌تاپ'");
}
if (!settingsCols.includes('seo_description')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_description TEXT NOT NULL DEFAULT 'فروشگاه تخصصی لپ‌تاپ خانه: بررسی، مقایسه و خرید لپ‌تاپ‌های گیمینگ، مهندسی، اداری، اولترابوک و دانشجویی با گارانتی معتبر و مشاوره تخصصی خرید.'");
}
if (!settingsCols.includes('seo_keywords')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_keywords TEXT NOT NULL DEFAULT 'خرید لپ تاپ, فروشگاه لپ تاپ, لپ تاپ گیمینگ, لپ تاپ مهندسی, لپ تاپ دانشجویی'");
}
if (!settingsCols.includes('seo_canonical_url')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_canonical_url TEXT NOT NULL DEFAULT ''");
}
if (!settingsCols.includes('seo_og_image')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_og_image TEXT NOT NULL DEFAULT '/images/day.webp'");
}
if (!settingsCols.includes('seo_robots')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_robots TEXT NOT NULL DEFAULT 'index, follow'");
}
if (!settingsCols.includes('seo_google_verification')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN seo_google_verification TEXT NOT NULL DEFAULT ''");
}
if (!settingsCols.includes('installment_enabled')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_enabled INTEGER NOT NULL DEFAULT 1');
}
if (!settingsCols.includes('installment_formula')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN installment_formula TEXT NOT NULL DEFAULT 'flat'");
}
if (!settingsCols.includes('installment_monthly_rate')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_monthly_rate REAL NOT NULL DEFAULT 2.5');
}
if (!settingsCols.includes('installment_min_down_pct')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_min_down_pct INTEGER NOT NULL DEFAULT 20');
}
if (!settingsCols.includes('installment_max_down_pct')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_max_down_pct INTEGER NOT NULL DEFAULT 80');
}
if (!settingsCols.includes('installment_default_down_pct')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_default_down_pct INTEGER NOT NULL DEFAULT 30');
}
if (!settingsCols.includes('installment_months_list')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN installment_months_list TEXT NOT NULL DEFAULT '6,12,18,24'");
}
if (!settingsCols.includes('installment_fee_pct')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_fee_pct REAL NOT NULL DEFAULT 0');
}
if (!settingsCols.includes('installment_min_price')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_min_price INTEGER NOT NULL DEFAULT 0');
}
if (!settingsCols.includes('installment_rounding')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN installment_rounding INTEGER NOT NULL DEFAULT 10000');
}
if (!settingsCols.includes('installment_note')) {
  db.exec("ALTER TABLE site_settings ADD COLUMN installment_note TEXT NOT NULL DEFAULT 'مبالغ محاسبه‌شده تقریبی است؛ برای نهایی‌کردن خرید اقساطی با پشتیبانی تماس بگیرید.'");
}
const prodCols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
if (!prodCols.includes('image')) db.exec("ALTER TABLE products ADD COLUMN image TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('cpu')) db.exec("ALTER TABLE products ADD COLUMN cpu TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('gpu')) db.exec("ALTER TABLE products ADD COLUMN gpu TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('ram_gb')) db.exec('ALTER TABLE products ADD COLUMN ram_gb INTEGER NOT NULL DEFAULT 0');
if (!prodCols.includes('storage_gb')) db.exec('ALTER TABLE products ADD COLUMN storage_gb INTEGER NOT NULL DEFAULT 0');
if (!prodCols.includes('display')) db.exec("ALTER TABLE products ADD COLUMN display TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('weight_kg')) db.exec('ALTER TABLE products ADD COLUMN weight_kg REAL NOT NULL DEFAULT 0');
if (!prodCols.includes('dedicated_gpu')) db.exec('ALTER TABLE products ADD COLUMN dedicated_gpu INTEGER NOT NULL DEFAULT 0');
if (!prodCols.includes('review_summary')) db.exec("ALTER TABLE products ADD COLUMN review_summary TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('pros')) db.exec("ALTER TABLE products ADD COLUMN pros TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('cons')) db.exec("ALTER TABLE products ADD COLUMN cons TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('video_url')) db.exec("ALTER TABLE products ADD COLUMN video_url TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('sku')) db.exec("ALTER TABLE products ADD COLUMN sku TEXT NOT NULL DEFAULT ''");

// ---------- جداول بخش همکاری و قیمت‌گذاری چندسطحی ----------
db.exec(`
CREATE TABLE IF NOT EXISTS partner_tiers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT UNIQUE NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS partners (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  store_name    TEXT NOT NULL,
  contact_name  TEXT NOT NULL,
  phone         TEXT UNIQUE NOT NULL,
  city          TEXT NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  tier_id       INTEGER REFERENCES partner_tiers(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected | suspended
  admin_note    TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_partner_prices (
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  tier_id    INTEGER NOT NULL REFERENCES partner_tiers(id) ON DELETE CASCADE,
  price      INTEGER NOT NULL,
  PRIMARY KEY (product_id, tier_id)
);
`);

const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
if (!orderCols.includes('order_type')) db.exec("ALTER TABLE orders ADD COLUMN order_type TEXT NOT NULL DEFAULT 'retail'");
if (!orderCols.includes('partner_id')) db.exec('ALTER TABLE orders ADD COLUMN partner_id INTEGER REFERENCES partners(id) ON DELETE SET NULL');
if (!orderCols.includes('partner_tier_name')) db.exec("ALTER TABLE orders ADD COLUMN partner_tier_name TEXT NOT NULL DEFAULT ''");

// ایجاد ۳ سطح همکاری پیش‌فرض فقط اگر جدول خالی باشد
const tierCount = db.prepare('SELECT COUNT(*) AS n FROM partner_tiers').get().n;
if (tierCount === 0) {
  const insTier = db.prepare('INSERT INTO partner_tiers (name, sort_order) VALUES (?, ?)');
  insTier.run('برنزی', 1);
  insTier.run('نقره‌ای', 2);
  insTier.run('طلایی', 3);
}

// پرکردن یک‌باره مشخصات فنی تفکیک‌شده برای محصولات نمونه قبلی
const SPEC_BACKFILL = [
  { name: 'MacBook Pro M3 Pro', cpu: 'Apple M3 Pro', gpu: 'Apple GPU (یکپارچه)', ram_gb: 18, storage_gb: 512, display: '14.2 اینچ Liquid Retina XDR', weight_kg: 1.6, dedicated_gpu: 0 },
  { name: 'ASUS ROG Strix G16', cpu: 'Intel Core i9', gpu: 'NVIDIA RTX 4070', ram_gb: 16, storage_gb: 512, display: '16 اینچ 165Hz', weight_kg: 2.5, dedicated_gpu: 1 },
  { name: 'Lenovo ThinkPad X1 Carbon', cpu: 'Intel Core Ultra 7', gpu: 'Intel Arc (یکپارچه)', ram_gb: 16, storage_gb: 512, display: '14 اینچ', weight_kg: 1.1, dedicated_gpu: 0 },
  { name: 'HP Victus 15', cpu: 'AMD Ryzen 7', gpu: 'NVIDIA RTX 4050', ram_gb: 16, storage_gb: 1024, display: '15.6 اینچ FHD', weight_kg: 2.3, dedicated_gpu: 1 },
  { name: 'MacBook Air M3', cpu: 'Apple M3', gpu: 'Apple GPU (یکپارچه)', ram_gb: 16, storage_gb: 256, display: '13.6 اینچ', weight_kg: 1.24, dedicated_gpu: 0 },
  { name: 'Dell Inspiron 3530', cpu: 'Intel Core i5 نسل ۱۳', gpu: 'Intel Iris Xe (یکپارچه)', ram_gb: 16, storage_gb: 512, display: '15.6 اینچ FHD', weight_kg: 1.66, dedicated_gpu: 0 },
  { name: 'MSI Creator Z16', cpu: 'Intel Core i7', gpu: 'NVIDIA RTX 4060', ram_gb: 32, storage_gb: 1024, display: '16 اینچ لمسی', weight_kg: 2.2, dedicated_gpu: 1 },
  { name: 'Acer Swift Go 14', cpu: 'Intel Core i5', gpu: 'Intel Iris Xe (یکپارچه)', ram_gb: 16, storage_gb: 512, display: '14 اینچ 2.5K', weight_kg: 1.25, dedicated_gpu: 0 }
];
const backfillStmt = db.prepare(`
  UPDATE products SET
    cpu = @cpu, gpu = @gpu, ram_gb = @ram_gb, storage_gb = @storage_gb,
    display = @display, weight_kg = @weight_kg, dedicated_gpu = @dedicated_gpu
  WHERE name = @name AND cpu = '' AND ram_gb = 0
`);
for (const item of SPEC_BACKFILL) {
  backfillStmt.run(item);
}

if (!orderCols.includes('customer_name')) db.exec('ALTER TABLE orders ADD COLUMN customer_name TEXT');
if (!orderCols.includes('stock_deducted')) db.exec('ALTER TABLE orders ADD COLUMN stock_deducted INTEGER NOT NULL DEFAULT 0');
if (!orderCols.includes('address')) db.exec("ALTER TABLE orders ADD COLUMN address TEXT NOT NULL DEFAULT ''");
if (!orderCols.includes('postal_code')) db.exec("ALTER TABLE orders ADD COLUMN postal_code TEXT NOT NULL DEFAULT ''");
if (!orderCols.includes('note')) db.exec("ALTER TABLE orders ADD COLUMN note TEXT NOT NULL DEFAULT ''");

const customerCols = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
if (!customerCols.includes('password_hash')) db.exec('ALTER TABLE customers ADD COLUMN password_hash TEXT');

const orderItemCols = db.prepare('PRAGMA table_info(order_items)').all().map((c) => c.name);
if (!orderItemCols.includes('variant_id')) db.exec('ALTER TABLE order_items ADD COLUMN variant_id INTEGER');
if (!orderItemCols.includes('variant_label')) db.exec("ALTER TABLE order_items ADD COLUMN variant_label TEXT NOT NULL DEFAULT ''");

db.exec(`
CREATE TABLE IF NOT EXISTS product_variants (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  ram_gb      INTEGER NOT NULL DEFAULT 0,
  storage_gb  INTEGER NOT NULL DEFAULT 0,
  label       TEXT NOT NULL DEFAULT '',
  price_delta INTEGER NOT NULL DEFAULT 0,
  stock       INTEGER NOT NULL DEFAULT 0,
  is_default  INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
`);

// افزودن یک‌باره کانفیگ‌های نمونه رم و SSD برای محصولات اولیه (فقط وقتی جدول خالی است)
const variantCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM product_variants').get();
if (variantCountRow && variantCountRow.cnt === 0) {
  const VARIANT_SEEDS = {
    'MacBook Pro M3 Pro': [
      { ram_gb: 18, storage_gb: 512, label: '', price_delta: 0, stock: 5, is_default: 1 },
      { ram_gb: 18, storage_gb: 1024, label: '', price_delta: 12000000, stock: 3, is_default: 0 },
      { ram_gb: 36, storage_gb: 1024, label: '', price_delta: 24000000, stock: 2, is_default: 0 }
    ],
    'ASUS ROG Strix G16': [
      { ram_gb: 16, storage_gb: 512, label: '', price_delta: 0, stock: 4, is_default: 1 },
      { ram_gb: 16, storage_gb: 1024, label: '', price_delta: 4500000, stock: 4, is_default: 0 },
      { ram_gb: 32, storage_gb: 1024, label: '', price_delta: 11500000, stock: 2, is_default: 0 }
    ],
    'Lenovo ThinkPad X1 Carbon': [
      { ram_gb: 16, storage_gb: 512, label: '', price_delta: 0, stock: 5, is_default: 1 },
      { ram_gb: 32, storage_gb: 1024, label: '', price_delta: 9500000, stock: 3, is_default: 0 }
    ],
    'HP Victus 15': [
      { ram_gb: 16, storage_gb: 1024, label: '', price_delta: 0, stock: 6, is_default: 1 },
      { ram_gb: 32, storage_gb: 1024, label: '', price_delta: 5500000, stock: 3, is_default: 0 }
    ],
    'MacBook Air M3': [
      { ram_gb: 16, storage_gb: 256, label: '', price_delta: 0, stock: 6, is_default: 1 },
      { ram_gb: 16, storage_gb: 512, label: '', price_delta: 8500000, stock: 4, is_default: 0 },
      { ram_gb: 24, storage_gb: 512, label: '', price_delta: 16500000, stock: 2, is_default: 0 }
    ],
    'Dell Inspiron 3530': [
      { ram_gb: 16, storage_gb: 512, label: '', price_delta: 0, stock: 7, is_default: 1 },
      { ram_gb: 16, storage_gb: 1024, label: '', price_delta: 3800000, stock: 4, is_default: 0 }
    ],
    'MSI Creator Z16': [
      { ram_gb: 32, storage_gb: 1024, label: '', price_delta: 0, stock: 4, is_default: 1 },
      { ram_gb: 64, storage_gb: 2048, label: '', price_delta: 18000000, stock: 2, is_default: 0 }
    ],
    'Acer Swift Go 14': [
      { ram_gb: 16, storage_gb: 512, label: '', price_delta: 0, stock: 6, is_default: 1 },
      { ram_gb: 16, storage_gb: 1024, label: '', price_delta: 4200000, stock: 4, is_default: 0 }
    ]
  };
  const findProd = db.prepare('SELECT id FROM products WHERE name = ? LIMIT 1');
  const insVar = db.prepare(`
    INSERT INTO product_variants (product_id, ram_gb, storage_gb, label, price_delta, stock, is_default, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const [name, list] of Object.entries(VARIANT_SEEDS)) {
    const prod = findProd.get(name);
    if (!prod) continue;
    list.forEach((v, idx) => {
      insVar.run(prod.id, v.ram_gb, v.storage_gb, v.label, v.price_delta, v.stock, v.is_default, idx);
    });
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON reviews(product_id, status);

CREATE TABLE IF NOT EXISTS product_questions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL DEFAULT '',
  answered_by TEXT NOT NULL DEFAULT '',
  answered_at TEXT,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_questions_product_status ON product_questions(product_id, status);
`);

// افزودن یک‌باره پرسش و پاسخ‌های فنی نمونه برای محصولات اولیه
const questionCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM product_questions').get();
if (questionCountRow && questionCountRow.cnt === 0) {
  const QA_SEEDS = {
    'MacBook Pro M3 Pro': [
      { author_name: 'حسین رضایی', question: 'آیا رم و حافظه SSD این مدل بعد از خرید قابل ارتقا هستند؟', answer: 'خیر، در مک‌بوک‌های سری M حافظه رم (Unified Memory) و SSD روی برد اصلی لحیم شده‌اند؛ بنابراین اگر قصد استفاده طولانی‌مدت دارید، از همین صفحه کانفیگ با رم یا حافظه بالاتر را انتخاب کنید.' },
      { author_name: 'نگار کریمی', question: 'آیا امکان شارژ لپ‌تاپ از طریق پورت USB-C (تایپ‌سی) هم وجود دارد؟', answer: 'بله، علاوه بر درگاه MagSafe 3، هر سه پورت Thunderbolt 4 (USB-C) این دستگاه از شارژ با استاندارد Power Delivery پشتیبانی می‌کنند.' }
    ],
    'ASUS ROG Strix G16': [
      { author_name: 'امیرمحمد کاظمی', question: 'این مدل چند اسلات رم و حافظه SSD دارد و تا چه ظرفیتی ارتقا پیدا می‌کند؟', answer: 'دارای دو اسلات رم DDR5 قابل ارتقا (تا ۶۴ گیگابایت) و دو اسلات M.2 NVMe PCIe 4.0 برای اضافه کردن SSD دوم بدون نیاز به تعویض حافظه اصلی است.' },
      { author_name: 'سارا محمدی', question: 'آیا از شارژ با پورت تایپ‌سی برای حمل در دانشگاه پشتیبانی می‌کند؟', answer: 'بله، پورت USB-C این مدل از شارژ تا ۱۰۰ وات (PD) پشتیبانی می‌کند و برای کارهای روزمره و سبک نیازی به حمل آداپتور سنگین نیست.' }
    ],
    'Lenovo ThinkPad X1 Carbon': [
      { author_name: 'مهدی نادری', question: 'کیبورد این دستگاه نور پس‌زمینه دارد و مقاومت بدنه آن چطور است؟', answer: 'بله، کیبورد دارای نور پس‌زمینه دوحالته است و بدنه فیبر کربن آن گواهی استاندارد نظامی MIL-STD-810H در برابر ضربه، رطوبت و تغییر دما دارد.' },
      { author_name: 'فرزانه توسلی', question: 'آیا حافظه SSD آن قابل ارتقاست؟', answer: 'بله، SSD از نوع M.2 2280 PCIe 4.0 است و قابل ارتقا تا ۲ ترابایت خواهد بود؛ اما رم به‌صورت آنبورد طراحی شده است.' }
    ],
    'HP Victus 15': [
      { author_name: 'پویا شریفی', question: 'آیا در بازی‌های سنگین سیستم خنک‌کننده عملکرد قابل قبولی دارد؟', answer: 'بله، سیستم خنک‌کننده دو‌فنه با خروجی هوای عریض پشت دستگاه دمای GPU را در بازی‌های روز کنترل می‌کند؛ برای طولانی‌ترین ساعات گیمینگ استفاده از کول‌پد نیز کمک‌کننده است.' },
      { author_name: 'آرش موسوی', question: 'رم این مدل قابل ارتقا به ۳۲ گیگابایت است؟', answer: 'بله، دو اسلات رم DDR4/DDR5 قابل دسترس دارد و به‌راحتی می‌توان آن را به ۳۲ گیگابایت ارتقا داد.' }
    ],
    'MacBook Air M3': [
      { author_name: 'رها امینی', question: 'برای برنامه‌نویسی و طراحی سبک، نبود فن در این مدل مشکل ایجاد نمی‌کند؟', answer: 'برای برنامه‌نویسی، وب‌گردی، کارهای اداری و ادیت عکس بدون هیچ صدایی و با شارژدهی طولانی عالی عمل می‌کند. تنها در رندرهای پیوسته طولانی ممکن است کمی کاهش فرکانس مشاهده شود.' },
      { author_name: 'علی جلالی', question: 'آیا دو مانیتور هم‌زمان به آن وصل می‌شود؟', answer: 'بله، در نسل M3 هنگام بسته بودن درب لپ‌تاپ می‌توان دو نمایشگر اکسترنال را به‌صورت هم‌زمان متصل کرد.' }
    ],
    'Dell Inspiron 3530': [
      { author_name: 'نازنین رحیمی', question: 'آیا این لپ‌تاپ برای حسابداری و نرم‌افزارهای آفیس مناسب است؟', answer: 'بله، نمایشگر ۱۵.۶ اینچی با بخش نامپد کامل روی کیبورد، این مدل را برای کارهای اداری، حسابداری و دانشجویی بسیار کاربردی می‌کند.' }
    ],
    'MSI Creator Z16': [
      { author_name: 'کیان مرادی', question: 'دقت رنگ نمایشگر برای طراحی گرافیک و تدوین حرفه‌ای چقدر است؟', answer: 'نمایشگر لمسی با پوشش حدود ۱۰۰ درصد فضای رنگی DCI-P3 و کالیبراسیون کارخانه‌ای، دقت رنگ مناسبی برای تدوین ویدئو و طراحی گرافیک ارائه می‌دهد.' }
    ],
    'Acer Swift Go 14': [
      { author_name: 'الهام احمدی', question: 'پورت‌های خروجی تصویر و شارژ تایپ‌سی دارد؟', answer: 'بله، مجهز به پورت HDMI و دو پورت USB-C با پشتیبانی از انتقال تصویر و شارژ سریع (Power Delivery) است.' }
    ]
  };
  const findProdQ = db.prepare('SELECT id FROM products WHERE name = ? LIMIT 1');
  const insQ = db.prepare(`
    INSERT INTO product_questions (product_id, author_name, question, answer, answered_by, answered_at, status)
    VALUES (?, ?, ?, ?, 'تیم فنی فروشگاه', datetime('now'), 'approved')
  `);
  for (const [name, list] of Object.entries(QA_SEEDS)) {
    const prod = findProdQ.get(name);
    if (!prod) continue;
    for (const q of list) {
      insQ.run(prod.id, q.author_name, q.question, q.answer);
    }
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS product_images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  caption    TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);
`);

// افزودن یک‌باره تصاویر چندزاویه واقعی و بررسی کوتاه تخصصی برای محصولات نمونه
const imgCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM product_images').get();
if (imgCountRow && imgCountRow.cnt === 0) {
  const DEFAULT_ANGLES = [
    { url: '/images/gallery/keyboard.webp', caption: 'کیبورد و تاچ‌پد' },
    { url: '/images/gallery/ports.webp', caption: 'پورت‌ها و اتصالات' },
    { url: '/images/gallery/profile.webp', caption: 'ضخامت و بدنه' },
    { url: '/images/gallery/adapter.webp', caption: 'شارژر و اقلام همراه' }
  ];
  const allProds = db.prepare('SELECT id FROM products ORDER BY id ASC').all();
  const insImg = db.prepare('INSERT INTO product_images (product_id, url, caption, sort_order) VALUES (?, ?, ?, ?)');
  for (const prod of allProds) {
    DEFAULT_ANGLES.forEach((ang, idx) => {
      insImg.run(prod.id, ang.url, ang.caption, idx);
    });
  }
}

const REVIEW_SEEDS = {
  'MacBook Pro M3 Pro': {
    summary: 'انتخابی بی‌رقیب برای برنامه‌نویسان، تدوین‌گران و طراحان حرفه‌ای که به نمایشگر دقیق، صدای بلندگو عالی و شارژدهی تمام‌روزه در بدنه تمام‌آلومینیومی نیاز دارند.',
    pros: 'نمایشگر Liquid Retina XDR فوق‌العاده دقیق\nشارژدهی بسیار بالا حتی در کارهای سنگین\nکیفیت ساخت بدنه، کیبورد و ترک‌پد بی‌رقیب\nعملکرد بی‌صدا و مدیریت حرارتی عالی',
    cons: 'عدم امکان ارتقای رم و SSD بعد از خرید\nقیمت بالا نسبت به رقبا'
  },
  'ASUS ROG Strix G16': {
    summary: 'لپ‌تاپ گیمینگ قدرتمند با کارت گرافیک RTX 4070 و نمایشگر سریع ۱۶۵ هرتزی که از پس بازی‌های سنگین روز و رندرینگ سه‌بعدی به‌راحتی برمی‌آید.',
    pros: 'قدرت پردازشی و گرافیکی بسیار بالا\nدو اسلات رم و دو اسلات SSD قابل ارتقا\nسیستم خنک‌کننده کم‌صدا در استفاده روزمره\nنمایشگر ۱۶ اینچی روان با نرخ نوسازی ۱۶۵ هرتز',
    cons: 'وزن نسبتاً زیاد برای حمل روزانه\nابعاد بزرگ آداپتور اصلی'
  },
  'Lenovo ThinkPad X1 Carbon': {
    summary: 'سبک‌ترین و مطمئن‌ترین اولترابوک کاری برای مدیران و کاربران پرتحرک؛ کیبورد استاندارد ThinkPad و بدنه فیبرکربنی با وزن تنها ۱.۱ کیلوگرم.',
    pros: 'وزن بسیار سبک ۱.۱ کیلوگرمی و دوام بدنه نظامی\nبهترین تجربه تایپ روی کیبورد لپ‌تاپ\nمجموعه پورت‌های کامل بدون نیاز به تبدیل\nشارژدهی مناسب برای سفرهای کاری',
    cons: 'رم غیرقابل ارتقا (آنبورد)\nنامناسب برای بازی‌های سنگین و رندر سه‌بعدی'
  },
  'HP Victus 15': {
    summary: 'یکی از خوش‌قیمت‌ترین گزینه‌ها برای ورود به دنیای گیمینگ و مهندسی؛ ترکیب متوازن پردازنده Ryzen 7، گرافیک RTX 4050 و حافظه ۱ ترابایت SSD.',
    pros: 'ارزش خرید بالا در بازه میان‌رده\nطراحی ساده و مناسب محیط کار و دانشگاه\nامکان ارتقای رم و حافظه SSD\nوجود نامپد کامل روی کیبورد',
    cons: 'بدنه پلاستیکی با انعطاف جزئی در درب نمایشگر\nدقت رنگ نمایشگر متوسط برای کار حرفه‌ای چاپ'
  },
  'MacBook Air M3': {
    summary: 'لپ‌تاپ باریک، بی‌صدا و فوق‌العاده سبک برای دانشجویان، برنامه‌نویسان وب و کارهای اداری روزمره با شارژدهی خیره‌کننده.',
    pros: 'طراحی بدون فن و کاملاً بی‌صدا\nوزن ۱.۲۴ کیلوگرمی و حمل بسیار آسان\nشارژدهی طولانی برای یک روز کاری کامل\nعملکرد سریع در کارهای روزمره و چندوظیفگی',
    cons: 'فقط دو پورت Thunderbolt در یک سمت\nمناسب نبودن برای رندرهای طولانی مداوم'
  },
  'Dell Inspiron 3530': {
    summary: 'گزینه‌ای اقتصادی، ساده و کارآمد برای حسابداری، امور اداری و دانشجویی با صفحه‌نمایش بزرگ ۱۵.۶ اینچی و کیبورد کامل.',
    pros: 'قیمت اقتصادی و مناسب بودجه دانشجویی\nکیبورد بزرگ دارای بخش نامپد مجزا\nامکان ارتقای رم و حافظه در آینده',
    cons: 'کارت گرافیک یکپارچه و نامناسب برای بازی سنگین\nبدنه پلاستیکی ساده'
  },
  'MSI Creator Z16': {
    summary: 'لپ‌تاپ تخصصی تولید محتوا و طراحی گرافیک با نمایشگر لمسی باکیفیت و گرافیک مجزای RTX 4060 در بدنه‌ای شکیل و خوش‌دست.',
    pros: 'نمایشگر لمسی با دقت رنگ عالی برای تدوین\nرم ۳۲ گیگابایتی آماده برای پروژه‌های سنگین\nطراحی باریک و حرفه‌ای نسبت به سخت‌افزار',
    cons: 'گرم شدن بدنه تحت بار پردازشی کامل\nوزن حدود ۲.۲ کیلوگرمی'
  },
  'Acer Swift Go 14': {
    summary: 'اولترابوک خوش‌قیمت با نمایشگر شفاف 2.5K و وزن تنها ۱.۲۵ کیلوگرم؛ انتخابی عالی برای دانشجویان و کارهای روزانه خارج از خانه.',
    pros: 'نمایشگر بسیار شفاف با وضوح 2.5K\nوزن سبک و مناسب حمل در کوله‌پشتی\nمجهز به شارژ سریع USB-C و پورت HDMI کامل',
    cons: 'حافظه رم لحیم‌شده روی برد\nقدرت محدود در نرم‌افزارهای گرافیکی سنگین'
  }
};
const updRevSeed = db.prepare("UPDATE products SET review_summary = ?, pros = ?, cons = ? WHERE name = ? AND review_summary = ''");
for (const [name, data] of Object.entries(REVIEW_SEEDS)) {
  updRevSeed.run(data.summary, data.pros, data.cons, name);
}

// بخش راهنمای خرید و مقالات مقایسه‌ای (وبلاگ تخصصی)
db.exec(`
CREATE TABLE IF NOT EXISTS articles (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  slug          TEXT NOT NULL UNIQUE,
  title         TEXT NOT NULL,
  excerpt       TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT 'guide',
  cover_image   TEXT NOT NULL DEFAULT '',
  content       TEXT NOT NULL DEFAULT '',
  product_ids   TEXT NOT NULL DEFAULT '[]',
  read_time_min INTEGER NOT NULL DEFAULT 5,
  status        TEXT NOT NULL DEFAULT 'published',
  author_name   TEXT NOT NULL DEFAULT 'تحریریه لپ تاپ خانه',
  published_at  TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status, published_at);
`);

const artCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM articles').get();
if (artCountRow && artCountRow.cnt === 0) {
  const findProdId = (name) => {
    const r = db.prepare('SELECT id FROM products WHERE name = ?').get(name);
    return r ? r.id : null;
  };
  const ARTICLE_SEEDS = [
    {
      slug: 'best-student-laptop-under-40m',
      title: 'بهترین لپ‌تاپ دانشجویی تا ۴۰ میلیون تومان',
      excerpt: 'مقایسه کاربردی مدل‌های سبک، کم‌صدا و خوش‌قیمت با رم ۱۶ گیگابایت و حافظه SSD که برای کلاس، تحقیق، کدنویسی سبک و کار روزانه مناسب هستند.',
      category: 'student',
      cover_image: '/images/rooms/student-day.webp',
      read_time_min: 5,
      author_name: 'تحریریه لپ تاپ خانه',
      product_names: ['Acer Swift Go 14', 'Dell Inspiron 3530', 'MacBook Air M3'],
      content: `انتخاب لپ‌تاپ دانشجویی تا سقف ۴۰ میلیون تومان نیاز به تعادل میان وزن، شارژدهی، کیفیت نمایشگر و سرعت حافظه دارد. در این بازه قیمتی نباید دنبال کارت گرافیک گیمینگ سنگین باشید؛ در عوض رم ۱۶ گیگابایتی و حافظه SSD سریع بیشترین تاثیر را روی روانی کار روزانه دارند.

## معیارهای کلیدی برای انتخاب لپ‌تاپ دانشجویی
- وزن زیر ۱.۸ کیلوگرم برای حمل آسان در کوله‌پشتی و کلاس‌های طولانی
- رم حداقل ۱۶ گیگابایت تا هنگام باز کردن ده‌ها تب مرورگر و نرم‌افزارهای آفیس کند نشود
- حافظه SSD با ظرفیت ۵۱۲ گیگابایت برای بوت سریع و نگهداری جزوه‌ها و پروژه‌ها
- شارژدهی مناسب و امکان شارژ با پاوربانک یا آداپتور تایپ‌سی در صورت نیاز

## مقایسه سریع انتخاب‌های زیر ۴۰ میلیون
اگر نمایشگر شفاف 2.5K و وزن بسیار سبک ۱.۲۵ کیلوگرمی اولویت اول شماست، Acer Swift Go 14 یکی از بهترین گزینه‌های بازار در این بودجه است. در مقابل، اگر به صفحه‌نمایش بزرگ‌تر ۱۵.۶ اینچی، نامپد کامل برای کارهای حسابداری و قابلیت ارتقای رم و SSD در آینده نیاز دارید، Dell Inspiron 3530 انتخاب منطقی‌تری است.

## اگر کمی بودجه بیشتری دارید
اگر بتوانید بودجه را افزایش دهید، MacBook Air M3 با طراحی بدون فن، بدنه تمام‌آلومینیومی و شارژدهی بسیار طولانی تا چند سال بدون افت سرعت همراه شما خواهد بود. برای مقایسه دقیق‌تر قیمت و مشخصات، کارت‌های معرفی‌شده در پایین همین صفحه را بررسی کنید.`
    },
    {
      slug: 'gaming-rtx-4050-vs-4070-guide',
      title: 'مقایسه لپ‌تاپ گیمینگ RTX 4050 و RTX 4070؛ کدام به‌صرفه‌تر است؟',
      excerpt: 'تفاوت واقعی فریم‌ریت، توان خنک‌کنندگی، نمایشگر و ارزش خرید میان لپ‌تاپ‌های گیمینگ اقتصادی و رده‌بالا با گرافیک سری RTX 40.',
      category: 'comparison',
      cover_image: '/images/rooms/gaming-day.webp',
      read_time_min: 6,
      author_name: 'تیم بررسی سخت‌افزار',
      product_names: ['HP Victus 15', 'ASUS ROG Strix G16', 'MSI Creator Z16'],
      content: `وقتی صحبت از خرید لپ‌تاپ گیمینگ یا سیستم مناسب تدوین و رندرینگ سه‌بعدی می‌شود، یکی از پرتکرارترین سوالات خریداران این است که آیا پرداخت هزینه بیشتر برای RTX 4070 نسبت به RTX 4050 ارزش دارد یا خیر.

## تفاوت RTX 4050 و RTX 4070 در عمل
- گرافیک RTX 4050 برای بازی در وضوح Full HD با تنظیمات متوسط تا بالا و کارهای مهندسی سبک کاملاً پاسخگو است.
- گرافیک RTX 4070 جهش محسوسی در بازی‌های سنگین روز، نرخ فریم ۱۶۵ هرتزی و رندرهای طولانی سه‌بعدی ایجاد می‌کند.
- گرافیک RTX 4060 به‌عنوان گزینه میانی، توازن بسیار خوبی میان قیمت، دما و عملکرد برای تولید محتوا ارائه می‌دهد.

## کدام مدل برای چه خریداری مناسب‌تر است؟
اگر بودجه شما محدودتر است و یک دستگاه ساده برای کلاس و بازی‌های محبوب روز می‌خواهید، HP Victus 15 با گرافیک RTX 4050 و ۱ ترابایت SSD ارزش خرید بالایی دارد. اما اگر به‌دنبال بالاترین نرخ فریم، خنک‌کننده قوی‌تر و نمایشگر ۱۶ اینچی ۱۶۵ هرتزی هستید، ASUS ROG Strix G16 انتخاب حرفه‌ای‌تری است.

## نکته مهم پیش از نهایی‌کردن خرید
لپ‌تاپ‌های گیمینگ معمولاً آداپتور سنگین‌تری دارند و عمر باتری آن‌ها در حالت بدون شارژ کوتاه‌تر است. اگر دقت رنگ نمایشگر و ۳۲ گیگابایت رم برای تدوین و طراحی نیز برایتان اهمیت دارد، MSI Creator Z16 با RTX 4060 می‌تواند گزینه متوازن‌تری باشد.`
    },
    {
      slug: 'programming-engineering-laptop-guide',
      title: 'راهنمای خرید لپ‌تاپ برنامه‌نویسی و مهندسی؛ چه رم و پردازنده‌ای لازم است؟',
      excerpt: 'معرفی دقیق حداقل سخت‌افزار مورد نیاز برای برنامه‌نویسی وب، موبایل، هوش مصنوعی، اتوکد و تدوین به همراه مدل‌های پیشنهادی.',
      category: 'engineering',
      cover_image: '/images/rooms/eng-day.webp',
      read_time_min: 7,
      author_name: 'تیم فنی لپ تاپ خانه',
      product_names: ['MacBook Pro M3 Pro', 'MSI Creator Z16', 'Lenovo ThinkPad X1 Carbon'],
      content: `خرید لپ‌تاپ برای برنامه‌نویسی یا رشته‌های مهندسی با یک خرید عمومی تفاوت زیادی دارد. زمان کامپایل پروژه‌ها، اجرای هم‌زمان داکر و شبیه‌سازها و کیفیت کیبورد، مستقیماً روی بهره‌وری روزانه شما اثر می‌گذارند.

## رم و پردازنده پیشنهادی بر اساس شاخه کاری
- برنامه‌نویسی وب و بک‌اند: حداقل ۱۶ گیگابایت رم و پردازنده چند‌هسته‌ای جدید با SSD پرسرعت
- توسعه اپلیکیشن iOS و طراحی رابط کاربری: پردازنده‌های سری Apple M3 Pro با نمایشگر دقیق و شارژدهی بالا
- مهندسی معماری، مکانیک و رندر سه‌بعدی: حداقل ۳۲ گیگابایت رم و کارت گرافیک مجزای RTX 4060 یا بالاتر
- کار در حال حرکت و جلسات کاری: اولترابوک‌های مقاوم با کیبورد استاندارد و وزن نزدیک به ۱ کیلوگرم

## پیشنهادهای عملی از موجودی فروشگاه
برای برنامه‌نویسان حرفه‌ای و تدوین‌گران، MacBook Pro M3 Pro ترکیبی کم‌رقیب از نمایشگر دقیق، پردازنده قدرتمند و شارژدهی تمام‌روزه است. اگر با نرم‌افزارهای ویندوزی گرافیک‌محور کار می‌کنید، MSI Creator Z16 با ۳۲ گیگابایت رم و گرافیک مجزای RTX 4060 خیال شما را برای سال‌ها راحت می‌کند.

## کیبورد و ارگونومی را فراموش نکنید
اگر ساعت‌های طولانی کد می‌نویسید یا گزارش فنی آماده می‌کنید، کیفیت تایپ کیبورد و وزن دستگاه در حمل روزانه به اندازه قدرت پردازنده اهمیت دارد. در این بخش Lenovo ThinkPad X1 Carbon همچنان استاندارد طلایی بازار محسوب می‌شود.`
    },
    {
      slug: 'ultrabook-vs-business-laptop-guide',
      title: 'اولترابوک سبک یا لپ‌تاپ اداری کلاسیک؟ مقایسه کاربردی برای کار روزمره',
      excerpt: 'بررسی تفاوت وزن، پورت‌ها، کیفیت تایپ، شارژدهی و دوام بدنه میان اولترابوک‌های مدرن و لپ‌تاپ‌های بیزینسی.',
      category: 'guide',
      cover_image: '/images/rooms/office-day.webp',
      read_time_min: 4,
      author_name: 'تحریریه لپ تاپ خانه',
      product_names: ['MacBook Air M3', 'Lenovo ThinkPad X1 Carbon', 'Acer Swift Go 14'],
      content: `بسیاری از کاربران اداری و مدیران هنگام خرید لپ‌تاپ بین دو دسته اولترابوک مدرن و لپ‌تاپ اداری کلاسیک مردد می‌شوند. هر دو دسته برای حمل‌ونقل و کار روزمره ساخته شده‌اند اما فلسفه طراحی متفاوتی دارند.

## مزیت‌های اولترابوک سبک
- طراحی بسیار باریک، بی‌صدا و جذاب برای جلسات و کافه
- وزن حدود ۱.۲ کیلوگرم و شارژدهی طولانی در سفرهای کاری
- نمایشگرهای باکیفیت و روشن با حاشیه‌های کم

## مزیت‌های لپ‌تاپ بیزینسی کلاسیک
- مجموعه کامل پورت‌ها بدون نیاز همیشگی به تبدیل USB-C
- مقاومت بدنه در برابر ضربه‌های روزمره و استانداردهای دوام بالاتر
- کیبورد عمیق و راحت برای تایپ‌های طولانی روزانه

## جمع‌بندی و انتخاب سریع
اگر در اکوسیستم اپل هستید یا سکوت کامل و باتری طولانی برایتان اولویت دارد، MacBook Air M3 گزینه اول شماست. اگر پورت کامل و کیبورد فوق‌العاده برای کارهای مدیریتی می‌خواهید، Lenovo ThinkPad X1 Carbon انتخاب مطمئن‌تری است. برای بودجه اقتصادی‌تر با نمایشگر شفاف نیز Acer Swift Go 14 ارزش خرید چشمگیری دارد.`
    }
  ];

  const insArt = db.prepare(`
    INSERT INTO articles (slug, title, excerpt, category, cover_image, content, product_ids, read_time_min, status, author_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)
  `);
  for (const a of ARTICLE_SEEDS) {
    const pids = a.product_names.map(findProdId).filter(Boolean);
    insArt.run(a.slug, a.title, a.excerpt, a.category, a.cover_image, a.content, JSON.stringify(pids), a.read_time_min, a.author_name);
  }
}

// اطمینان از وجود دقیقاً یک ردیف تنظیمات (id=1)
const settingsRow = db.prepare('SELECT id FROM site_settings WHERE id = 1').get();
if (!settingsRow) {
  db.prepare('INSERT INTO site_settings (id) VALUES (1)').run();
}

// ثبت تغییرات WAL روی فایل اصلی دیتابیس هنگام توقف سرور
function closeSafely() {
  try {
    rawDb.exec('PRAGMA wal_checkpoint(PASSIVE)');
    rawDb.close();
  } catch (_) {}
}
process.once('SIGINT', () => { closeSafely(); process.exit(0); });
process.once('SIGTERM', () => { closeSafely(); process.exit(0); });

module.exports = db;
