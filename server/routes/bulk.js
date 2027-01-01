// server/routes/bulk.js
// ورود گروهی محصولات از CSV، تولید پوشه ZIP مجزا برای هر لپ‌تاپ و اتصال خودکار عکس‌ها از ZIP
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const JSZip = require('jszip');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

const UPLOAD_ROOT = path.resolve(__dirname, '..', '..', 'public', 'images', 'products');
const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_ZIP_BYTES = 40 * 1024 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 80 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 400;
const MAX_GALLERY_PER_PRODUCT = 8;
const MAX_CSV_ROWS = 500;

const CATEGORIES = ['gaming', 'work', 'ultrabook', 'student', 'engineering'];
const DEDICATED_GPU_RE = /\b(rtx|gtx|radeon\s*rx|rx\s*\d{3,4}|arc\s*a\d+|quadro|rtx\s*a\d+)\b/i;

const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CSV_BYTES, files: 1 }
});
const uploadZip = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ZIP_BYTES, files: 1 }
});

function handleMulter(mw) {
  return (req, res, next) => {
    mw(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'حجم فایل انتخاب‌شده بیش از سقف مجاز است.' });
      }
      return res.status(400).json({ error: 'آپلود فایل ناموفق بود؛ دوباره تلاش کنید.' });
    });
  };
}

// ---------- ابزارهای نرمال‌سازی متن و عدد ----------
function normalizeDigits(v) {
  return String(v ?? '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function cleanText(v, max = 1000) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanMultilinePipe(v, max = 1500) {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  return raw
    .split(/\s*\|\s*|\r?\n/)
    .map((s) => s.replace(/[\u0000-\u001f\u007f]/g, '').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, max);
}

function parseIntLoose(raw, { min = 0, max = 1e12, fallback = null } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const cleaned = normalizeDigits(raw).replace(/[,\s٬،]/g, '');
  if (!/^-?\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

function parseFloatLoose(raw, { min = 0, max = 15, fallback = 0 } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const cleaned = normalizeDigits(raw).replace(/[,٬،]/g, '.').replace(/\s+/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

function mapCategory(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return 'work';
  if (CATEGORIES.includes(s)) return s;
  if (s.includes('گیم') || s.includes('بازی') || s === 'game') return 'gaming';
  if (s.includes('مهندس') || s.includes('طراح') || s.includes('رندر')) return 'engineering';
  if (s.includes('اولترا') || s.includes('سبک') || s === 'ultra') return 'ultrabook';
  if (s.includes('دانشجو') || s.includes('تحصیل') || s === 'study') return 'student';
  if (s.includes('اداری') || s.includes('حرفه‌ای') || s.includes('کار') || s.includes('بیزینس')) return 'work';
  return null;
}

function mapStatus(raw) {
  const s = normalizeDigits(raw).trim().toLowerCase();
  if (!s || s === 'on' || s === '1' || s === 'true' || s === 'فعال' || s === 'بله' || s === 'active') return 'on';
  if (s === 'off' || s === '0' || s === 'false' || s === 'غیرفعال' || s === 'خیر' || s === 'inactive') return 'off';
  return null;
}

function mapDedicatedGpu(raw, gpuText) {
  const s = normalizeDigits(raw).trim().toLowerCase();
  if (s === '1' || s === 'true' || s === 'بله' || s === 'مجزا' || s === 'dedicated' || s === 'yes') return 1;
  if (s === '0' || s === 'false' || s === 'خیر' || s === 'یکپارچه' || s === 'integrated' || s === 'no') return 0;
  return DEDICATED_GPU_RE.test(String(gpuText || '')) ? 1 : 0;
}

function isSafeExternalOrLocalImage(v) {
  if (!v) return true;
  const s = String(v).trim();
  if (!s) return true;
  if (s.length <= 500 && !s.includes('..') && /^\/images\/[A-Za-z0-9_\-/]+\.(webp|jpg|jpeg|png)$/i.test(s)) return true;
  if (s.length <= 500 && /^https:\/\/[^\s<>"]+$/i.test(s)) return true;
  return false;
}

function isSafeVideoUrl(v) {
  if (!v) return true;
  const s = String(v).trim();
  if (!s) return true;
  return s.length <= 500 && /^https?:\/\/[^\s<>"]+$/i.test(s);
}

function buildSpecsSummary({ cpu, gpu, ram_gb, storage_gb, display, weight_kg }) {
  const parts = [];
  if (cpu) parts.push(cpu);
  if (gpu) parts.push(gpu);
  if (ram_gb > 0) parts.push(`رم ${Number(ram_gb).toLocaleString('fa-IR')} گیگ`);
  if (storage_gb > 0) {
    const label = storage_gb >= 1024 && storage_gb % 1024 === 0
      ? `${(storage_gb / 1024).toLocaleString('fa-IR')} ترابایت SSD`
      : `${Number(storage_gb).toLocaleString('fa-IR')} گیگ SSD`;
    parts.push(label);
  }
  if (display) parts.push(`نمایشگر ${display}`);
  if (weight_kg > 0) parts.push(`وزن ${Number(weight_kg).toLocaleString('fa-IR')} کیلوگرم`);
  return parts.join(' | ').slice(0, 1000);
}

// نام امن و خوانا برای پوشه هر لپ‌تاپ در ZIP (همیشه با شناسه عددی شروع می‌شود)
function sanitizeSegment(raw, maxLen = 48) {
  return String(raw || '')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen);
}

function buildFolderName(product) {
  const parts = [String(product.id)];
  const skuPart = sanitizeSegment(product.sku, 24);
  const namePart = sanitizeSegment(product.name, 48);
  if (skuPart) parts.push(skuPart);
  if (namePart) parts.push(namePart);
  return parts.join('-');
}

// ---------- تجزیه‌کننده CSV استاندارد (RFC 4180 + تشخیص خودکار ویرگول/نقطه‌ویرگول) ----------
function detectDelimiter(headerLine) {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
    }
  }
  return semis > commas ? ';' : ',';
}

function parseCsvText(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const firstNl = text.search(/\r\n|\n|\r/);
  const firstLine = firstNl === -1 ? text : text.slice(0, firstNl);
  const delim = detectDelimiter(firstLine);

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c || '').trim() !== ''));
}

const HEADER_ALIASES = {
  code: 'sku', sku: 'sku', 'کد': 'sku', 'کد محصول': 'sku', 'کد کالا': 'sku',
  name: 'name', title: 'name', 'نام': 'name', 'نام محصول': 'name', 'مدل': 'name',
  brand: 'brand', 'برند': 'brand',
  category: 'category', cat: 'category', 'دسته': 'category', 'دسته‌بندی': 'category', 'دسته بندی': 'category',
  price: 'price', 'قیمت': 'price', 'قیمت (تومان)': 'price',
  old_price: 'old_price', oldprice: 'old_price', 'قیمت قبل': 'old_price', 'قیمت قبلی': 'old_price', 'قیمت قبل از تخفیف': 'old_price',
  stock: 'stock', qty: 'stock', 'موجودی': 'stock', 'موجودی انبار': 'stock',
  status: 'status', 'وضعیت': 'status',
  emoji: 'emoji', 'ایموجی': 'emoji',
  cpu: 'cpu', 'پردازنده': 'cpu',
  gpu: 'gpu', 'گرافیک': 'gpu', 'کارت گرافیک': 'gpu',
  dedicated_gpu: 'dedicated_gpu', 'گرافیک مجزا': 'dedicated_gpu',
  ram_gb: 'ram_gb', ram: 'ram_gb', 'رم': 'ram_gb', 'رم (گیگابایت)': 'ram_gb',
  storage_gb: 'storage_gb', storage: 'storage_gb', ssd: 'storage_gb', 'حافظه': 'storage_gb', 'حافظه ssd': 'storage_gb',
  display: 'display', 'نمایشگر': 'display', 'صفحه‌نمایش': 'display', 'صفحه نمایش': 'display',
  weight_kg: 'weight_kg', weight: 'weight_kg', 'وزن': 'weight_kg', 'وزن (کیلوگرم)': 'weight_kg',
  specs: 'specs', 'مشخصات': 'specs', 'خلاصه مشخصات': 'specs',
  description: 'description', desc: 'description', 'توضیحات': 'description',
  review_summary: 'review_summary', 'بررسی': 'review_summary', 'بررسی کوتاه': 'review_summary',
  pros: 'pros', 'نقاط قوت': 'pros', 'قوت': 'pros',
  cons: 'cons', 'نقاط ضعف': 'cons', 'ضعف': 'cons',
  video_url: 'video_url', video: 'video_url', 'ویدیو': 'video_url', 'لینک ویدیو': 'video_url',
  image_url: 'image_url', image: 'image_url', 'عکس': 'image_url', 'لینک عکس': 'image_url', 'تصویر اصلی': 'image_url',
  gallery_urls: 'gallery_urls', gallery: 'gallery_urls', 'گالری': 'gallery_urls', 'لینک گالری': 'gallery_urls'
};

function mapHeaders(headerRow) {
  return headerRow.map((raw) => {
    const key = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return HEADER_ALIASES[key] || HEADER_ALIASES[key.replace(/\s+/g, '_')] || '';
  });
}

function parseCsvRowsToPreview(rawText) {
  const matrix = parseCsvText(rawText);
  if (matrix.length < 2) {
    return { error: 'فایل CSV باید حداقل یک ردیف عنوان (Header) و یک ردیف محصول داشته باشد.' };
  }
  const mappedHeaders = mapHeaders(matrix[0]);
  if (!mappedHeaders.includes('name') || !mappedHeaders.includes('brand') || !mappedHeaders.includes('price')) {
    return { error: 'ستون‌های الزامی «name» (نام)، «brand» (برند) و «price» (قیمت) در ردیف اول فایل پیدا نشدند.' };
  }
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    return { error: `در هر بار حداکثر ${MAX_CSV_ROWS.toLocaleString('fa-IR')} محصول قابل ورود است.` };
  }

  const existingAll = db.prepare('SELECT id, sku, name FROM products').all();
  const bySku = new Map();
  const byName = new Map();
  for (const p of existingAll) {
    if (p.sku) bySku.set(p.sku.trim().toLowerCase(), p);
    byName.set(p.name.trim().toLowerCase(), p);
  }

  const rows = [];
  let validCount = 0;
  let errorCount = 0;
  let createCount = 0;
  let updateCount = 0;

  dataRows.forEach((cells, idx) => {
    const obj = {};
    mappedHeaders.forEach((field, colIdx) => {
      if (field) obj[field] = String(cells[colIdx] ?? '').trim();
    });
    const errors = [];
    const warnings = [];

    const sku = cleanText(obj.sku, 60);
    const name = cleanText(obj.name, 120);
    const brand = cleanText(obj.brand, 80);
    if (!name) errors.push('نام محصول خالی است');
    if (!brand) errors.push('برند محصول خالی است');

    const category = mapCategory(obj.category);
    if (!category) errors.push(`دسته‌بندی «${obj.category}» نامعتبر است`);

    const status = mapStatus(obj.status);
    if (!status) errors.push(`وضعیت «${obj.status}» نامعتبر است`);

    const price = parseIntLoose(obj.price, { min: 0, max: 1e12, fallback: null });
    if (price === null) errors.push('قیمت معتبر نیست');

    const old_price = parseIntLoose(obj.old_price, { min: 0, max: 1e12, fallback: 0 });
    if (old_price === null) errors.push('قیمت قبل از تخفیف معتبر نیست');

    const stock = parseIntLoose(obj.stock, { min: 0, max: 1000000, fallback: 0 });
    if (stock === null) errors.push('موجودی معتبر نیست');

    const ram_gb = parseIntLoose(obj.ram_gb, { min: 0, max: 512, fallback: 0 });
    if (ram_gb === null) errors.push('رم معتبر نیست');

    const storage_gb = parseIntLoose(obj.storage_gb, { min: 0, max: 16384, fallback: 0 });
    if (storage_gb === null) errors.push('حافظه SSD معتبر نیست');

    const weight_kg = parseFloatLoose(obj.weight_kg, { min: 0, max: 15, fallback: 0 });
    if (weight_kg === null) errors.push('وزن معتبر نیست');

    const cpu = cleanText(obj.cpu, 120);
    const gpu = cleanText(obj.gpu, 120);
    const display = cleanText(obj.display, 120);
    const dedicated_gpu = mapDedicatedGpu(obj.dedicated_gpu, gpu);
    const emoji = cleanText(obj.emoji, 4) || '💻';
    const description = String(obj.description || '').trim().slice(0, 3000);
    const review_summary = String(obj.review_summary || '').trim().slice(0, 1500);
    const pros = cleanMultilinePipe(obj.pros, 1500);
    const cons = cleanMultilinePipe(obj.cons, 1500);
    const video_url = String(obj.video_url || '').trim();
    if (!isSafeVideoUrl(video_url)) errors.push('لینک ویدیو نامعتبر است');

    const image = String(obj.image_url || '').trim();
    if (!isSafeExternalOrLocalImage(image)) {
      warnings.push('لینک عکس اصلی نامعتبر است و نادیده گرفته می‌شود');
    }

    const gallery = String(obj.gallery_urls || '')
      .split(/\s*\|\s*/)
      .map((u) => u.trim())
      .filter((u) => u && isSafeExternalOrLocalImage(u))
      .slice(0, MAX_GALLERY_PER_PRODUCT)
      .map((url) => ({ url, caption: '' }));

    const specs = cleanText(obj.specs, 1000) || buildSpecsSummary({ cpu, gpu, ram_gb: ram_gb || 0, storage_gb: storage_gb || 0, display, weight_kg: weight_kg || 0 });

    const matched = (sku && bySku.get(sku.toLowerCase())) || (name && byName.get(name.toLowerCase())) || null;

    let action = 'create';
    if (errors.length) {
      action = 'error';
      errorCount++;
    } else {
      validCount++;
      if (matched) {
        action = 'update';
        updateCount++;
      } else {
        createCount++;
      }
    }

    rows.push({
      rowNum: idx + 2,
      action,
      existingId: matched ? matched.id : null,
      errors,
      warnings,
      data: {
        sku,
        name,
        brand,
        category: category || 'work',
        status: status || 'on',
        price: price ?? 0,
        old_price: old_price ?? 0,
        stock: stock ?? 0,
        emoji,
        cpu,
        gpu,
        dedicated_gpu,
        ram_gb: ram_gb ?? 0,
        storage_gb: storage_gb ?? 0,
        display,
        weight_kg: weight_kg ?? 0,
        specs,
        description,
        review_summary,
        pros,
        cons,
        video_url: isSafeVideoUrl(video_url) ? video_url : '',
        image: isSafeExternalOrLocalImage(image) ? image : '',
        gallery
      }
    });
  });

  return {
    totalRows: rows.length,
    validCount,
    errorCount,
    createCount,
    updateCount,
    rows
  };
}

// ---------- بررسی فایل تصویر و تشخیص نوع واقعی با magic bytes ----------
function detectImageType(buf) {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;

function isMainImageName(baseName) {
  const n = String(baseName || '').trim().toLowerCase();
  return /^(main|cover|primary|thumb|front|اصلی|کاور|0|00|01|1)(?:[-_\s.]|$)/i.test(n) &&
    !/^(02|03|04|05|06|07|08|09|10|11|12)/.test(n);
}

function guessCaption(fileName) {
  const base = path.basename(fileName, path.extname(fileName)).trim();
  const low = base.toLowerCase();
  if (/^(main|cover|primary|front|اصلی|کاور)$/.test(low)) return 'نمای اصلی';
  if (/keyboard|kbd|کیبورد/.test(low)) return 'کیبورد و تاچ‌پد';
  if (/port|usb|hdmi|پورت|درگاه/.test(low)) return 'پورت‌ها و اتصالات';
  if (/profile|side|thin|thick|ضخامت|کنار/.test(low)) return 'ضخامت و بدنه';
  if (/adapter|charger|power|آداپتور|شارژر/.test(low)) return 'آداپتور و شارژر';
  if (/screen|display|نمایشگر/.test(low)) return 'نمایشگر';
  if (/back|lid|پشت|درب/.test(low)) return 'نمای پشتی';
  if (/^\d+$/.test(low)) return '';
  return base.replace(/[-_]+/g, ' ').trim().slice(0, 60);
}

function findProductForFolder(folderName, products) {
  const trimmed = String(folderName || '').trim();
  if (!trimmed) return null;

  // ۱) اولویت اول: شناسه عددی در ابتدای نام پوشه (مثلاً 12-ASUS-ROG-Strix-G16)
  const idMatch = /^(\d+)(?:[-_\s]|$)/.exec(trimmed);
  if (idMatch) {
    const id = Number(idMatch[1]);
    const hit = products.find((p) => p.id === id);
    if (hit) return hit;
  }

  const low = trimmed.toLowerCase();
  // ۲) تطبیق با SKU / کد محصول
  const skuHit = products.find((p) => p.sku && (
    low === p.sku.trim().toLowerCase() ||
    low.startsWith(p.sku.trim().toLowerCase() + '-') ||
    low.startsWith(p.sku.trim().toLowerCase() + '_')
  ));
  if (skuHit) return skuHit;

  // ۳) تطبیق با نام پاک‌سازی‌شده محصول
  const nameHit = products.find((p) => sanitizeSegment(p.name, 60).toLowerCase() === sanitizeSegment(trimmed, 60).toLowerCase());
  if (nameHit) return nameHit;

  return null;
}

async function parsePhotosZip(buffer) {
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: false });
  const rawEntries = [];
  const allNames = Object.keys(zip.files);
  if (allNames.length > MAX_ZIP_ENTRIES) {
    return { error: `تعداد فایل‌های داخل ZIP بیش از حد مجاز است (حداکثر ${MAX_ZIP_ENTRIES} فایل).` };
  }

  // حذف پوشه ریشه مشترک اگر کاربر کل پوشه اصلی را ZIP کرده باشد
  const cleanFileEntries = [];
  for (const rawName of allNames) {
    const entry = zip.files[rawName];
    if (entry.dir) continue;
    const norm = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!norm || norm.includes('\0') || norm.split('/').some((seg) => seg === '..')) continue;
    const lower = norm.toLowerCase();
    if (lower.startsWith('__macosx/') || lower.endsWith('/.ds_store') || lower === '.ds_store' || lower.endsWith('/thumbs.db')) continue;
    cleanFileEntries.push({ entry, norm });
  }

  const dirEntries = cleanFileEntries.filter((e) => e.norm.split('/').length >= 2);
  const topSegments = new Set(dirEntries.map((e) => e.norm.split('/')[0]).filter(Boolean));
  const hasSingleWrapper = topSegments.size === 1 && dirEntries.some((e) => e.norm.split('/').length >= 3);

  const products = db.prepare('SELECT id, sku, name, brand, image FROM products ORDER BY id ASC').all();
  const folderMap = new Map();
  const ignoredFiles = [];
  let totalBytes = 0;

  for (const { entry, norm } of cleanFileEntries) {
    const parts = hasSingleWrapper ? norm.split('/').slice(1) : norm.split('/');
    if (parts.length < 2) {
      // فایل‌های ریشه مثل راهنما.txt نادیده گرفته می‌شوند
      continue;
    }
    const folderName = parts[0];
    const fileName = parts[parts.length - 1];
    const lowName = fileName.toLowerCase();
    if (lowName.endsWith('.txt') || lowName.endsWith('.md')) continue;
    if (!IMAGE_EXT_RE.test(fileName)) {
      ignoredFiles.push({ path: norm, reason: 'فرمت غیرتصویری' });
      continue;
    }

    const buf = await entry.async('nodebuffer');
    totalBytes += buf.length;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED) {
      return { error: 'حجم کل عکس‌های داخل فایل ZIP بیش از ۸۰ مگابایت است.' };
    }
    if (buf.length > MAX_IMAGE_BYTES) {
      ignoredFiles.push({ path: norm, reason: 'حجم بیش از ۳ مگابایت' });
      continue;
    }
    const detected = detectImageType(buf);
    if (!detected) {
      ignoredFiles.push({ path: norm, reason: 'محتوای فایل تصویر معتبر نیست' });
      continue;
    }

    if (!folderMap.has(folderName)) folderMap.set(folderName, []);
    folderMap.get(folderName).push({
      fileName,
      baseName: path.basename(fileName, path.extname(fileName)),
      ext: detected.ext,
      buffer: buf,
      isMain: isMainImageName(path.basename(fileName, path.extname(fileName))),
      caption: guessCaption(fileName)
    });
  }

  const matched = [];
  const unmatched = [];

  for (const [folderName, files] of folderMap.entries()) {
    const prod = findProductForFolder(folderName, products);
    files.sort((a, b) => {
      if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
      return a.fileName.localeCompare(b.fileName, 'fa', { numeric: true });
    });
    if (!prod) {
      unmatched.push({ folderName, imageCount: files.length });
      continue;
    }
    rawEntries.push({ prod, folderName, files });
    matched.push({
      folderName,
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku || '',
      mainFile: files[0]?.fileName || '',
      galleryCount: Math.max(0, Math.min(MAX_GALLERY_PER_PRODUCT, files.length - 1)),
      totalImages: files.length,
      extraDropped: Math.max(0, files.length - 1 - MAX_GALLERY_PER_PRODUCT)
    });
  }

  return { matched, unmatched, ignoredFiles, rawEntries };
}

function getCsvSourceFromReq(req) {
  if (req.file && req.file.buffer) return req.file.buffer.toString('utf8');
  if (req.body && typeof req.body.csvText === 'string') return req.body.csvText;
  return '';
}

// ---------- مسیرهای API ----------

// GET /api/bulk/template  — دانلود قالب آماده CSV با BOM فارسی
router.get('/template', requireAuth, (req, res) => {
  const header = [
    'code', 'name', 'brand', 'category', 'price', 'old_price', 'stock', 'status',
    'cpu', 'gpu', 'dedicated_gpu', 'ram_gb', 'storage_gb', 'display', 'weight_kg',
    'description', 'review_summary', 'pros', 'cons', 'video_url', 'image_url', 'gallery_urls'
  ];
  const sample1 = [
    'LP-101', 'ASUS Zenbook 14 OLED', 'ASUS', 'ultrabook', '62500000', '68000000', '8', 'on',
    'Intel Core Ultra 7', 'Intel Arc (یکپارچه)', '0', '16', '1024', '14 اینچ OLED 3K', '1.2',
    'اولترابوک سبک و خوش‌ساخت مناسب کار روزمره و برنامه‌نویسی.',
    'نمایشگر OLED دقیق، بدنه تمام‌فلزی سبک و شارژدهی طولانی.',
    'نمایشگر فوق‌العاده|وزن بسیار کم ۱.۲ کیلوگرم|شارژدهی عالی',
    'عدم امکان ارتقای رم',
    '', '', ''
  ];
  const sample2 = [
    'LP-102', 'Lenovo LOQ 15IRX9', 'Lenovo', 'gaming', '54900000', '59500000', '5', 'on',
    'Intel Core i7 13650HX', 'NVIDIA RTX 4060', '1', '16', '512', '15.6 اینچ FHD 144Hz', '2.38',
    'لپ‌تاپ گیمینگ و مهندسی خوش‌قیمت با خنک‌کننده قوی.',
    'ارزش خرید بسیار بالا در رده RTX 4060 برای بازی و رندر.',
    'گرافیک مجزا RTX 4060|خنک‌کننده کارآمد|صفحه‌کلید راحت',
    'وزن نسبتاً بالا|آداپتور بزرگ',
    '', '', ''
  ];
  const csvCell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const csv = '\uFEFF' + [header, sample1, sample2].map((r) => r.map(csvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="products-template.csv"');
  res.send(csv);
});

// POST /api/bulk/csv/preview  — پیش‌نمایش و بررسی خطای فایل CSV بدون ذخیره
router.post('/csv/preview', requireAuth, handleMulter(uploadCsv.single('file')), (req, res) => {
  const csvText = getCsvSourceFromReq(req);
  if (!csvText.trim()) return res.status(400).json({ error: 'فایل CSV خالی است یا انتخاب نشده.' });
  const result = parseCsvRowsToPreview(csvText);
  if (result.error) return res.status(400).json({ error: result.error });
  res.json(result);
});

// POST /api/bulk/csv/import  — ورود نهایی CSV در یک تراکنش دیتابیس
router.post('/csv/import', requireAuth, handleMulter(uploadCsv.single('file')), (req, res) => {
  const csvText = getCsvSourceFromReq(req);
  if (!csvText.trim()) return res.status(400).json({ error: 'فایل CSV خالی است یا انتخاب نشده.' });
  const duplicateMode = ['update', 'skip', 'create'].includes(req.body?.duplicateMode) ? req.body.duplicateMode : 'update';
  const parsed = parseCsvRowsToPreview(csvText);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const insertProd = db.prepare(`
    INSERT INTO products (sku, name, brand, category, price, old_price, stock, status, emoji, specs, cpu, gpu, ram_gb, storage_gb, display, weight_kg, dedicated_gpu, description, review_summary, pros, cons, video_url, image)
    VALUES (@sku, @name, @brand, @category, @price, @old_price, @stock, @status, @emoji, @specs, @cpu, @gpu, @ram_gb, @storage_gb, @display, @weight_kg, @dedicated_gpu, @description, @review_summary, @pros, @cons, @video_url, @image)
  `);
  const updateProd = db.prepare(`
    UPDATE products SET
      sku = CASE WHEN @sku <> '' THEN @sku ELSE sku END,
      name = @name, brand = @brand, category = @category, price = @price,
      old_price = @old_price, stock = @stock, status = @status, emoji = @emoji,
      specs = @specs, cpu = @cpu, gpu = @gpu, ram_gb = @ram_gb, storage_gb = @storage_gb,
      display = @display, weight_kg = @weight_kg, dedicated_gpu = @dedicated_gpu,
      description = CASE WHEN @description <> '' THEN @description ELSE description END,
      review_summary = CASE WHEN @review_summary <> '' THEN @review_summary ELSE review_summary END,
      pros = CASE WHEN @pros <> '' THEN @pros ELSE pros END,
      cons = CASE WHEN @cons <> '' THEN @cons ELSE cons END,
      video_url = CASE WHEN @video_url <> '' THEN @video_url ELSE video_url END,
      image = CASE WHEN @image <> '' THEN @image ELSE image END,
      updated_at = datetime('now')
    WHERE id = @id
  `);
  const delGallery = db.prepare('DELETE FROM product_images WHERE product_id = ?');
  const insGallery = db.prepare('INSERT INTO product_images (product_id, url, caption, sort_order) VALUES (?, ?, ?, ?)');

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  const importedProducts = [];
  const errors = [];

  db.transaction(() => {
    for (const row of parsed.rows) {
      if (row.action === 'error') {
        errorCount++;
        errors.push({ rowNum: row.rowNum, errors: row.errors });
        continue;
      }
      const { gallery, ...sqlData } = row.data;
      if (row.existingId && duplicateMode === 'skip') {
        skippedCount++;
        continue;
      }
      let productId;
      if (row.existingId && duplicateMode === 'update') {
        productId = row.existingId;
        updateProd.run({ ...sqlData, id: productId });
        if (gallery.length) {
          delGallery.run(productId);
          gallery.forEach((g, idx) => insGallery.run(productId, g.url, g.caption, idx));
        }
        updatedCount++;
      } else {
        const info = insertProd.run(sqlData);
        productId = info.lastInsertRowid;
        if (gallery.length) {
          gallery.forEach((g, idx) => insGallery.run(productId, g.url, g.caption, idx));
        }
        createdCount++;
      }
      importedProducts.push({
        id: productId,
        sku: sqlData.sku,
        name: sqlData.name,
        brand: sqlData.brand,
        folderName: buildFolderName({ id: productId, sku: sqlData.sku, name: sqlData.name })
      });
    }
  })();

  res.json({
    ok: true,
    createdCount,
    updatedCount,
    skippedCount,
    errorCount,
    products: importedProducts,
    errors
  });
});

// GET /api/bulk/folders-zip?ids=1,2,3  — تولید و دانلود پوشه ZIP با زیرپوشه هر لپ‌تاپ
router.get('/folders-zip', requireAuth, async (req, res) => {
  try {
    const rawIds = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';
    let products;
    if (rawIds) {
      const ids = [...new Set(rawIds.split(',').map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
      if (!ids.length) return res.status(400).json({ error: 'شناسه محصولات معتبر نیست.' });
      const ph = ids.map(() => '?').join(',');
      products = db.prepare(`SELECT id, sku, name, brand FROM products WHERE id IN (${ph}) ORDER BY id ASC`).all(...ids);
    } else {
      products = db.prepare('SELECT id, sku, name, brand FROM products ORDER BY id ASC').all();
    }

    if (!products.length) return res.status(404).json({ error: 'محصولی برای ساخت پوشه پیدا نشد.' });

    const zip = new JSZip();
    const rootName = 'laptop-photo-folders';
    const root = zip.folder(rootName);

    const guideLines = [
      'راهنمای گذاشتن عکس محصولات',
      '================================',
      '',
      '۱) داخل این پوشه، برای هر لپ‌تاپ یک پوشه مجزا با «کد/شناسه» و «نام» ساخته شده است.',
      '۲) عکس‌های هر لپ‌تاپ را داخل پوشه خودش قرار دهید (فرمت مجاز: JPG / PNG / WebP، حداکثر ۳ مگابایت برای هر عکس).',
      '۳) اگر اسم عکس اصلی را main.jpg (یا cover.jpg) بگذارید به‌عنوان تصویر اصلی محصول انتخاب می‌شود؛ در غیر این صورت اولین عکس به‌ترتیب حروف به‌عنوان تصویر اصلی ثبت خواهد شد.',
      '۴) بقیه عکس‌های داخل هر پوشه (تا ۸ عکس) به گالری همان محصول اضافه می‌شوند.',
      '   نام‌های پیشنهادی برای برچسب خودکار گالری: keyboard.jpg , ports.jpg , profile.jpg , adapter.jpg',
      '۵) لطفاً عدد ابتدای نام هر پوشه را تغییر ندهید تا سیستم بتواند عکس‌ها را کاملاً دقیق وصل کند.',
      '۶) در پایان، کل پوشه اصلی یا همه زیرپوشه‌ها را ZIP کنید و از بخش «آپلود پوشه عکس‌ها (ZIP)» در پنل ادمین بارگذاری نمایید.',
      '',
      'لیست پوشه‌ها:'
    ];

    for (const p of products) {
      const folderName = buildFolderName(p);
      guideLines.push(`- ${folderName}  (${p.brand} | ${p.name})`);
      const sub = root.folder(folderName);
      sub.file('اینجا-عکس-بگذارید.txt', `لطفاً عکس‌های «${p.name}» را داخل این پوشه قرار دهید.\r\nکد شناسایی محصول: ${p.id}${p.sku ? ` (${p.sku})` : ''}\r\n`);
    }

    root.file('راهنما.txt', '\uFEFF' + guideLines.join('\r\n'));

    const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="laptop-photo-folders.zip"');
    res.send(buf);
  } catch (err) {
    console.error('خطای ساخت پوشه ZIP:', err && (err.stack || err.message));
    res.status(500).json({ error: 'ساخت فایل ZIP ناموفق بود.' });
  }
});

// POST /api/bulk/photos/preview  — پیش‌نمایش تطبیق پوشه‌های ZIP با محصولات
router.post('/photos/preview', requireAuth, handleMulter(uploadZip.single('file')), async (req, res) => {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ error: 'لطفاً فایل ZIP عکس‌ها را انتخاب کنید.' });
  }
  try {
    const parsed = await parsePhotosZip(req.file.buffer);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    res.json({
      matched: parsed.matched,
      unmatched: parsed.unmatched,
      ignoredFiles: parsed.ignoredFiles.slice(0, 50),
      ignoredCount: parsed.ignoredFiles.length,
      totalMatchedImages: parsed.matched.reduce((s, m) => s + m.totalImages, 0)
    });
  } catch {
    res.status(400).json({ error: 'فایل ZIP معتبر نیست یا آسیب دیده است.' });
  }
});

// POST /api/bulk/photos/import  — ذخیره امن عکس‌ها و اتصال خودکار به محصولات و گالری
router.post('/photos/import', requireAuth, handleMulter(uploadZip.single('file')), async (req, res) => {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ error: 'لطفاً فایل ZIP عکس‌ها را انتخاب کنید.' });
  }
  const galleryMode = req.body?.galleryMode === 'append' ? 'append' : 'replace';
  try {
    const parsed = await parsePhotosZip(req.file.buffer);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    if (!parsed.rawEntries.length) {
      return res.status(400).json({ error: 'هیچ پوشه منطبق با محصولات همراه با تصویر معتبر داخل فایل ZIP پیدا نشد.' });
    }

    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

    const written = [];
    for (const item of parsed.rawEntries) {
      const prodDir = path.resolve(UPLOAD_ROOT, String(item.prod.id));
      if (!prodDir.startsWith(UPLOAD_ROOT + path.sep)) continue;
      fs.mkdirSync(prodDir, { recursive: true });

      const stamp = Date.now().toString(36);
      const savedUrls = [];
      for (let i = 0; i < item.files.length && i < MAX_GALLERY_PER_PRODUCT + 1; i++) {
        const f = item.files[i];
        const rand = crypto.randomBytes(5).toString('hex');
        const safeFileName = `${i === 0 ? 'main' : 'gal'}-${stamp}-${rand}.${f.ext}`;
        const dest = path.resolve(prodDir, safeFileName);
        if (!dest.startsWith(prodDir + path.sep)) continue;
        fs.writeFileSync(dest, f.buffer);
        savedUrls.push({
          url: `/images/products/${item.prod.id}/${safeFileName}`,
          caption: f.caption || ''
        });
      }
      if (savedUrls.length) {
        written.push({ productId: item.prod.id, name: item.prod.name, mainUrl: savedUrls[0].url, gallery: savedUrls.slice(1) });
      }
    }

    const updMain = db.prepare("UPDATE products SET image = ?, updated_at = datetime('now') WHERE id = ?");
    const delGal = db.prepare('DELETE FROM product_images WHERE product_id = ?');
    const getMaxSort = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m, COUNT(*) AS c FROM product_images WHERE product_id = ?');
    const insGal = db.prepare('INSERT INTO product_images (product_id, url, caption, sort_order) VALUES (?, ?, ?, ?)');

    let totalImagesSaved = 0;
    db.transaction(() => {
      for (const w of written) {
        updMain.run(w.mainUrl, w.productId);
        totalImagesSaved += 1;
        if (w.gallery.length) {
          if (galleryMode === 'replace') {
            delGal.run(w.productId);
            w.gallery.forEach((g, idx) => {
              insGal.run(w.productId, g.url, g.caption, idx);
              totalImagesSaved += 1;
            });
          } else {
            const cur = getMaxSort.get(w.productId);
            const room = Math.max(0, MAX_GALLERY_PER_PRODUCT - Number(cur.c || 0));
            const start = Number(cur.m) + 1;
            w.gallery.slice(0, room).forEach((g, idx) => {
              insGal.run(w.productId, g.url, g.caption, start + idx);
              totalImagesSaved += 1;
            });
          }
        } else if (galleryMode === 'replace') {
          delGal.run(w.productId);
        }
      }
    })();

    res.json({
      ok: true,
      updatedProducts: written.length,
      totalImagesSaved,
      unmatched: parsed.unmatched,
      ignoredCount: parsed.ignoredFiles.length,
      details: written.map((w) => ({ productId: w.productId, name: w.name, galleryCount: w.gallery.length }))
    });
  } catch (err) {
    console.error('خطای ورود گروهی عکس‌ها:', err && (err.stack || err.message));
    res.status(400).json({ error: 'پردازش فایل ZIP ناموفق بود؛ از سالم بودن فایل اطمینان حاصل کنید.' });
  }
});

module.exports = router;
