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
const prodCols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
if (!prodCols.includes('image')) db.exec("ALTER TABLE products ADD COLUMN image TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('cpu')) db.exec("ALTER TABLE products ADD COLUMN cpu TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('gpu')) db.exec("ALTER TABLE products ADD COLUMN gpu TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('ram_gb')) db.exec('ALTER TABLE products ADD COLUMN ram_gb INTEGER NOT NULL DEFAULT 0');
if (!prodCols.includes('storage_gb')) db.exec('ALTER TABLE products ADD COLUMN storage_gb INTEGER NOT NULL DEFAULT 0');
if (!prodCols.includes('display')) db.exec("ALTER TABLE products ADD COLUMN display TEXT NOT NULL DEFAULT ''");
if (!prodCols.includes('weight_kg')) db.exec('ALTER TABLE products ADD COLUMN weight_kg REAL NOT NULL DEFAULT 0');
if (!prodCols.includes('dedicated_gpu')) db.exec('ALTER TABLE products ADD COLUMN dedicated_gpu INTEGER NOT NULL DEFAULT 0');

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

const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
if (!orderCols.includes('customer_name')) db.exec('ALTER TABLE orders ADD COLUMN customer_name TEXT');
if (!orderCols.includes('stock_deducted')) db.exec('ALTER TABLE orders ADD COLUMN stock_deducted INTEGER NOT NULL DEFAULT 0');
if (!orderCols.includes('address')) db.exec("ALTER TABLE orders ADD COLUMN address TEXT NOT NULL DEFAULT ''");
if (!orderCols.includes('postal_code')) db.exec("ALTER TABLE orders ADD COLUMN postal_code TEXT NOT NULL DEFAULT ''");
if (!orderCols.includes('note')) db.exec("ALTER TABLE orders ADD COLUMN note TEXT NOT NULL DEFAULT ''");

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
`);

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
