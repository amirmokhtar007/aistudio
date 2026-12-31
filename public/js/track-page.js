// public/js/track-page.js
(function () {
  const STEPS = ['در حال بررسی', 'پرداخت شده', 'در حال ارسال', 'تحویل شده'];
  const fa = (n) => Number(n || 0).toLocaleString('fa-IR');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function applyTheme(t, save = true) {
    document.documentElement.dataset.theme = t;
    const use = document.querySelector('#themeIcon use');
    if (use) use.setAttribute('href', t === 'dark' ? '#ic-sun' : '#ic-moon');
    if (save) { try { localStorage.setItem('lk-theme', t); } catch (e) {} }
  }
  window.toggleTheme = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  function fmtDate(v) {
    if (!v) return '—';
    const s = String(v).trim().replace(' ', 'T');
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function renderOrder(o) {
    const resEl = document.getElementById('trackResult');
    const cancelled = o.status === 'لغو شده';
    const stepIdx = STEPS.indexOf(o.status);

    const timeline = cancelled
      ? `<div class="track-cancelled"><svg class="ui-ic ui-ic-sm" aria-hidden="true"><use href="#ic-x"/></svg><span>این سفارش لغو شده است. برای اطلاعات بیشتر با پشتیبانی تماس بگیرید.</span></div>`
      : `<ol class="track-steps">${STEPS.map((label, i) => {
          const state = i < stepIdx ? 'done' : i === stepIdx ? 'current' : 'todo';
          return `<li class="${state}"><span class="track-dot">${state === 'done' || state === 'current' ? '<svg class="ui-ic ui-ic-xs" aria-hidden="true"><use href="#ic-check"/></svg>' : fa(i + 1)}</span><span class="track-step-label">${esc(label)}</span></li>`;
        }).join('')}</ol>`;

    const itemsHtml = (o.items || []).map((it) => `
      <div class="track-item">
        <div>
          <a href="/product/${it.product_id}">${esc(it.product_name)}</a>
          ${it.variant_label ? `<small class="track-variant">${esc(it.variant_label)}</small>` : ''}
        </div>
        <span>${fa(it.quantity)} عدد × ${fa(it.unit_price)} تومان</span>
      </div>`).join('');

    resEl.innerHTML = `
      <div class="track-summary">
        <div><span class="track-k">کد رهگیری</span><strong dir="ltr">${esc(o.order_number)}</strong></div>
        <div><span class="track-k">تحویل‌گیرنده</span><strong>${esc(o.customer_name || '—')}</strong></div>
        <div><span class="track-k">تاریخ ثبت</span><strong>${fmtDate(o.created_at)}</strong></div>
        <div><span class="track-k">مبلغ کل</span><strong>${fa(o.total_amount)} تومان</strong></div>
      </div>
      ${timeline}
      <div class="track-box">
        <h3>اقلام سفارش</h3>
        ${itemsHtml || '<p class="rv-empty">موردی ثبت نشده است.</p>'}
      </div>
      ${o.address || o.postal_code ? `<div class="track-box">
        <h3>اطلاعات ارسال</h3>
        ${o.address ? `<p>${esc(o.address)}</p>` : ''}
        ${o.postal_code ? `<p class="track-postal">کد پستی: <strong dir="ltr">${esc(o.postal_code)}</strong></p>` : ''}
        ${o.note ? `<p class="track-note">یادداشت: ${esc(o.note)}</p>` : ''}
      </div>` : ''}`;
    resEl.classList.remove('hidden');
  }

  async function doTrack(code, phone) {
    const errEl = document.getElementById('trackError');
    const resEl = document.getElementById('trackResult');
    const btn = document.getElementById('trackBtn');
    errEl.classList.add('hidden');
    resEl.classList.add('hidden');
    btn.disabled = true;
    try {
      const r = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: code, phone })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'سفارش پیدا نشد.');
      renderOrder(data);
    } catch (err) {
      errEl.innerText = err.message || 'خطا در استعلام سفارش.';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  }

  document.getElementById('trackForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = document.getElementById('trackCode').value.trim();
    const phone = document.getElementById('trackPhone').value.trim();
    doTrack(code, phone);
  });

  // همگام‌سازی نام سایت و تم
  try {
    const saved = localStorage.getItem('lk-theme');
    if (saved) applyTheme(saved, false);
  } catch (e) {}
  fetch('/api/settings').then((r) => r.json()).then((s) => {
    if (s && s.siteName) {
      document.title = `پیگیری سفارش | ${s.siteName}`;
      document.querySelectorAll('.js-site-name').forEach((el) => (el.innerText = s.siteName));
    }
  }).catch(() => {});

  const qCode = new URLSearchParams(location.search).get('code');
  if (qCode) document.getElementById('trackCode').value = qCode;
})();
