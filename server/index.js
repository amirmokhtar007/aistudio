// server/index.js
// نقطه‌ی ورود سرور. فایل‌های public/ را سرو می‌کند و API زیر /api را فعال می‌سازد.

require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');

const { securityHeaders, noStore, corsOptions } = require('./middleware/security');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const customerRoutes = require('./routes/customers');
const settingsRoutes = require('./routes/settings');
const statsRoutes = require('./routes/stats');

// کلید امضای توکن ورود: در production کلید پیش‌فرض/کوتاه پذیرفته نمی‌شود
const DEFAULT_SECRET = 'change-this-secret-key-before-deploy';
const secret = process.env.JWT_SECRET;
if (!secret || secret === DEFAULT_SECRET || secret.length < 32) {
  if (process.env.NODE_ENV === 'production') {
    console.error('✖ JWT_SECRET تنظیم نشده، پیش‌فرض است یا کمتر از ۳۲ کاراکتر است. در production اجرا متوقف شد.');
    console.error('  با دستور «openssl rand -hex 32» یک کلید بسازید و در .env بگذارید.');
    process.exit(1);
  }
  console.warn('⚠️  JWT_SECRET تنظیم نشده یا ضعیف است؛ یک کلید تصادفی موقت ساخته شد (با هر ری‌استارت باید دوباره وارد پنل شوید).');
  process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
}

const app = express();
app.disable('x-powered-by');
// فقط اگر پشت Nginx یا پروکسی هستید، TRUST_PROXY=1 بگذارید تا IP واقعی کاربر خوانده شود
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
app.use(securityHeaders);
// CORS فقط برای دامنه‌های مجاز (ALLOWED_ORIGINS / PUBLIC_HOST) باز است
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));

// پاسخ‌های API (سفارش‌ها، مشتریان، آمار) نباید در کش مرورگر یا پروکسی بمانند
app.use('/api', noStore);

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/stats', statsRoutes);

// مسیر ناشناخته‌ی API باید JSON برگرداند، نه صفحه‌ی HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد.' });
});

app.use(express.static(path.join(__dirname, '..', 'public')));

// هر مسیر ناشناخته‌ی غیر از api را به صفحه اصلی برگردان (برای لینک‌های مستقیم)
app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// خطای پیش‌فرض Express نام فایل و stack را لو می‌دهد؛ همه‌ی خطاها به JSON یکنواخت تبدیل می‌شوند
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'حجم درخواست بیش از حد مجاز است.' });
  }
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return res.status(400).json({ error: 'بدنه‌ی درخواست معتبر نیست.' });
  }
  console.error('خطای سرور:', err && (err.stack || err.message));
  res.status(500).json({ error: 'خطای داخلی سرور.' });
});

const db = require('./db');
const bcrypt = require('bcryptjs');

function autoSeed() {
  const productCount = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (productCount === 0) {
    const products = [
      { name: 'MacBook Pro M3 Pro', brand: 'Apple', category: 'engineering', price: 84900000, old_price: 99900000, stock: 14, emoji: '🍎', specs: 'رم ۱۸ گیگ | SSD ۵۱۲ گیگ | نمایشگر ۱۴.۲ اینچ', description: 'قدرتمندترین انتخاب برای برنامه‌نویسی، طراحی و تولید محتوا با باتری فوق‌العاده.', rate: 4.9 },
      { name: 'ASUS ROG Strix G16', brand: 'ASUS', category: 'gaming', price: 92500000, old_price: 108000000, stock: 6, emoji: '🎮', specs: 'Core i9 | RTX 4070 | رم ۱۶ گیگ | SSD ۵۱۲ گیگ', description: 'برای گیمینگ حرفه‌ای با نرخ نوسازی ۱۶۵ هرتز.', rate: 4.8 },
      { name: 'Lenovo ThinkPad X1 Carbon', brand: 'Lenovo', category: 'work', price: 68900000, old_price: 78000000, stock: 20, emoji: '💼', specs: 'Core Ultra 7 | رم ۱۶ گیگ | وزن ۱.۱ کیلوگرم', description: 'اولترابوک سازمانی سبک و مقاوم با باتری طولانی‌مدت.', rate: 4.7 },
      { name: 'HP Victus 15', brand: 'HP', category: 'gaming', price: 48500000, old_price: 56000000, stock: 2, emoji: '🔥', specs: 'Ryzen 7 | RTX 4050 | رم ۱۶ گیگ | SSD یک ترابایت', description: 'بهترین تعادل قیمت و قدرت برای گیمرها.', rate: 4.6 },
      { name: 'MacBook Air M3', brand: 'Apple', category: 'ultrabook', price: 57900000, old_price: 65000000, stock: 18, emoji: '✨', specs: 'رم ۱۶ گیگ | SSD ۲۵۶ گیگ | کاملاً بی‌صدا', description: 'سبک‌ترین انتخاب اپل برای کار و تحصیل با باتری تا ۱۸ ساعت.', rate: 4.9 },
      { name: 'Dell Inspiron 3530', brand: 'Dell', category: 'student', price: 31500000, old_price: 37000000, stock: 25, emoji: '🎓', specs: 'Core i5 نسل ۱۳ | رم ۱۶ گیگ | SSD ۵۱۲ گیگ', description: 'انتخابی اقتصادی و مطمئن برای دانشجویان.', rate: 4.5 },
      { name: 'MSI Creator Z16', brand: 'MSI', category: 'engineering', price: 78400000, old_price: 89000000, stock: 8, emoji: '🎨', specs: 'RTX 4060 | نمایشگر لمسی ۱۶ اینچ | رم ۳۲ گیگ', description: 'ساخته‌شده برای طراحان و تولیدکنندگان محتوا.', rate: 4.7 },
      { name: 'Acer Swift Go 14', brand: 'Acer', category: 'student', price: 29800000, old_price: 34000000, stock: 30, emoji: '🌿', specs: 'Core i5 | رم ۱۶ گیگ | نمایشگر 2.5K', description: 'سبک، سریع و مقرون‌به‌صرفه؛ همراهی ایده‌آل برای تحصیل.', rate: 4.4 }
    ];
    const insert = db.prepare(`
      INSERT INTO products (name, brand, category, price, old_price, stock, status, emoji, specs, description, rate)
      VALUES (@name, @brand, @category, @price, @old_price, @stock, @status, @emoji, @specs, @description, @rate)
    `);
    const insertMany = db.transaction((rows) => {
      for (const row of rows) insert.run({ status: 'on', ...row });
    });
    insertMany(products);
    console.log(`${products.length} محصول نمونه اضافه شد.`);
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminPassword && adminPassword !== 'change-this-password' && adminPassword.length >= 8) {
    const username = process.env.SEED_ADMIN_USERNAME || 'admin';
    const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
    if (!existing) {
      const hash = bcrypt.hashSync(adminPassword, 10);
      db.prepare('INSERT INTO admins (username, password_hash, full_name) VALUES (?, ?, ?)')
        .run(username, hash, 'مدیر فروشگاه');
      console.log(`کاربر ادمین ساخته شد → نام کاربری: ${username}`);
    }
  }
}

autoSeed();

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`لپ‌تاپ خانه روی پورت ${PORT} در حال اجراست → http://localhost:${PORT}`);
  console.log(`پنل ادمین → http://localhost:${PORT}/admin.html`);
});
