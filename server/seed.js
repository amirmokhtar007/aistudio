// server/seed.js
// اجرا با: npm run seed
// یک بار اجرا می‌شود تا کاربر ادمین اولیه و محصولات نمونه ساخته شوند.
// اگر دیتابیس از قبل داده داشته باشد، چیزی بازنویسی نمی‌شود (امن برای اجرای دوباره).

require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

function seedAdmin() {
  const username = process.env.SEED_ADMIN_USERNAME || 'admin';
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password || password === 'change-this-password' || password.length < 8) {
    console.error('✖ SEED_ADMIN_PASSWORD تنظیم نشده، پیش‌فرض است یا کمتر از ۸ کاراکتر است. seed متوقف شد.');
    console.error('  در فایل .env یک رمز واقعی برای پنل ادمین بگذارید و دوباره اجرا کنید.');
    process.exit(1);
  }

  const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
  if (existing) {
    console.log(`کاربر ادمین «${username}» از قبل وجود دارد — رد شد.`);
    return;
  }
  const hash = bcrypt.hashSync(password, 10);
  db.prepare('INSERT INTO admins (username, password_hash, full_name) VALUES (?, ?, ?)')
    .run(username, hash, 'مدیر فروشگاه');
  console.log(`کاربر ادمین ساخته شد → نام کاربری: ${username}`);
}

function seedProducts() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (count > 0) {
    console.log(`${count} محصول از قبل در دیتابیس وجود دارد — بذر محصولات رد شد.`);
    return;
  }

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

seedAdmin();
seedProducts();
console.log('بذرپاشی دیتابیس تمام شد.');
