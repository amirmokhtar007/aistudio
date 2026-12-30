// server/middleware/security.js
// هدرهای امنیتی، تنظیمات CORS بسته و محدودکننده‌ی نرخ درخواست.
//
// نکته درباره‌ی CSP: در HTML این پروژه از onclick و style خطی استفاده شده است،
// بنابراین script-src/style-src ناچاراً 'unsafe-inline' دارند. اگر روزی این‌ها به
// addEventListener و کلاس منتقل شدند، 'unsafe-inline' را حذف کنید تا CSP کامل شود.

const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors *",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src 'self' data: https://cdn.jsdelivr.net",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:"
].join('; ');

function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // HSTS فقط وقتی واقعاً روی HTTPS هستیم (پشت پروکسی با X-Forwarded-Proto)
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

// پاسخ‌های API (سفارش‌ها، مشتریان، آمار) نباید در کش مرورگر/پروکسی بمانند
function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// دامنه‌های مجاز CORS: از ALLOWED_ORIGINS (با کاما) و PUBLIC_HOST ساخته می‌شود.
// اگر هیچ‌کدام تنظیم نشده باشند، هیچ دامنه‌ی خارجی مجاز نیست (پیش‌فرض امن).
// درخواست‌های هم‌مبدأ (سایت و پنل روی همین سرور) بدون هدر CORS هم کار می‌کنند.
function allowedOrigins() {
  const list = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const host = (process.env.PUBLIC_HOST || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (host) {
    for (const scheme of ['https://', 'http://']) {
      if (!list.includes(scheme + host)) list.push(scheme + host);
    }
  }
  return list;
}

const corsOptions = {
  origin(origin, cb) {
    if (!origin) return cb(null, true); // درخواست‌های بدون Origin (curl، سرور‌به‌سرور، هم‌مبدأ)
    const list = allowedOrigins();
    if (!list.length) return cb(null, false);
    cb(null, list.includes(origin.replace(/\/+$/, '')));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
  optionsSuccessStatus: 204
};

// محدودکننده‌ی نرخ ساده و مبتنی بر حافظه‌ی پروسه (برای یک فروشگاه تک‌پروسه کافی است).
// سقف تعداد کلیدها هم کنترل می‌شود تا با IPهای متنوع، حافظه پر نشود.
function createRateLimiter({ windowMs, max, message }) {
  const MAX_ENTRIES = 5000;
  const hits = new Map();

  function sweep(now) {
    for (const [key, entry] of hits) if (now - entry.since > windowMs) hits.delete(key);
    while (hits.size > MAX_ENTRIES) hits.delete(hits.keys().next().value);
  }

  function middleware(req, res, next) {
    const now = Date.now();
    sweep(now);
    const key = req.ip || 'unknown';
    const entry = hits.get(key) || { count: 0, since: now };
    if (entry.count >= max) return res.status(429).json({ error: message });
    hits.set(key, { count: entry.count + 1, since: entry.since });
    next();
  }

  middleware.reset = (req) => hits.delete((req && req.ip) || 'unknown');
  return middleware;
}

module.exports = { securityHeaders, noStore, corsOptions, createRateLimiter };
