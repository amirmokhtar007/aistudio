// public/js/advisor.js
// بخش مشاوره تخصصی خرید لپ‌تاپ: ۵ سوال مشخص، امتیازدهی واقعی بر اساس موجودی سرور،
// پیشنهاد بهترین دسته‌بندی و بهترین لپ‌تاپ داخل همان دسته به همراه جایگزین‌ها.
(function () {
  const QUESTIONS = [
    {
      id: 'usage',
      title: 'کاربری اصلی شما با لپ‌تاپ چیست؟',
      subtitle: 'کاری را انتخاب کنید که بیشترین زمانتان را با آن می‌گذرانید.',
      options: [
        { value: 'gaming', icon: 'gamepad', label: 'بازی و استریم حرفه‌ای', desc: 'فریم بالا، گرافیک قدرتمند و خنک‌کاری خوب' },
        { value: 'engineering', icon: 'compass', label: 'طراحی، مهندسی و برنامه‌نویسی سنگین', desc: 'رندرینگ، مدل‌سازی، تدوین و پردازش چندرشته‌ای' },
        { value: 'work', icon: 'briefcase', label: 'کار اداری، مدیریت و جلسات', desc: 'دوام، امنیت، کیبورد راحت و کار روزانه' },
        { value: 'student', icon: 'cap', label: 'دانشجویی و استفاده روزمره', desc: 'کلاس، تحقیق، وب‌گردی و قیمت به‌صرفه' },
        { value: 'ultrabook', icon: 'feather', label: 'سبک، باریک و همیشه در سفر', desc: 'وزن کم، کارکرد بی‌صدا و شارژدهی بالا' }
      ]
    },
    {
      id: 'budget',
      title: 'بازه بودجه مدنظر شما چقدر است؟',
      subtitle: 'بر اساس این گزینه، نزدیک‌ترین مدل‌های ارزشمند را اولویت می‌دهیم.',
      options: [
        { value: 'under40', icon: 'tag', label: 'اقتصادی · تا ۴۰ میلیون تومان', desc: 'بهترین عملکرد با هزینه منطقی' },
        { value: '40to65', icon: 'card', label: 'میان‌رده · ۴۰ تا ۶۵ میلیون تومان', desc: 'تعادل عالی بین قدرت و قیمت' },
        { value: '65to85', icon: 'sliders', label: 'حرفه‌ای · ۶۵ تا ۸۵ میلیون تومان', desc: 'سخت‌افزار قوی برای کارهای جدی' },
        { value: 'over85', icon: 'star', label: 'پرچم‌دار · بالای ۸۵ میلیون تومان', desc: 'بالاترین توان و کیفیت ساخت' },
        { value: 'any', icon: 'grid', label: 'فرقی ندارد', desc: 'فقط بهترین تطابق با نیازهایم را پیشنهاد بده' }
      ]
    },
    {
      id: 'power',
      title: 'چقدر قدرت پردازشی و حافظه نیاز دارید؟',
      subtitle: 'میزان سنگینی برنامه‌هایی که هم‌زمان اجرا می‌کنید.',
      options: [
        { value: 'light', icon: 'feather', label: 'سبک و روزمره', desc: 'آفیس، وب‌گردی، فیلم و کلاس آنلاین' },
        { value: 'mid', icon: 'laptop', label: 'متوسط و چندوظیفه‌ای', desc: 'رم ۱۶ گیگ و سرعت بالا برای چندین برنامه هم‌زمان' },
        { value: 'heavy', icon: 'compass', label: 'سنگین و گرافیکی', desc: 'گرافیک مجزا (RTX)، پردازنده قوی یا رم بالا' }
      ]
    },
    {
      id: 'portability',
      title: 'وزن و جابه‌جایی لپ‌تاپ چقدر مهم است؟',
      subtitle: 'آیا لپ‌تاپ بیشتر همراهتان است یا روی میز کار می‌ماند؟',
      options: [
        { value: 'high', icon: 'feather', label: 'خیلی مهم است', desc: 'زیاد حملش می‌کنم؛ سبک و جمع‌وجور باشد' },
        { value: 'medium', icon: 'briefcase', label: 'متعادل', desc: 'گاهی جابه‌جا می‌کنم؛ تعادل بین وزن و صفحه بزرگ' },
        { value: 'low', icon: 'grid', label: 'اهمیت کمی دارد', desc: 'بیشتر روی میز است؛ قدرت و نمایشگر اولویت دارد' }
      ]
    },
    {
      id: 'ecosystem',
      title: 'ترجیح شما برای سیستم‌عامل و برند چیست؟',
      subtitle: 'اگر محدودیتی ندارید، گزینه آخر بیشترین حق انتخاب را می‌دهد.',
      options: [
        { value: 'apple', icon: 'star', label: 'اپل (MacBook / macOS)', desc: 'شارژدهی طولانی، بی‌صدا و طراحی یکپارچه' },
        { value: 'windows', icon: 'laptop', label: 'ویندوز (ASUS، Lenovo، HP، Dell، MSI، Acer)', desc: 'تنوع مدل، سازگاری نرم‌افزاری و ارزش خرید' },
        { value: 'any', icon: 'grid', label: 'تفاوتی ندارد', desc: 'بهترین گزینه را بر اساس مشخصات انتخاب کن' }
      ]
    }
  ];

  const BUDGET_RANGES = {
    under40: { min: 0, max: 40000000, label: 'تا ۴۰ میلیون تومان' },
    '40to65': { min: 40000000, max: 65000000, label: '۴۰ تا ۶۵ میلیون تومان' },
    '65to85': { min: 65000000, max: 85000000, label: '۶۵ تا ۸۵ میلیون تومان' },
    over85: { min: 85000000, max: Infinity, label: 'بالای ۸۵ میلیون تومان' },
    any: { min: 0, max: Infinity, label: 'بدون محدودیت بودجه' }
  };

  let step = 0; // 0..QUESTIONS.length-1, or QUESTIONS.length for result view
  let answers = {};
  let lastResult = null;

  function root() {
    return document.getElementById('advisor');
  }

  function optionLabel(qId, val) {
    const q = QUESTIONS.find((x) => x.id === qId);
    const o = q && q.options.find((x) => x.value === val);
    return o ? o.label : '';
  }

  function hasGpu(p) {
    if (p.dedicated_gpu !== undefined && p.dedicated_gpu !== null) {
      return Number(p.dedicated_gpu) === 1;
    }
    return /rtx|gtx|radeon\s*rx|quadro/i.test(`${p.gpu || ''} ${p.specs || ''}`);
  }

  function getRamGb(p) {
    const n = Number(p.ram_gb || 0);
    if (n > 0) return n;
    const m = String(p.specs || '').match(/(?:رم|ram)\s*(\d+|[۰-۹]+)/i);
    if (!m) return 0;
    return Number(m[1].replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) || 0;
  }

  function getStorageGb(p) {
    return Number(p.storage_gb || 0);
  }

  function getWeightKg(p) {
    const n = Number(p.weight_kg || 0);
    return n > 0 ? n : 0;
  }

  function formatStorageLabel(gb) {
    const n = Number(gb || 0);
    if (!n) return '';
    return n >= 1024 && n % 1024 === 0 ? `${fa(n / 1024)} ترابایت SSD` : `${fa(n)} گیگ SSD`;
  }

  function isHighPower(p) {
    const ram = getRamGb(p);
    const cpuTxt = `${p.cpu || ''} ${p.name || ''} ${p.specs || ''}`;
    return hasGpu(p) || ram >= 18 || /i9|i7|ryzen\s*[79]|m3\s*pro|m3\s*max|ultra\s*7/i.test(cpuTxt);
  }

  function isPortable(p) {
    const w = getWeightKg(p);
    if (w > 0) return w <= 1.5;
    const txt = `${p.name || ''} ${p.display || ''} ${p.specs || ''}`;
    return /air|swift|carbon|سبک|بی‌صدا|13\.6|14/i.test(txt);
  }

  function isLargeDisplay(p) {
    const txt = `${p.display || ''} ${p.name || ''} ${p.specs || ''}`;
    return /15\.6|16|۱۶|۱۵|17/i.test(txt);
  }

  function buildStructuredSpecLine(p) {
    const parts = [];
    if (p.cpu) parts.push(p.cpu);
    if (p.gpu) parts.push(p.gpu);
    if (getRamGb(p) > 0) parts.push(`رم ${fa(getRamGb(p))} گیگ`);
    if (getStorageGb(p) > 0) parts.push(formatStorageLabel(getStorageGb(p)));
    if (p.display) parts.push(`نمایشگر ${p.display}`);
    if (getWeightKg(p) > 0) parts.push(`وزن ${fa(getWeightKg(p))} کیلوگرم`);
    if (parts.length) return parts;
    return String(p.specs || '').split('|').map((x) => x.trim()).filter(Boolean);
  }

  function budgetFit(price, budgetKey) {
    const r = BUDGET_RANGES[budgetKey] || BUDGET_RANGES.any;
    if (budgetKey === 'any') return { inRange: true, score: 10, diff: 0 };
    if (price >= r.min && price <= r.max) return { inRange: true, score: 42, diff: 0 };
    const dist = price < r.min ? (r.min - price) / Math.max(r.min, 1) : (price - r.max) / Math.max(r.max, 1);
    return { inRange: false, score: Math.max(-25, Math.round(18 - dist * 70)), diff: dist };
  }

  function computeRecommendation() {
    const list = Array.isArray(products) ? products : [];
    if (!list.length) return null;

    const cats = ['gaming', 'engineering', 'work', 'ultrabook', 'student'];
    const catScore = { gaming: 0, engineering: 0, work: 0, ultrabook: 0, student: 0 };

    // 1) امتیازدهی دسته‌بندی‌ها بر اساس پاسخ‌های کاربر
    if (answers.usage && catScore[answers.usage] !== undefined) {
      catScore[answers.usage] += 55;
      if (answers.usage === 'work') catScore.ultrabook += 16;
      if (answers.usage === 'ultrabook') catScore.work += 14;
      if (answers.usage === 'engineering') catScore.gaming += 10;
      if (answers.usage === 'gaming') catScore.engineering += 8;
    }

    if (answers.power === 'heavy') {
      catScore.gaming += 22;
      catScore.engineering += 22;
    } else if (answers.power === 'mid') {
      catScore.work += 14;
      catScore.ultrabook += 12;
      catScore.student += 12;
      catScore.engineering += 8;
    } else if (answers.power === 'light') {
      catScore.student += 22;
      catScore.ultrabook += 16;
      catScore.work += 8;
    }

    if (answers.portability === 'high') {
      catScore.ultrabook += 22;
      catScore.student += 14;
      catScore.work += 14;
      catScore.gaming -= 8;
    } else if (answers.portability === 'medium') {
      catScore.work += 8;
      catScore.engineering += 6;
      catScore.student += 6;
    } else if (answers.portability === 'low') {
      catScore.gaming += 18;
      catScore.engineering += 14;
    }

    // بررسی تطابق بودجه و برند در هر دسته‌بندی بر اساس محصولات واقعی
    for (const c of cats) {
      const catItems = list.filter((p) => p.category === c);
      if (!catItems.length) {
        catScore[c] -= 100;
        continue;
      }
      const hasStock = catItems.some((p) => p.stock > 0);
      if (hasStock) catScore[c] += 12;
      else catScore[c] -= 30;

      if (answers.budget && answers.budget !== 'any') {
        const bestBFit = Math.max(...catItems.map((p) => budgetFit(p.price, answers.budget).score));
        catScore[c] += Math.round(bestBFit * 0.65);
      }

      if (answers.ecosystem === 'apple') {
        if (catItems.some((p) => String(p.brand).toLowerCase() === 'apple')) catScore[c] += 26;
        else catScore[c] -= 14;
      } else if (answers.ecosystem === 'windows') {
        if (catItems.some((p) => String(p.brand).toLowerCase() !== 'apple')) catScore[c] += 18;
        else catScore[c] -= 18;
      }
    }

    const sortedCats = [...cats].sort((a, b) => catScore[b] - catScore[a]);
    const bestCategory = sortedCats.find((c) => list.some((p) => p.category === c)) || list[0].category;

    // 2) امتیازدهی تک‌تک لپ‌تاپ‌ها
    const scoredProducts = list.map((p) => {
      let score = 0;
      const reasons = [];
      const bFit = budgetFit(p.price, answers.budget || 'any');
      score += bFit.score;

      const isApple = String(p.brand || '').toLowerCase() === 'apple';
      const cm = catMeta(p.category);

      if (p.category === bestCategory) {
        score += 100;
        reasons.push(`قرارگرفته در دسته‌بندی برتر «${cm.label}» متناسب با نیاز شما`);
      } else if (roomOf(p.category) === roomOf(bestCategory)) {
        score += 22;
      }

      if (answers.budget && answers.budget !== 'any') {
        if (bFit.inRange) {
          reasons.push(`در بازه بودجه انتخابی شما (${BUDGET_RANGES[answers.budget].label})`);
        } else {
          const r = BUDGET_RANGES[answers.budget];
          if (p.price < r.min) reasons.push('با قیمتی اقتصادی‌تر از سقف بودجه شما');
        }
      }

      const ram = getRamGb(p);
      const storage = getStorageGb(p);
      const weight = getWeightKg(p);
      const gpuDedicated = hasGpu(p);

      if (answers.power === 'heavy') {
        if (gpuDedicated) {
          score += 28;
          reasons.push(`مجهز به کارت گرافیک مجزای ${p.gpu || 'قدرتمند'} برای رندر و بازی`);
        } else if (isHighPower(p)) {
          score += 18;
          reasons.push(`پردازنده قدرتمند ${p.cpu || ''} مناسب پردازش‌های سنگین`.trim());
        } else {
          score -= 10;
        }
        if (ram >= 32) {
          score += 14;
          reasons.push(`رم ${fa(ram)} گیگابایتی ایده‌آل برای پروژه‌های سنگین`);
        } else if (ram >= 16) {
          score += 6;
        }
        if (storage >= 1024) score += 6;
      } else if (answers.power === 'mid') {
        if (ram >= 16) {
          score += 16;
          reasons.push(`حافظه رم ${fa(ram)} گیگ مناسب برای اجرای روان چند برنامه هم‌زمان`);
        }
        if (storage >= 512) score += 6;
      } else if (answers.power === 'light') {
        if (!gpuDedicated) score += 12;
        if (isPortable(p)) reasons.push('کم‌مصرف، سریع و ایده‌آل برای کارهای روزمره');
      }

      if (answers.portability === 'high') {
        if (weight > 0 && weight <= 1.35) {
          score += 26;
          reasons.push(`بسیار سبک با وزن تنها ${fa(weight)} کیلوگرم برای حمل روزانه`);
        } else if (isPortable(p)) {
          score += 18;
          reasons.push(weight > 0 ? `طراحی سبک (${fa(weight)} کیلوگرم) و خوش‌دست` : 'طراحی سبک و خوش‌دست برای جابه‌جایی روزانه');
        } else if (weight >= 2.1 || gpuDedicated) {
          score -= 10;
        }
      } else if (answers.portability === 'medium') {
        if (weight > 0 && weight <= 1.8) score += 10;
      } else if (answers.portability === 'low') {
        if (gpuDedicated || isLargeDisplay(p)) {
          score += 14;
          reasons.push(p.display ? `نمایشگر ${p.display} و توان سخت‌افزاری عالی برای استفاده روی میز` : 'نمایشگر و توان سخت‌افزاری عالی برای استفاده ثابت روی میز');
        }
      }

      if (answers.ecosystem === 'apple') {
        if (isApple) {
          score += 36;
          reasons.push('مطابق با ترجیح شما برای اکوسیستم Apple / macOS');
        } else {
          score -= 22;
        }
      } else if (answers.ecosystem === 'windows') {
        if (!isApple) {
          score += 26;
          reasons.push(`سازگار با اکوسیستم ویندوز و برند معتبر ${p.brand}`);
        } else {
          score -= 22;
        }
      }

      if (p.stock > 0) {
        score += 30;
      } else {
        score -= 60;
      }
      score += Number(p.rate || 0) * 3;

      if (reasons.length < 3) {
        reasons.push(`امتیاز ${fa(p.rate)} از ۵ و ${p.stock > 0 ? 'موجود در انبار برای ارسال سریع' : 'امکان بررسی مدل‌های مشابه'}`);
      }

      return { product: p, score, reasons: reasons.slice(0, 4) };
    });

    const inBestCat = scoredProducts
      .filter((x) => x.product.category === bestCategory)
      .sort((a, b) => b.score - a.score);

    const bestPick = inBestCat[0] || scoredProducts.sort((a, b) => b.score - a.score)[0];
    const alternatives = scoredProducts
      .filter((x) => x.product.id !== bestPick.product.id)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    return {
      bestCategory,
      catMeta: catMeta(bestCategory),
      bestPick,
      alternatives
    };
  }

  function render() {
    const el = root();
    if (!el) return;

    const total = QUESTIONS.length;
    const isResult = step >= total;

    if (!isResult) {
      const q = QUESTIONS[step];
      const currentVal = answers[q.id];
      const pct = Math.round(((step + 1) / total) * 100);
      const answeredCount = Object.keys(answers).length;

      el.innerHTML = `
        <div class="container">
          <div class="advisor-shell">
            <div class="advisor-head">
              <div>
                <span class="advisor-kicker">${svgIcon('help', 'ui-ic ui-ic-xs')}<span>مشاوره تخصصی خرید</span></span>
                <h2 tabindex="-1">کدام لپ‌تاپ برای شما <span class="grad">بهتر</span> است؟</h2>
                <p>به ۵ سوال کوتاه پاسخ دهید تا بهترین دسته‌بندی و مناسب‌ترین مدل را بر اساس نیاز و بودجه‌تان پیشنهاد دهیم.</p>
              </div>
              <div class="advisor-step-label">سوال ${fa(step + 1)} از ${fa(total)}</div>
            </div>

            <div class="advisor-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
              <span style="transform:scaleX(${pct / 100})"></span>
            </div>

            <div class="advisor-stage">
              <div class="advisor-q-head">
                <h3>${esc(q.title)}</h3>
                <p>${esc(q.subtitle)}</p>
              </div>

              <div class="advisor-options" role="radiogroup" aria-label="${esc(q.title)}">
                ${q.options
                  .map(
                    (o) => `
                  <button type="button"
                    class="advisor-opt ${currentVal === o.value ? 'selected' : ''}"
                    role="radio"
                    aria-checked="${currentVal === o.value}"
                    data-adv-opt="${esc(o.value)}">
                    <span class="advisor-opt-ic">${svgIcon(o.icon, 'ui-ic')}</span>
                    <span class="advisor-opt-text">
                      <strong>${esc(o.label)}</strong>
                      <small>${esc(o.desc)}</small>
                    </span>
                    <span class="advisor-opt-check" aria-hidden="true">${currentVal === o.value ? svgIcon('check', 'ui-ic ui-ic-sm') : ''}</span>
                  </button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="advisor-foot">
              <button type="button" class="btn ghost" data-adv-prev ${step === 0 ? 'disabled' : ''}>
                ${svgIcon('arrow-right', 'ui-ic ui-ic-sm')}
                <span>سوال قبلی</span>
              </button>
              <div class="advisor-foot-actions">
                ${answeredCount > 0 ? `<button type="button" class="advisor-reset-link" data-adv-reset>شروع مجدد</button>` : ''}
                <button type="button" class="btn primary" data-adv-next ${!currentVal ? 'disabled' : ''}>
                  <span>${step === total - 1 ? 'مشاهده پیشنهاد تخصصی' : 'سوال بعدی'}</span>
                  ${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}
                </button>
              </div>
            </div>
          </div>
        </div>`;
      return;
    }

    // صفحه نتیجه
    lastResult = computeRecommendation();
    if (!lastResult) {
      el.innerHTML = `
        <div class="container">
          <div class="advisor-shell advisor-empty">
            <h2 tabindex="-1">در حال حاضر محصولی برای پیشنهاد موجود نیست</h2>
            <p>لطفاً کمی بعد دوباره تلاش کنید یا با کارشناسان ما تماس بگیرید.</p>
            <button type="button" class="btn ghost" data-adv-reset>بازگشت به سوال اول</button>
          </div>
        </div>`;
      return;
    }

    const { bestCategory, catMeta: cm, bestPick, alternatives } = lastResult;
    const p = bestPick.product;
    const room = roomOf(p.category);
    const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
    const savings = p.old_price > p.price ? p.old_price - p.price : 0;
    const specs = buildStructuredSpecLine(p);
    const summaryParts = [
      optionLabel('usage', answers.usage),
      BUDGET_RANGES[answers.budget]?.label,
      optionLabel('power', answers.power),
      optionLabel('portability', answers.portability),
      optionLabel('ecosystem', answers.ecosystem)
    ].filter(Boolean);

    el.innerHTML = `
      <div class="container">
        <div class="advisor-shell advisor-result" data-room="${room}">
          <div class="advisor-head">
            <div>
              <span class="advisor-kicker">${svgIcon('check', 'ui-ic ui-ic-xs')}<span>نتیجه مشاوره تخصصی</span></span>
              <h2 tabindex="-1">بهترین دسته‌بندی برای شما: <span class="advisor-cat-name">${esc(cm.label)}</span></h2>
              <p>${esc(cm.fit)}</p>
            </div>
            <div class="advisor-head-btns">
              <button type="button" class="btn ghost" data-adv-cat="${esc(bestCategory)}">
                ${svgIcon(cm.icon, 'ui-ic ui-ic-sm')}
                <span>همه مدل‌های ${esc(cm.label)}</span>
              </button>
            </div>
          </div>

          <div class="advisor-summary">
            <span class="advisor-summary-label">پاسخ‌های شما:</span>
            <span class="advisor-summary-items">${summaryParts.map((s) => esc(s)).join(' <span aria-hidden="true">·</span> ')}</span>
            <button type="button" class="advisor-reset-link" data-adv-edit>تغییر پاسخ‌ها</button>
          </div>

          <article class="advisor-pick" data-room="${room}">
            <div class="advisor-pick-media" data-room="${room}">
              ${p.stock <= 0 ? '<span class="off advisor-tag" style="background:#667085">ناموجود</span>' : off > 0 ? `<span class="off advisor-tag">${fa(off)}٪ تخفیف</span>` : ''}
              ${p.image ? `<img class="photo" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ''}
              <div class="advisor-pick-scrim"></div>
              <div class="advisor-pick-cap">
                <span>${svgIcon(cm.icon, 'ui-ic ui-ic-sm')}<span>پیشنهاد اول در ${esc(cm.room)}</span></span>
                <span>${esc(p.brand)}</span>
              </div>
            </div>

            <div class="advisor-pick-body">
              <div class="advisor-pick-meta">
                <span>${esc(p.brand)}</span>
                <span aria-hidden="true">·</span>
                <span>${esc(cm.label)}</span>
                <span aria-hidden="true">·</span>
                <span class="pp-rating-inline">${svgIcon('star', 'ui-ic ui-ic-xs')}<span>${fa(p.rate)} از ۵</span></span>
              </div>
              <h3><a href="/product/${p.id}" data-adv-open="${p.id}">${esc(p.name)}</a></h3>
              ${specs.length ? `<p class="advisor-pick-specs">${specs.map((x) => esc(x)).join(' · ')}</p>` : ''}

              <ul class="advisor-reasons">
                ${bestPick.reasons.map((r) => `<li>${svgIcon('check', 'ui-ic ui-ic-xs')}<span>${esc(r)}</span></li>`).join('')}
              </ul>

              <div class="advisor-pick-price">
                <div>
                  ${p.old_price > p.price ? `<span class="old">${fa(p.old_price)} تومان</span>` : ''}
                  <strong>${fa(p.price)} <span>تومان</span></strong>
                </div>
                ${savings > 0 ? `<span class="advisor-save">سود شما: ${fa(savings)} تومان</span>` : ''}
              </div>

              <div class="advisor-pick-actions">
                <button type="button" class="add-btn advisor-add-btn" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart(${p.id},false)">
                  ${p.stock <= 0 ? 'ناموجود' : `${svgIcon('bag', 'ui-ic ui-ic-sm')}<span>افزودن به سبد خرید</span>`}
                </button>
                <button type="button" class="btn ghost" data-adv-open="${p.id}">
                  <span>مشاهده صفحه محصول</span>
                  ${svgIcon('arrow-left', 'ui-ic ui-ic-sm')}
                </button>
              </div>
            </div>
          </article>

          ${alternatives.length ? `
          <div class="advisor-alts">
            <div class="advisor-alts-head">
              <h3>گزینه‌های جایگزین پیشنهادی</h3>
              <button type="button" class="advisor-reset-link" data-adv-reset>شروع مجدد مشاوره</button>
            </div>
            <div class="advisor-alts-grid">
              ${alternatives
                .map(({ product: a, reasons: ar }) => {
                  const am = catMeta(a.category);
                  return `
                  <article class="advisor-alt-card" data-room="${roomOf(a.category)}" data-adv-open="${a.id}">
                    <div class="advisor-alt-info">
                      <div class="advisor-alt-meta">${esc(a.brand)} <span aria-hidden="true">·</span> ${esc(am.label)} <span aria-hidden="true">·</span> ${svgIcon('star', 'ui-ic ui-ic-xs')}<span>${fa(a.rate)}</span></div>
                      <h4>${esc(a.name)}</h4>
                      <p>${esc(ar[0] || am.fit)}</p>
                    </div>
                    <div class="advisor-alt-side">
                      <strong>${fa(a.price)} <small>تومان</small></strong>
                      <button type="button" class="pp-rel-add" ${a.stock <= 0 ? 'disabled' : ''} onclick="event.stopPropagation();addToCart(${a.id},false)">
                        ${a.stock <= 0 ? 'ناموجود' : `${svgIcon('plus', 'ui-ic ui-ic-xs')}<span>افزودن</span>`}
                      </button>
                    </div>
                  </article>`;
                })
                .join('')}
            </div>
          </div>` : ''}
        </div>
      </div>`;
  }

  function handleClick(e) {
    const opt = e.target.closest('[data-adv-opt]');
    if (opt) {
      const q = QUESTIONS[step];
      if (!q) return;
      answers[q.id] = opt.dataset.advOpt;
      // انتخاب گزینه: انتقال روان به سوال بعدی (در سوال آخر با کلیک دکمه یا خودکار)
      if (step < QUESTIONS.length - 1) {
        render();
        setTimeout(() => {
          if (answers[q.id] === opt.dataset.advOpt && step < QUESTIONS.length - 1) {
            step++;
            render();
          }
        }, 160);
      } else {
        render();
      }
      return;
    }

    if (e.target.closest('[data-adv-next]')) {
      const q = QUESTIONS[step];
      if (q && !answers[q.id]) return;
      step = Math.min(step + 1, QUESTIONS.length);
      render();
      if (step >= QUESTIONS.length) {
        root()?.querySelector('h2')?.focus({ preventScroll: true });
      }
      return;
    }

    if (e.target.closest('[data-adv-prev]')) {
      step = Math.max(0, step - 1);
      render();
      return;
    }

    if (e.target.closest('[data-adv-edit]')) {
      step = 0;
      render();
      root()?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (e.target.closest('[data-adv-reset]')) {
      answers = {};
      step = 0;
      lastResult = null;
      render();
      root()?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const catBtn = e.target.closest('[data-adv-cat]');
    if (catBtn) {
      const c = catBtn.dataset.advCat;
      if (typeof setCat === 'function') setCat(c);
      document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const openBtn = e.target.closest('[data-adv-open]');
    if (openBtn && !e.target.closest('.pp-rel-add')) {
      e.preventDefault();
      if (typeof openProduct === 'function') openProduct(Number(openBtn.dataset.advOpen));
    }
  }

  function openAdvisor() {
    window.location.href = '/advice';
  }

  window.openAdvisor = openAdvisor;
  window.advisorRefresh = () => render();

  function bind() {
    const el = root();
    if (!el || el.dataset.advBound) return;
    el.dataset.advBound = '1';
    el.addEventListener('click', handleClick);
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
