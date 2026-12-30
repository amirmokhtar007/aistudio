// server/db.js
// راه‌اندازی دیتابیس SQLite با ماژول داخلی node:sqlite (سازگار با Node.js 22 بدون نیاز به کامپایل native)
// رابط سازگار با better-sqlite3 فراهم شده تا تمام routeها بدون تغییر کار کنند.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'data', 'store.db');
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
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  brand       TEXT NOT NULL,
  category    TEXT NOT NULL,          -- gaming | work | ultrabook | student | engineering
  price       INTEGER NOT NULL DEFAULT 0,
  old_price   INTEGER NOT NULL DEFAULT 0,
  stock       INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'on',   -- on | off
  emoji       TEXT NOT NULL DEFAULT '💻',
  specs       TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  rate        REAL NOT NULL DEFAULT 4.5,
  image       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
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
  show_hero_btn1   INTEGER NOT NULL DEFAULT 1,
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// مهاجرت‌های سازگاری با نسخه‌های قبلی دیتابیس
if (!db.prepare('PRAGMA table_info(site_settings)').all().some((c) => c.name === 'show_hero_btn1')) {
  db.exec('ALTER TABLE site_settings ADD COLUMN show_hero_btn1 INTEGER NOT NULL DEFAULT 1');
}
if (!db.prepare('PRAGMA table_info(products)').all().some((c) => c.name === 'image')) {
  db.exec("ALTER TABLE products ADD COLUMN image TEXT NOT NULL DEFAULT ''");
}
const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
if (!orderCols.includes('customer_name')) db.exec('ALTER TABLE orders ADD COLUMN customer_name TEXT');
if (!orderCols.includes('stock_deducted')) db.exec('ALTER TABLE orders ADD COLUMN stock_deducted INTEGER NOT NULL DEFAULT 0');

// اطمینان از وجود دقیقاً یک ردیف تنظیمات (id=1)
const settingsRow = db.prepare('SELECT id FROM site_settings WHERE id = 1').get();
if (!settingsRow) {
  db.prepare('INSERT INTO site_settings (id) VALUES (1)').run();
}

module.exports = db;
