// server/routes/articles.js
// راهنمای خرید و مقالات مقایسه‌ای (وبلاگ تخصصی) متصل به محصولات واقعی فروشگاه
const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

const ALLOWED_CATS = ['guide', 'comparison', 'student', 'gaming', 'engineering', 'work'];
const ALLOWED_STATUSES = ['published', 'draft'];

function parseProductIds(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 8);
  }
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 8);
  } catch {
    return [];
  }
}

function hydrateProducts(ids) {
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT id, name, brand, category, price, old_price, stock, image, rate, cpu, gpu, ram_gb, storage_gb, weight_kg
       FROM products WHERE id IN (${ph}) AND status = 'on'`
    )
    .all(...ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

function normalizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
}

function isSafeCoverUrl(url) {
  if (!url) return true;
  const s = String(url).trim();
  if (!s) return true;
  if (s.length < 900000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s)) return true;
  if (s.length <= 500 && /^\/images\/[A-Za-z0-9_\-/]+\.(webp|jpg|jpeg|png)$/i.test(s)) return true;
  if (s.length <= 500 && /^https:\/\/[^\s<>"]+$/i.test(s)) return true;
  return false;
}

function formatArticle(row, { includeProducts = false } = {}) {
  const productIds = parseProductIds(row.product_ids);
  const out = {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt || '',
    category: row.category || 'guide',
    cover_image: row.cover_image || '',
    content: row.content || '',
    product_ids: productIds,
    read_time_min: Number(row.read_time_min || 5),
    status: row.status || 'published',
    author_name: row.author_name || 'تحریریه لپ تاپ خانه',
    published_at: row.published_at,
    updated_at: row.updated_at
  };
  if (includeProducts) out.products = hydrateProducts(productIds);
  return out;
}

// GET /api/articles  (عمومی — فقط مقالات منتشرشده)
router.get('/', (req, res) => {
  const cat = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const limitRaw = Number(req.query.limit);
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 && limitRaw <= 50 ? limitRaw : 50;
  let sql = `
    SELECT id, slug, title, excerpt, category, cover_image, '' AS content, product_ids, read_time_min, status, author_name, published_at, updated_at
    FROM articles
    WHERE status = 'published'
  `;
  const params = [];
  if (cat && cat !== 'all' && ALLOWED_CATS.includes(cat)) {
    sql += ' AND category = ?';
    params.push(cat);
  }
  sql += ' ORDER BY published_at DESC, id DESC LIMIT ?';
  params.push(limit);
  const rows = db.prepare(sql).all(...params);
  res.json({ items: rows.map((r) => formatArticle(r)), count: rows.length });
});

// GET /api/articles/admin  (نیاز به ورود ادمین)
router.get('/admin', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM articles ORDER BY (status = \'published\') DESC, id DESC')
    .all();
  res.json({ items: rows.map((r) => formatArticle(r)) });
});

// GET /api/articles/:slug  (عمومی — فقط منتشرشده، همراه با محصولات واقعی متصل‌شده)
router.get('/:slug', (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const row = db
    .prepare("SELECT * FROM articles WHERE slug = ? AND status = 'published'")
    .get(slug);
  if (!row) return res.status(404).json({ error: 'مقاله مورد نظر پیدا نشد.' });
  res.json(formatArticle(row, { includeProducts: true }));
});

function validateArticlePayload(body, existingId = null) {
  const b = body && typeof body === 'object' ? body : {};
  const title = String(b.title ?? '').trim();
  if (title.length < 4 || title.length > 160) {
    return { error: 'عنوان مقاله باید بین ۴ تا ۱۶۰ کاراکتر باشد.' };
  }
  const slug = normalizeSlug(b.slug || title);
  if (slug.length < 2) {
    return { error: 'نامک (Slug) مقاله معتبر نیست.' };
  }
  const dup = existingId
    ? db.prepare('SELECT id FROM articles WHERE slug = ? AND id != ?').get(slug, existingId)
    : db.prepare('SELECT id FROM articles WHERE slug = ?').get(slug);
  if (dup) {
    return { error: 'مقاله دیگری با این نامک (URL) وجود دارد.' };
  }
  const excerpt = String(b.excerpt ?? '').trim().slice(0, 400);
  const category = ALLOWED_CATS.includes(b.category) ? b.category : 'guide';
  const coverImage = String(b.cover_image ?? '').trim();
  if (!isSafeCoverUrl(coverImage)) {
    return { error: 'آدرس یا فایل تصویر کاور نامعتبر است.' };
  }
  const content = String(b.content ?? '').trim();
  if (content.length < 20 || content.length > 20000) {
    return { error: 'متن مقاله باید بین ۲۰ تا ۲۰٬۰۰۰ کاراکتر باشد.' };
  }
  const status = ALLOWED_STATUSES.includes(b.status) ? b.status : 'published';
  const readTimeRaw = Math.round(Number(b.read_time_min) || 0);
  const readTimeMin = readTimeRaw >= 1 && readTimeRaw <= 60 ? readTimeRaw : Math.max(2, Math.min(30, Math.round(content.split(/\s+/).length / 180)));
  const authorName = String(b.author_name ?? '').trim().slice(0, 60) || 'تحریریه لپ تاپ خانه';
  const productIds = parseProductIds(b.product_ids);
  return {
    value: { slug, title, excerpt, category, cover_image: coverImage, content, product_ids: JSON.stringify(productIds), read_time_min: readTimeMin, status, author_name: authorName }
  };
}

// POST /api/articles  (نیاز به ورود ادمین)
router.post('/', requireAuth, (req, res) => {
  const { value, error } = validateArticlePayload(req.body);
  if (error) return res.status(400).json({ error });
  const info = db
    .prepare(
      `INSERT INTO articles (slug, title, excerpt, category, cover_image, content, product_ids, read_time_min, status, author_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(value.slug, value.title, value.excerpt, value.category, value.cover_image, value.content, value.product_ids, value.read_time_min, value.status, value.author_name);
  const created = db.prepare('SELECT * FROM articles WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(formatArticle(created));
});

// PUT /api/articles/:id  (نیاز به ورود ادمین)
router.put('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه مقاله معتبر نیست.' });
  const existing = db.prepare('SELECT id FROM articles WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'مقاله پیدا نشد.' });

  const { value, error } = validateArticlePayload(req.body, id);
  if (error) return res.status(400).json({ error });
  db.prepare(
    `UPDATE articles
     SET slug = ?, title = ?, excerpt = ?, category = ?, cover_image = ?, content = ?, product_ids = ?, read_time_min = ?, status = ?, author_name = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(value.slug, value.title, value.excerpt, value.category, value.cover_image, value.content, value.product_ids, value.read_time_min, value.status, value.author_name, id);
  const updated = db.prepare('SELECT * FROM articles WHERE id = ?').get(id);
  res.json(formatArticle(updated));
});

// DELETE /api/articles/:id  (نیاز به ورود ادمین)
router.delete('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'شناسه مقاله معتبر نیست.' });
  const info = db.prepare('DELETE FROM articles WHERE id = ?').run(id);
  if (!info.changes) return res.status(404).json({ error: 'مقاله پیدا نشد.' });
  res.json({ ok: true });
});

module.exports = router;
