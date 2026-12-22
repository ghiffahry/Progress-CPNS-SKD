(function () {
  'use strict';

  const Core = window.DashboardCore;
  const raw = window.TO_DATA;

  if (!Core || !raw) {
    const main = document.getElementById('main');
    if (main) {
      main.innerHTML = '<div class="empty-state">Gagal memuat data atau core.js. Pastikan file dashboard lengkap.</div>';
    }
    return;
  }

  const people = (raw.people || []).map(function (person) {
    return {
      id: String(person.id || '').toLowerCase(),
      name: String(person.name || person.id || ''),
      initials: String(person.initials || String(person.name || '?').charAt(0).toUpperCase()),
      icon: String(person.icon || '')
    };
  });
  const thresholds = Object.assign({ twk: 100, tiu: 100, tkp: 200, total: 420 }, raw.meta && raw.meta.thresholds);
  const declaredProviders = Array.isArray(raw.meta && raw.meta.providers) && raw.meta.providers.length
    ? raw.meta.providers.map(function (name) { return String(name).trim(); }).filter(Boolean)
    : ['Al Faiz', 'Viracun'];
  const MAX_TOTAL = Core.SCORE_RULES.twk.max + Core.SCORE_RULES.tiu.max + Core.SCORE_RULES.tkp.max;
  const baseValidation = Core.validateRecords(raw.records || [], raw.people || []);
  const invalidBase = new Set(baseValidation.invalidIndexes);
  const baseRecordsRaw = (raw.records || []).filter(function (record, index) {
    return !invalidBase.has(index);
  });
  const basePracticeValidation = Core.validatePracticeSessions(raw.practiceSessions || [], raw.people || []);
  const invalidBasePractice = new Set(basePracticeValidation.invalidIndexes);
  const basePracticeRaw = (raw.practiceSessions || []).filter(function (session, index) {
    return !invalidBasePractice.has(index);
  });
  const LOCAL_RECORDS_KEY = 'skd-cpns-records-v1';
  const LOCAL_PRACTICE_KEY = 'skd-cpns-practice-v1';
  let loadedIssues = [];
  let localRecordsRaw = readLocalRecords();
  let localPracticeRaw = readLocalPractice();
  let allRecords = compileRecords();
  let allPractices = compilePractices();
  const rootStyles = getComputedStyle(document.documentElement);
  const COLORS = {
    ghiffary: rootStyles.getPropertyValue('--ghiffary').trim() || '#5a3a2e',
    nadyya: rootStyles.getPropertyValue('--nadyya').trim() || '#c25a75',
    red: rootStyles.getPropertyValue('--red').trim() || '#b23a48'
  };
  const FALLBACK_COLORS = ['#5a3a2e', '#c25a75', '#8a6f4d', '#4f6b5d'];
  const TODO_KEY = 'skd-cpns-todos-v1';
  const LOG_LIMIT = 5;

  const ENTRY_FIELD_IDS = {
    personId: 'entry-person',
    date: 'entry-date',
    provider: 'entry-provider',
    packageName: 'entry-package',
    twk: 'entry-twk',
    tiu: 'entry-tiu',
    tkp: 'entry-tkp',
    durationMin: 'entry-duration'
  };

  const PRACTICE_FIELD_IDS = {
    personId: 'practice-person',
    date: 'practice-date',
    name: 'practice-name',
    substance: 'practice-substance',
    subtest: 'practice-subtest',
    score: 'practice-score'
  };

  const state = {
    personId: 'all',
    provider: 'all',
    period: 'all',
    metric: 'total',
    sortKey: 'date',
    sortDir: 'desc',
    search: '',
    openRecordId: null,
    logExpanded: false,
    practiceExpanded: false
  };

  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const fmt1 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmt0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
  let lastRecords = [];
  let trendMeta = null;
  let todos = readTodos();

  function $(selector) {
    return document.querySelector(selector);
  }

  function compileRecords() {
    return Core.normalizeRecords(baseRecordsRaw.concat(localRecordsRaw));
  }

  function compilePractices() {
    return Core.normalizePracticeSessions(basePracticeRaw.concat(localPracticeRaw));
  }

  function providerList() {
    const fromRecords = allRecords.map(function (record) { return record.provider; });
    return Array.from(new Set(declaredProviders.concat(fromRecords))).filter(Boolean)
      .sort(function (a, b) { return a.localeCompare(b, 'id'); });
  }

  function readLocalRecords() {
    let stored = null;
    try {
      stored = window.localStorage.getItem(LOCAL_RECORDS_KEY);
    } catch (error) {
      return [];
    }
    if (!stored) return [];
    let parsed = null;
    try {
      parsed = JSON.parse(stored);
    } catch (error) {
      loadedIssues.push('Data lokal di browser tidak bisa dibaca dan diabaikan.');
      return [];
    }
    if (!Array.isArray(parsed)) {
      loadedIssues.push('Format data lokal di browser tidak dikenali dan diabaikan.');
      return [];
    }
    const check = Core.validateRecords(parsed, people);
    if (!check.ok) {
      check.errors.slice(0, 3).forEach(function (error) {
        const where = error.index !== null ? 'baris ' + (error.index + 1) : 'data';
        loadedIssues.push('Data lokal ' + where + ': ' + error.message);
      });
      if (check.errors.length > 3) {
        loadedIssues.push('... dan ' + (check.errors.length - 3) + ' masalah lain pada data lokal.');
      }
      const invalid = new Set(check.invalidIndexes);
      const valid = parsed.filter(function (item, index) { return !invalid.has(index); });
      try {
        window.localStorage.setItem(LOCAL_RECORDS_KEY, JSON.stringify(valid));
      } catch (error) {
        return valid;
      }
      return valid;
    }
    return parsed;
  }

  function saveLocalRecords() {
    try {
      if (localRecordsRaw.length) {
        window.localStorage.setItem(LOCAL_RECORDS_KEY, JSON.stringify(localRecordsRaw));
      } else {
        window.localStorage.removeItem(LOCAL_RECORDS_KEY);
      }
    } catch (error) {
      return;
    }
  }

  function readLocalPractice() {
    let stored = null;
    try {
      stored = window.localStorage.getItem(LOCAL_PRACTICE_KEY);
    } catch (error) {
      return [];
    }
    if (!stored) return [];
    let parsed = null;
    try {
      parsed = JSON.parse(stored);
    } catch (error) {
      loadedIssues.push('Data latihan lokal di browser tidak bisa dibaca dan diabaikan.');
      return [];
    }
    if (!Array.isArray(parsed)) {
      loadedIssues.push('Format data latihan lokal di browser tidak dikenali dan diabaikan.');
      return [];
    }
    const check = Core.validatePracticeSessions(parsed, people);
    if (!check.ok) {
      check.errors.slice(0, 3).forEach(function (error) {
        const where = error.index !== null ? 'baris ' + (error.index + 1) : 'data';
        loadedIssues.push('Data latihan lokal ' + where + ': ' + error.message);
      });
      if (check.errors.length > 3) {
        loadedIssues.push('... dan ' + (check.errors.length - 3) + ' masalah lain pada data latihan lokal.');
      }
      const invalid = new Set(check.invalidIndexes);
      const valid = parsed.filter(function (item, index) { return !invalid.has(index); });
      try {
        window.localStorage.setItem(LOCAL_PRACTICE_KEY, JSON.stringify(valid));
      } catch (error) {
        return valid;
      }
      return valid;
    }
    return parsed;
  }

  function saveLocalPractice() {
    try {
      if (localPracticeRaw.length) {
        window.localStorage.setItem(LOCAL_PRACTICE_KEY, JSON.stringify(localPracticeRaw));
      } else {
        window.localStorage.removeItem(LOCAL_PRACTICE_KEY);
      }
    } catch (error) {
      return;
    }
  }

  function renderDataIssues() {
    const box = $('#data-issues');
    if (!box) return;
    const issues = [];
    if (baseValidation.errors.length) {
      baseValidation.errors.slice(0, 4).forEach(function (error) {
        const where = error.index !== null ? 'baris ' + (error.index + 1) + ' ' : '';
        issues.push('data.js ' + where + ': ' + error.message);
      });
      if (baseValidation.errors.length > 4) {
        issues.push('... dan ' + (baseValidation.errors.length - 4) + ' masalah lain di data.js.');
      }
    }
    if (basePracticeValidation.errors.length) {
      basePracticeValidation.errors.slice(0, 4).forEach(function (error) {
        const where = error.index !== null ? 'baris ' + (error.index + 1) + ' ' : '';
        issues.push('data.js latihan ' + where + ': ' + error.message);
      });
      if (basePracticeValidation.errors.length > 4) {
        issues.push('... dan ' + (basePracticeValidation.errors.length - 4) + ' masalah lain pada sesi latihan data.js.');
      }
    }
    loadedIssues.forEach(function (message) { issues.push(message); });
    if (!issues.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = '<strong>Sebagian data dilewati.</strong><ul>' + issues.map(function (message) {
      return '<li>' + esc(message) + '</li>';
    }).join('') + '</ul>';
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function num(value, digits) {
    if (value === null || value === undefined || !Number.isFinite(value)) return '-';
    return digits === 0 ? fmt0.format(value) : fmt1.format(value);
  }

  function signed(value, digits) {
    if (value === null || value === undefined || !Number.isFinite(value)) return '-';
    const text = num(Math.abs(value), digits === undefined ? 1 : digits);
    return (value > 0 ? '+' : value < 0 ? '-' : '') + text;
  }

  function parseDate(iso) {
    return new Date(String(iso) + 'T00:00:00');
  }

  function fmtDateLong(iso) {
    if (!iso) return '-';
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(parseDate(iso));
  }

  function fmtDateShort(iso) {
    if (!iso) return '-';
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(parseDate(iso));
  }

  function fmtMonth(ym) {
    return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(parseDate(ym + '-01'));
  }

  function personById(id) {
    return people.find(function (person) { return person.id === id; }) || null;
  }

  function colorFor(id) {
    if (COLORS[id]) return COLORS[id];
    const index = people.findIndex(function (person) { return person.id === id; });
    return FALLBACK_COLORS[(index < 0 ? 0 : index) % FALLBACK_COLORS.length];
  }

  function shapeFor(id) {
    const index = people.findIndex(function (person) { return person.id === id; });
    return index === 1 ? 'diamond' : 'circle';
  }

  function nameFor(id) {
    const person = personById(id);
    return person ? person.name : id;
  }

  function avatarFor(person) {
    if (person && person.icon) {
      return '<img class="person-avatar" src="' + esc(person.icon) + '" alt="" width="42" height="42">';
    }
    return '<span class="person-avatar" aria-hidden="true">' + esc(person ? person.initials : '?') + '</span>';
  }

  function personMarkFor(personId) {
    const person = personById(personId);
    if (person && person.icon) {
      return '<img class="person-icon" src="' + esc(person.icon) + '" alt="" width="22" height="22">';
    }
    return '<span class="person-dot" style="background:' + colorFor(personId) + '"></span>';
  }

  function activePeople() {
    return people.filter(function (person) {
      return state.personId === 'all' || state.personId === person.id;
    });
  }

  function bySeqAsc(a, b) {
    return (a.seq || 0) - (b.seq || 0) || a.id.localeCompare(b.id);
  }

  function durationText(value) {
    return value === null || value === undefined ? '-' : value + ' mnt';
  }

  function statusShortText(status) {
    if (status.pass) return 'Sesuai target';
    const sub = status.failed.filter(function (label) { return label !== 'Total'; });
    if (!sub.length) return 'Kurang: Total';
    if (sub.length === 1) return 'Kurang: ' + sub[0];
    if (sub.length === 2) return 'Kurang: ' + sub.join(', ');
    if (sub.length === 3 && status.failed.length === 3) return 'Kurang: 3 subtes';
    return 'Kurang: 4 target';
  }

  function statusBadge(status, small) {
    const cls = status.pass ? 'pass' : 'fail';
    const label = statusShortText(status);
    const full = status.pass ? 'Memenuhi target pribadi' : 'Belum memenuhi target: ' + status.failed.join(', ');
    return '<span class="status-badge ' + cls + (small ? ' small' : '') + '" title="' + esc(full) +
      '" aria-label="' + esc(full) + '">' + esc(label) + '</span>';
  }

  function buildSparkline(rows, color) {
    const width = 132;
    const height = 44;
    const padX = 5;
    const padY = 6;
    const totals = rows.map(function (row) { return row.total; });
    const min = Math.min.apply(null, totals);
    const max = Math.max.apply(null, totals);
    const span = max - min || 1;
    const points = rows.map(function (row, index) {
      const x = rows.length === 1
        ? width / 2
        : padX + (index * (width - padX * 2)) / (rows.length - 1);
      const ratio = (row.total - min) / span;
      const y = rows.length === 1 ? height / 2 : padY + (1 - ratio) * (height - padY * 2);
      return [x, y];
    });
    const line = points.map(function (point, index) {
      return (index ? 'L' : 'M') + point[0].toFixed(1) + ' ' + point[1].toFixed(1);
    }).join(' ');
    const area = line + ' L' + width + ' ' + height + ' L0 ' + height + ' Z';
    const last = points[points.length - 1];
    return '<svg class="sparkline" viewBox="0 0 ' + width + ' ' + height + '" aria-hidden="true" style="color:' + color + '">' +
      '<path class="spark-area" d="' + area + '"></path>' +
      '<path class="spark-line" d="' + line + '"></path>' +
      '<circle class="spark-dot" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.6"></circle>' +
      '</svg>';
  }

  function renderPersonCards(records) {
    const grid = $('#ringkasan');
    const signal = $('#signal-card');
    grid.querySelectorAll('.person-card').forEach(function (card) { card.remove(); });

    let html = '';
    people.forEach(function (person) {
      if (state.personId !== 'all' && state.personId !== person.id) return;
      const color = colorFor(person.id);
      const summary = Core.personSummary(records, person.id, thresholds);
      const avatar = avatarFor(person);

      if (!summary.count) {
        html += '<article class="person-card" data-person="' + esc(person.id) + '" style="--person-color:' + color + '">' +
          '<div class="person-head"><div class="person-identity">' + avatar +
          '<div><h3 class="person-name">' + esc(person.name) + '</h3><p class="person-meta">0 TO pada filter ini</p></div></div></div>' +
          '<div class="empty-state">Belum ada record untuk peserta ini pada filter yang dipilih.</div></article>';
        return;
      }

      const latest = summary.latest;
      const latestGap = latest.total - thresholds.total;
      const recentFiveCount = Math.min(5, summary.count);
      const deltaClass = summary.deltaAvg !== null && summary.deltaAvg < 0 ? ' is-negative' : '';
      const gapClass = latestGap < 0 ? ' is-negative' : '';
      const deltaText = summary.deltaAvg === null
        ? '- <small>butuh 4 TO</small>'
        : signed(summary.deltaAvg) + ' <small>poin</small>';
      const trendLabel = summary.trendWindowSize
        ? 'Tren ' + summary.trendWindowSize + ' vs ' + summary.trendWindowSize
        : 'Tren awal vs akhir';

      html += '<article class="person-card" data-person="' + esc(person.id) + '" style="--person-color:' + color + '">' +
        '<div class="person-head">' +
          '<div class="person-identity">' + avatar +
            '<div><h3 class="person-name">' + esc(person.name) + '</h3>' +
            '<p class="person-meta">' + summary.count + ' TO / ' + summary.passLast5Count + ' lolos dari ' + recentFiveCount + ' terakhir</p></div>' +
          '</div>' +
          statusBadge(summary.latestStatus, true) +
        '</div>' +
        '<div class="person-main">' +
          '<div><span class="big-label">Rata-rata ' + summary.count + ' TO</span>' +
            '<p class="big-value">' + num(summary.avgTotal, 1) + '<small>/ ' + MAX_TOTAL + '</small></p>' +
            '<p class="big-sub">Terakhir ' + latest.total + (latest.date ? ' pada ' + fmtDateShort(latest.date) : ' (tanggal tidak dicatat)') + '</p>' +
          '</div>' +
          buildSparkline(summary.rows, color) +
        '</div>' +
        '<div class="person-stats">' +
          '<div><span class="stat-label">Terbaik</span><span class="stat-value">' + summary.best + '</span></div>' +
          '<div><span class="stat-label">Gap terakhir ke ' + thresholds.total + '</span><span class="stat-value' + gapClass + '">' + signed(latestGap) + '</span></div>' +
          '<div><span class="stat-label">Durasi rata-rata</span><span class="stat-value">' + (summary.avgDuration === null ? '-' : num(summary.avgDuration, 1) + ' <small>mnt</small>') + '</span></div>' +
          '<div><span class="stat-label">' + trendLabel + '</span><span class="stat-value' + deltaClass + '">' + deltaText + '</span></div>' +
        '</div>' +
      '</article>';
    });

    signal.insertAdjacentHTML('beforebegin', html);
  }

  function renderSignals(records) {
    const list = $('#signal-list');
    const insights = Core.buildInsights(records, activePeople(), thresholds);
    if (!insights.length) {
      list.innerHTML = '<li class="signal-empty">Belum ada catatan. Filter ini belum punya record.</li>';
      return;
    }
    list.innerHTML = insights.map(function (item) {
      return '<li><span class="signal-tag">' + esc(item.tag) + '</span><p class="signal-text">' + esc(item.text) + '</p></li>';
    }).join('');
  }

  function setChartEmpty(wrap, svg, message) {
    const old = wrap.querySelector('.chart-empty');
    if (old) old.remove();
    if (message) {
      svg.hidden = true;
      const div = document.createElement('div');
      div.className = 'chart-empty';
      div.textContent = message;
      wrap.appendChild(div);
      return true;
    }
    svg.hidden = false;
    return false;
  }

  function hideTooltip(tooltip) {
    if (tooltip) {
      tooltip.hidden = true;
      tooltip.style.left = '';
      tooltip.style.top = '';
    }
  }

  function hideTrendOverlay() {
    hideTooltip($('#trend-tooltip'));
    const cross = $('#trend-chart .crosshair');
    if (cross) cross.setAttribute('visibility', 'hidden');
  }

  function niceScale(values, targetCount) {
    let min = Math.min.apply(null, values);
    let max = Math.max.apply(null, values);
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return { min: 0, max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
    }
    if (min === max) {
      const pad = Math.max(1, Math.abs(min) * 0.08);
      min -= pad;
      max += pad;
    }
    const span = max - min;
    let lo = min - span * 0.1;
    let hi = max + span * 0.1;
    const rawStep = (hi - lo) / Math.max(1, (targetCount || 5) - 1);
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    lo = Math.max(0, Math.floor(lo / step) * step);
    hi = Math.ceil(hi / step) * step;
    const ticks = [];
    for (let value = lo; value <= hi + step * 0.5; value += step) {
      ticks.push(Number(value.toFixed(6)));
      if (ticks.length > 24) break;
    }
    return { min: lo, max: hi, step: step, ticks: ticks };
  }

  function formatTick(value, step) {
    if (step < 1 || Math.abs(step - Math.round(step)) > 1e-9) return num(value, 1);
    return num(value, 0);
  }

  function pointMarkup(x, y, personId, attrs, radius) {
    const r = radius || 4.8;
    const color = colorFor(personId);
    const extra = attrs || '';
    if (shapeFor(personId) === 'diamond') {
      return '<rect class="point" x="' + (x - r).toFixed(2) + '" y="' + (y - r).toFixed(2) +
        '" width="' + (r * 2).toFixed(2) + '" height="' + (r * 2).toFixed(2) +
        '" transform="rotate(45 ' + x.toFixed(2) + ' ' + y.toFixed(2) + ')" fill="' + color + '" ' + extra + '></rect>';
    }
    return '<circle class="point" cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + r +
      '" fill="' + color + '" ' + extra + '></circle>';
  }

  function svgPoint(svg, event) {
    const rect = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    return {
      x: ((event.clientX - rect.left) / (rect.width || 1)) * (view.width || rect.width),
      y: ((event.clientY - rect.top) / (rect.height || 1)) * (view.height || rect.height)
    };
  }

  function placeTooltip(tooltip, wrap, meta, svgX, svgY) {
    const rect = wrap.getBoundingClientRect();
    tooltip.hidden = false;
    const tw = tooltip.offsetWidth;
    const th = tooltip.offsetHeight;
    const px = (svgX / meta.width) * rect.width;
    const py = (svgY / meta.height) * rect.height;
    let left = px - tw / 2;
    left = Math.max(8, Math.min(rect.width - tw - 8, left));
    let top = py - th - 14;
    if (top < 8) top = py + 16;
    top = Math.max(8, Math.min(rect.height - th - 8, top));
    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }

  function renderTrend(records, options) {
    const animate = !options || options.animate !== false;
    const wrap = $('#trend-wrap');
    const svg = $('#trend-chart');
    const legend = $('#trend-legend');
    hideTrendOverlay();

    const series = activePeople().map(function (person) {
      return {
        person: person,
        color: colorFor(person.id),
        rows: records.filter(function (record) { return record.personId === person.id; }).slice().sort(bySeqAsc)
      };
    }).filter(function (item) { return item.rows.length; });

    if (!series.length) {
      trendMeta = null;
      svg.innerHTML = '';
      legend.innerHTML = '';
      setChartEmpty(wrap, svg, 'Tidak ada record untuk filter ini. Ubah peserta, provider, atau periode.');
      return;
    }
    setChartEmpty(wrap, svg, null);

    const metric = state.metric;
    const metricInfo = Core.METRICS[metric];
    const target = thresholds[metricInfo.thresholdKey];
    const width = Math.max(320, Math.round(wrap.clientWidth || 640));
    const height = Math.max(240, Math.round(wrap.clientHeight || 326));
    const margin = { top: 24, right: 64, bottom: 38, left: 48 };
    const plotW = Math.max(40, width - margin.left - margin.right);
    const plotH = Math.max(40, height - margin.top - margin.bottom);
    const left = margin.left;
    const top = margin.top;
    const bottom = top + plotH;
    const right = left + plotW;

    const maxLen = Math.max.apply(null, series.map(function (item) { return item.rows.length; }));
    const xForSlot = function (slot) {
      if (maxLen <= 1) return left + plotW / 2;
      return left + (slot / (maxLen - 1)) * plotW;
    };

    const values = series.flatMap(function (item) {
      return item.rows.map(function (record) { return record[metric]; });
    }).concat([target]);
    const scale = niceScale(values, width < 560 ? 4 : 5);
    const yForValue = function (value) {
      return top + (1 - (value - scale.min) / (scale.max - scale.min)) * plotH;
    };

    const parts = [];
    scale.ticks.forEach(function (tick) {
      const y = yForValue(tick);
      parts.push('<line class="grid-line" x1="' + left + '" x2="' + right + '" y1="' + y.toFixed(2) + '" y2="' + y.toFixed(2) + '"></line>');
      parts.push('<text class="axis-label" x="' + (left - 8) + '" y="' + y.toFixed(2) + '" text-anchor="end" dominant-baseline="middle">' +
        esc(formatTick(tick, scale.step)) + '</text>');
    });

    parts.push('<line class="axis-line" x1="' + left + '" x2="' + right + '" y1="' + bottom + '" y2="' + bottom + '"></line>');
    for (let slot = 0; slot < maxLen; slot += 1) {
      const x = xForSlot(slot);
      parts.push('<line class="axis-line" x1="' + x.toFixed(2) + '" x2="' + x.toFixed(2) + '" y1="' + bottom + '" y2="' + (bottom + 4) + '"></line>');
      parts.push('<text class="axis-label" x="' + x.toFixed(2) + '" y="' + (bottom + 20) + '" text-anchor="middle">' +
        esc('TO ' + (slot + 1)) + '</text>');
    }

    const targetY = yForValue(target);
    const targetLabelY = targetY - 6 < top + 8 ? targetY + 14 : targetY - 6;
    parts.push('<line class="target-line" x1="' + left + '" x2="' + right + '" y1="' + targetY.toFixed(2) + '" y2="' + targetY.toFixed(2) + '"></line>');
    parts.push('<text class="target-label" x="' + (right - 2) + '" y="' + targetLabelY.toFixed(2) + '" text-anchor="end">Target ' + target + '</text>');

    const pointData = [];
    const lastPoints = [];
    series.forEach(function (item) {
      const coords = item.rows.map(function (record, slot) {
        return { record: record, slot: slot, x: xForSlot(slot), y: yForValue(record[metric]) };
      });
      const d = coords.map(function (point, index) {
        return (index ? 'L' : 'M') + point.x.toFixed(2) + ' ' + point.y.toFixed(2);
      }).join(' ');
      parts.push('<path class="series-line' + (animate ? ' is-drawing' : '') + '" d="' + d +
        '" pathLength="1" stroke="' + item.color + '" aria-hidden="true"></path>');
      coords.forEach(function (point) {
        parts.push(pointMarkup(point.x, point.y, item.person.id, 'data-record-id="' + esc(point.record.id) + '"', 4.8));
        pointData.push({ record: point.record, slot: point.slot, x: point.x, y: point.y, personId: item.person.id });
      });
      const last = coords[coords.length - 1];
      lastPoints.push({ x: last.x, y: last.y, name: item.person.name, color: item.color });
    });

    const labels = lastPoints.map(function (point) { return Object.assign({}, point); }).sort(function (a, b) { return a.y - b.y; });
    for (let i = 1; i < labels.length; i += 1) {
      if (labels[i].y - labels[i - 1].y < 15) {
        const mid = (labels[i].y + labels[i - 1].y) / 2;
        labels[i - 1].y = mid - 7.5;
        labels[i].y = mid + 7.5;
      }
    }
    labels.forEach(function (point) {
      parts.push('<text class="point-label" x="' + (point.x + 8).toFixed(2) + '" y="' + (point.y + 4).toFixed(2) +
        '" fill="' + point.color + '" text-anchor="start">' + esc(point.name) + '</text>');
    });

    parts.push('<line class="crosshair" x1="0" x2="0" y1="' + top + '" y2="' + bottom + '" visibility="hidden" aria-hidden="true"></line>');
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('aria-label', 'Tren ' + metricInfo.label + ' per TO untuk ' +
      series.map(function (item) { return item.person.name; }).join(' dan ') + '. Target ' + target + '.');
    svg.innerHTML = parts.join('');

    if (animate && !reducedMotion) {
      requestAnimationFrame(function () {
        svg.querySelectorAll('.series-line.is-drawing').forEach(function (path) {
          path.classList.remove('is-drawing');
        });
      });
    }

    legend.innerHTML = series.map(function (item) {
      return '<span class="legend-item"><span class="legend-swatch" style="border-top-color:' + item.color + '"></span>' +
        esc(item.person.name) + '</span>';
    }).join('') + '<span class="legend-item"><span class="legend-swatch dashed"></span>Target ' + target + '</span>';

    trendMeta = {
      svg: svg,
      width: width,
      height: height,
      plotTop: top,
      plotBottom: bottom,
      points: pointData
    };
  }

  function trendTooltipHtml(slot, points) {
    const label = Core.METRICS[state.metric].label;
    const rows = points.slice().sort(function (a, b) {
      return people.findIndex(function (person) { return person.id === a.personId; }) -
        people.findIndex(function (person) { return person.id === b.personId; });
    });
    const dates = Array.from(new Set(points.map(function (point) { return point.record.date; }).filter(Boolean)));
    const head = 'TO ' + (slot + 1) + (dates.length ? ' - ' + dates.map(fmtDateLong).join(', ') : ' - tanpa tanggal');
    return '<div class="tt-date">' + esc(head) + '</div>' + rows.map(function (point) {
      const record = point.record;
      const color = colorFor(record.personId);
      const diamond = shapeFor(record.personId) === 'diamond';
      return '<div class="tt-person"><span class="tt-dot' + (diamond ? ' is-diamond' : '') + '" style="background:' + color +
        '"></span><span>' + esc(nameFor(record.personId)) + '</span><b style="margin-left:auto">' +
        esc(label) + ' ' + record[state.metric] + '</b></div>' +
        '<div class="tt-sub">Total ' + record.total + ' / ' + esc(record.provider) + ' / ' +
        esc(record.packageName) + ' / ' + durationText(record.durationMin) + '</div>';
    }).join('');
  }

  function handleTrendPointer(event) {
    if (!trendMeta) return;
    const point = svgPoint(trendMeta.svg, event);
    let best = null;
    let bestDist = Infinity;
    trendMeta.points.forEach(function (candidate) {
      const dist = Math.hypot(candidate.x - point.x, candidate.y - point.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    });
    if (!best || bestDist > 36) {
      hideTrendOverlay();
      return;
    }
    const sameSlot = trendMeta.points.filter(function (candidate) {
      return candidate.slot === best.slot;
    });
    const topY = Math.min.apply(null, sameSlot.map(function (candidate) { return candidate.y; }));
    const cross = trendMeta.svg.querySelector('.crosshair');
    if (cross) {
      cross.setAttribute('x1', best.x.toFixed(2));
      cross.setAttribute('x2', best.x.toFixed(2));
      cross.setAttribute('visibility', 'visible');
    }
    const tooltip = $('#trend-tooltip');
    tooltip.innerHTML = trendTooltipHtml(best.slot, sameSlot);
    placeTooltip(tooltip, $('#trend-wrap'), trendMeta, best.x, topY);
  }

  function renderGap(records) {
    const container = $('#gap-chart');
    const legend = $('#gap-legend');
    const visible = activePeople().map(function (person) {
      return {
        person: person,
        summary: Core.personSummary(records, person.id, thresholds),
        color: colorFor(person.id)
      };
    }).filter(function (item) { return item.summary.count > 0; });

    if (!visible.length) {
      container.innerHTML = '<div class="empty-state">Tidak ada rata-rata subtes pada filter ini.</div>';
      legend.innerHTML = '';
      return;
    }

    const metrics = ['twk', 'tiu', 'tkp'];
    const rows = [];
    metrics.forEach(function (key) {
      visible.forEach(function (item) {
        const avg = item.summary.metrics[key];
        rows.push({ key: key, person: item.person, color: item.color, avg: avg, delta: avg - thresholds[key] });
      });
    });
    const maxAbs = Math.max(0.5, Math.max.apply(null, rows.map(function (row) { return Math.abs(row.delta); })));

    container.innerHTML = metrics.map(function (key) {
      const label = Core.METRICS[key].label;
      const groupRows = rows.filter(function (row) { return row.key === key; });
      return '<div class="gap-group">' +
        '<div class="gap-group-head"><span class="gap-group-name">' + label + '</span>' +
        '<span class="gap-group-target">target ' + thresholds[key] + '</span></div>' +
        groupRows.map(function (row) {
          const pct = Math.min(50, (Math.abs(row.delta) / maxAbs) * 50);
          const negative = row.delta < 0;
          const deltaText = negative
            ? 'di bawah target ' + num(Math.abs(row.delta), 1)
            : row.delta === 0 ? 'tepat di target' : 'di atas target ' + num(row.delta, 1);
          const aria = row.person.name + ' ' + label + ': rata-rata ' + num(row.avg, 1) + ', ' + deltaText;
          return '<div class="gap-row" style="--person-color:' + row.color + '">' +
            '<span class="gap-person">' + esc(row.person.name) + ' <span class="gap-raw">' + num(row.avg, 1) + '</span></span>' +
            '<div class="gap-track" role="img" aria-label="' + esc(aria) + '">' +
              '<span class="gap-bar' + (negative ? ' is-negative' : '') + '" aria-hidden="true" ' +
              'data-width="' + pct.toFixed(2) + '" data-left="' + (negative ? (50 - pct).toFixed(2) : '50') +
              '" style="left:50%;width:0%"></span>' +
            '</div>' +
            '<span class="gap-delta' + (negative ? ' is-negative' : '') + '">' + signed(row.delta, 1) + '</span>' +
          '</div>';
        }).join('') +
      '</div>';
    }).join('');

    legend.innerHTML = visible.map(function (item) {
      return '<span class="legend-item"><span class="legend-bar" style="background-color:' + item.color +
        '"></span>' + esc(item.person.name) + '</span>';
    }).join('') +
      '<span class="legend-item"><span class="legend-bar hatch"></span>Di bawah target</span>';

    requestAnimationFrame(function () {
      container.querySelectorAll('.gap-bar').forEach(function (bar) {
        bar.style.left = bar.dataset.left + '%';
        bar.style.width = bar.dataset.width + '%';
      });
    });
  }

  function detailGridHtml(record, status) {
    const boxes = ['twk', 'tiu', 'tkp'].map(function (key) {
      const value = record[key];
      const threshold = thresholds[key];
      const delta = value - threshold;
      const pct = Math.max(0, Math.min(100, (value / (threshold * 1.4)) * 100));
      return '<div>' +
        '<span class="detail-label">' + Core.METRICS[key].label + '</span>' +
        '<div class="detail-value">' + value +
          '<small class="' + (delta < 0 ? 'is-negative' : '') + '">' + signed(delta, 0) + ' dari target ' + threshold + '</small>' +
        '</div>' +
        '<div class="detail-meter" aria-hidden="true"><span class="' + (delta < 0 ? 'is-negative' : '') +
          '" style="width:' + pct.toFixed(1) + '%"></span></div>' +
      '</div>';
    }).join('');

    const totalDelta = record.total - thresholds.total;
    const dateLine = record.date ? fmtDateLong(record.date) : 'Tanpa tanggal';
    return boxes +
      '<div><span class="detail-label">Total</span><div class="detail-value">' + record.total +
        '<small class="' + (totalDelta < 0 ? 'is-negative' : '') + '">' + signed(totalDelta, 0) + ' dari target ' + thresholds.total + '</small>' +
      '</div><div class="detail-state">' + esc(statusShortText(status)) + '</div></div>' +
      '<div class="detail-session"><span class="detail-label">Sesi</span><div class="detail-value">' + durationText(record.durationMin) +
        '<small>' + esc(record.provider) + ' / ' + esc(record.packageName) + ' / ' + esc(dateLine) + '</small></div></div>' +
      '<p class="detail-note"><strong>Catatan</strong>' + esc(record.note || 'Tidak ada catatan.') + '</p>';
  }

  function logHaystack(record) {
    const status = Core.statusOf(record, thresholds);
    return [
      nameFor(record.personId),
      record.provider,
      record.packageName,
      record.note,
      record.date,
      String(record.twk),
      String(record.tiu),
      String(record.tkp),
      String(record.total),
      String(record.durationMin),
      status.pass ? 'lolos' : 'belum ' + status.failed.join(' ')
    ].join(' ').toLowerCase();
  }

  function renderLog(records) {
    const body = $('#log-body');
    const query = state.search.trim().toLowerCase();
    let rows = records.slice();
    if (query) rows = rows.filter(function (record) { return logHaystack(record).indexOf(query) !== -1; });
    rows = Core.sortRecords(rows, state.sortKey, state.sortDir, thresholds);

    document.querySelectorAll('#log-table thead th[data-key]').forEach(function (th) {
      const active = th.dataset.key === state.sortKey;
      th.setAttribute('aria-sort', active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
    });

    const matched = rows.length;
    const visible = state.logExpanded ? rows : rows.slice(0, LOG_LIMIT);
    if (!visible.length) {
      body.innerHTML = '<tr><td colspan="7"><div class="empty-state">Tidak ada record yang cocok dengan pencarian atau filter ini.</div></td></tr>';
    } else {
      body.innerHTML = visible.map(function (record) {
        const status = Core.statusOf(record, thresholds);
        const open = state.openRecordId === record.id;
        return '<tr class="log-row' + (open ? ' is-open' : '') + '" data-id="' + esc(record.id) + '">' +
          '<td data-label="Tanggal">' + (record.date ? fmtDateLong(record.date) : 'Tanpa tanggal') + '</td>' +
          '<td data-label="Peserta"><span class="person-pill">' + personMarkFor(record.personId) +
            esc(nameFor(record.personId)) + '</span></td>' +
          '<td data-label="Penyelenggara / paket" class="cell-provider"><span class="log-provider">' + esc(record.provider) + '</span>' +
            '<span class="log-package">' + esc(record.packageName) + '</span></td>' +
          '<td data-label="Total" class="num cell-score cell-total' + (record.total < thresholds.total ? ' is-below' : '') + '">' + record.total + '</td>' +
          '<td data-label="Status">' + statusBadge(status, true) + '</td>' +
          '<td data-label="Durasi" class="num cell-duration">' + durationText(record.durationMin) + '</td>' +
          '<td class="detail-col"><button type="button" class="row-toggle" aria-haspopup="dialog" aria-label="Lihat hasil ' +
            esc(nameFor(record.personId)) + ' ' + esc(record.packageName) + '">+</button></td>' +
        '</tr>';
      }).join('');
    }

    const countText = 'Menampilkan ' + visible.length + ' dari ' + records.length + ' record' +
      (query ? ' (pencarian aktif)' : '');
    $('#log-count').textContent = countText;
    const more = $('#log-more');
    if (more) {
      more.hidden = matched <= LOG_LIMIT;
      more.textContent = state.logExpanded ? 'Tampilkan lebih sedikit' : 'Tampilkan semua ' + matched + ' record';
      more.setAttribute('aria-expanded', state.logExpanded ? 'true' : 'false');
    }
  }

  function renderMeta() {
    const thText = 'Target pribadi: ' + thresholds.twk + ' / ' + thresholds.tiu + ' / ' + thresholds.tkp + ' / ' + thresholds.total;
    $('#sidebar-target').textContent = thText;
    const footerTarget = $('#footer-target');
    if (footerTarget) {
      footerTarget.textContent = 'Target pribadi: TWK ' + thresholds.twk + ', TIU ' + thresholds.tiu +
        ', TKP ' + thresholds.tkp + ', total ' + thresholds.total +
        '. Bukan ambang resmi; verifikasi ketentuan resmi periode tes sebelum dipakai sebagai acuan final.';
    }
    const flag = $('#data-flag');
    const isDummy = !raw.meta || raw.meta.isDummy !== false;
    const localCount = localRecordsRaw.length;
    flag.textContent = (isDummy ? 'Data dummy' : 'Data asli') + (localCount ? ' + ' + localCount + ' lokal' : '');
    flag.classList.toggle('is-real', !isDummy && !localCount);
    $('#updated-label').textContent = 'Diperbarui ' + (raw.meta && raw.meta.updatedAt ? fmtDateLong(raw.meta.updatedAt) : '-');
  }

  function updateFilterSummary(records) {
    const el = $('#filter-summary');
    if (!allRecords.length) {
      el.textContent = 'Belum ada record di data.js.';
    } else if (!records.length) {
      el.textContent = '0 dari ' + allRecords.length + ' record cocok dengan filter ini.';
    } else if (records.length === allRecords.length) {
      el.textContent = 'Menampilkan semua ' + allRecords.length + ' record.';
    } else {
      el.textContent = 'Menampilkan ' + records.length + ' dari ' + allRecords.length + ' record.';
    }
  }

  function renderAll(options) {
    lastRecords = Core.filterRecords(allRecords, {
      personId: state.personId,
      provider: state.provider,
      period: state.period
    });
    updateFilterSummary(lastRecords);
    renderPersonCards(lastRecords);
    renderSignals(lastRecords);
    renderTrend(lastRecords, { animate: !(options && options.animate === false) });
    renderGap(lastRecords);
    renderLog(lastRecords);
  }

  function populateFilters() {
    $('#filter-person').innerHTML = '<option value="all">Semua peserta</option>' + people.map(function (person) {
      return '<option value="' + esc(person.id) + '">' + esc(person.name) + '</option>';
    }).join('');

    const providers = providerList();
    $('#filter-provider').innerHTML = '<option value="all">Semua penyelenggara</option>' + providers.map(function (provider) {
      return '<option value="' + esc(provider) + '">' + esc(provider) + '</option>';
    }).join('');

    const periods = Core.periodOptions(allRecords);
    const hasUndated = allRecords.some(function (record) { return !record.date; });
    $('#filter-period').innerHTML = '<option value="all">Semua periode</option>' +
      (hasUndated ? '<option value="none">Tanpa tanggal</option>' : '') +
      periods.map(function (month) {
        return '<option value="' + esc(month) + '">' + esc(fmtMonth(month)) + '</option>';
      }).join('');
  }

  function defaultTodos() {
    const source = Array.isArray(raw.defaultTodos) && raw.defaultTodos.length
      ? raw.defaultTodos
      : ['Review soal yang salah', 'Latihan TIU 20 soal', 'Simulasi paket penuh'];
    return source.map(function (text, index) {
      return { id: 'default-' + index, text: String(text), done: false };
    });
  }

  function readTodos() {
    let stored = null;
    try {
      stored = window.localStorage.getItem(TODO_KEY);
    } catch (error) {
      stored = null;
    }
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter(function (item) {
            return item && typeof item.text === 'string' && item.text.trim();
          }).map(function (item, index) {
            return { id: String(item.id || ('saved-' + index)), text: item.text, done: !!item.done };
          });
        }
      } catch (error) {
        return defaultTodos();
      }
    }
    return defaultTodos();
  }

  function saveTodos() {
    try {
      window.localStorage.setItem(TODO_KEY, JSON.stringify(todos));
    } catch (error) {
      return;
    }
  }

  function renderTodos() {
    const list = $('#todo-list');
    const count = $('#todo-count');
    const total = todos.length;
    const done = todos.filter(function (item) { return item.done; }).length;
    const percent = total ? Math.round((done / total) * 100) : 0;
    count.textContent = done + '/' + total;
    const sidebarCount = $('#sidebar-todo-count');
    if (sidebarCount) sidebarCount.textContent = done + '/' + total;
    $('#todo-progress-fill').style.width = percent + '%';
    const progress = $('#todo-progress');
    progress.setAttribute('aria-valuenow', String(percent));
    progress.setAttribute('aria-valuetext', done + ' dari ' + total + ' todo selesai');

    if (!total) {
      list.innerHTML = '<li class="todo-empty">Belum ada todo. Tambahkan satu di bawah.</li>';
      return;
    }
    list.innerHTML = todos.map(function (item) {
      return '<li class="todo-item' + (item.done ? ' is-done' : '') + '" data-id="' + esc(item.id) + '">' +
        '<label><input type="checkbox"' + (item.done ? ' checked' : '') + '><span class="todo-text">' + esc(item.text) + '</span></label>' +
        '<button type="button" class="todo-delete" aria-label="Hapus todo: ' + esc(item.text) + '">×</button>' +
      '</li>';
    }).join('');
  }

  function bindTodo() {
    const list = $('#todo-list');
    renderTodos();

    list.addEventListener('change', function (event) {
      if (!event.target.matches('input[type="checkbox"]')) return;
      const item = event.target.closest('.todo-item');
      if (!item) return;
      const found = todos.find(function (todo) { return todo.id === item.dataset.id; });
      if (!found) return;
      found.done = event.target.checked;
      saveTodos();
      renderTodos();
      const nextItem = Array.from(list.querySelectorAll('.todo-item')).find(function (node) {
        return node.dataset.id === item.dataset.id;
      });
      const box = nextItem && nextItem.querySelector('input[type="checkbox"]');
      if (box) box.focus({ preventScroll: true });
    });

    list.addEventListener('click', function (event) {
      const button = event.target.closest('.todo-delete');
      if (!button) return;
      const item = button.closest('.todo-item');
      if (!item) return;
      todos = todos.filter(function (todo) { return todo.id !== item.dataset.id; });
      saveTodos();
      renderTodos();
    });

    $('#todo-form').addEventListener('submit', function (event) {
      event.preventDefault();
      const input = $('#todo-input');
      const text = input.value.trim();
      if (!text) return;
      todos.push({
        id: 'todo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        text: text,
        done: false
      });
      saveTodos();
      renderTodos();
      input.value = '';
      input.focus();
    });

    $('#todo-reset').addEventListener('click', function () {
      todos = defaultTodos();
      saveTodos();
      renderTodos();
    });
  }

  function bindSidebarTodoToggle() {
    const button = $('#sidebar-todo-toggle');
    const card = $('#todo-card');
    if (!button || !card) return;
    function sync() {
      button.setAttribute('aria-expanded', card.classList.contains('is-mobile-collapsed') ? 'false' : 'true');
    }
    button.addEventListener('click', function () {
      card.classList.toggle('is-mobile-collapsed');
      sync();
    });
    sync();
  }

  function populateEntryProviders() {
    const list = $('#provider-options');
    if (!list) return;
    list.innerHTML = providerList().map(function (provider) {
      return '<option value="' + esc(provider) + '"></option>';
    }).join('');
  }

  function fillPersonSelect(select) {
    if (!select) return;
    const current = select.value;
    select.innerHTML = people.map(function (person) {
      return '<option value="' + esc(person.id) + '">' + esc(person.name) + '</option>';
    }).join('');
    if (current && people.some(function (person) { return person.id === current; })) {
      select.value = current;
    }
  }

  function populateEntryForm() {
    fillPersonSelect($('#entry-person'));
    populateEntryProviders();
    updateEntryTotalPreview();
  }

  function populatePracticeForm() {
    fillPersonSelect($('#practice-person'));
  }

  function updateEntryTotalPreview() {
    const target = $('#entry-total-preview');
    if (!target) return;
    const twk = Core.parseNumber($('#entry-twk').value);
    const tiu = Core.parseNumber($('#entry-tiu').value);
    const tkp = Core.parseNumber($('#entry-tkp').value);
    target.textContent = twk === null || tiu === null || tkp === null
      ? '-'
      : String(twk + tiu + tkp);
  }

  function setEntryMessage(kind, text) {
    const box = $('#entry-message');
    if (!box) return;
    if (!text) {
      box.hidden = true;
      box.textContent = '';
      box.className = 'entry-message';
      return;
    }
    box.hidden = false;
    box.className = 'entry-message ' + (kind === 'error' ? 'is-error' : 'is-success');
    box.textContent = text;
  }

  function renderEntryControls() {
    const clear = $('#entry-clear-local');
    if (clear) clear.hidden = localRecordsRaw.length === 0;
  }

  function setPracticeMessage(kind, text) {
    const box = $('#practice-message');
    if (!box) return;
    if (!text) {
      box.hidden = true;
      box.textContent = '';
      box.className = 'entry-message';
      return;
    }
    box.hidden = false;
    box.className = 'entry-message ' + (kind === 'error' ? 'is-error' : 'is-success');
    box.textContent = text;
  }

  function renderPractice() {
    const body = $('#practice-body');
    if (!body) return;
    const rows = allPractices.slice().sort(function (a, b) {
      return b.seq - a.seq || b.id.localeCompare(a.id);
    });
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="6"><div class="empty-state">Belum ada sesi latihan. Buka Catat sesi latihan di atas untuk menambah.</div></td></tr>';
    } else {
      const visible = state.practiceExpanded ? rows : rows.slice(0, LOG_LIMIT);
      body.innerHTML = visible.map(function (session) {
        return '<tr class="log-row practice-row">' +
          '<td data-label="Tanggal">' + (session.date ? fmtDateLong(session.date) : 'Tanpa tanggal') + '</td>' +
          '<td data-label="Peserta"><span class="person-pill">' + personMarkFor(session.personId) +
            esc(nameFor(session.personId)) + '</span></td>' +
          '<td data-label="Nama pengerjaan">' + esc(session.name) + '</td>' +
          '<td data-label="Substansi">' + esc(session.substance) + '</td>' +
          '<td data-label="Substansi tes">' + esc(Core.METRICS[session.subtest] ? Core.METRICS[session.subtest].label : session.subtest) + '</td>' +
          '<td data-label="Skor">' + esc(session.score) + '</td>' +
        '</tr>';
      }).join('');
    }
    const count = $('#practice-count');
    if (count) {
      const shown = Math.min(rows.length, LOG_LIMIT);
      count.textContent = (state.practiceExpanded ? rows.length : shown) + ' dari ' + rows.length + ' sesi latihan tercatat' +
        (localPracticeRaw.length ? ' (' + localPracticeRaw.length + ' input lokal)' : '') + '.';
    }
    const more = $('#practice-more');
    if (more) {
      more.hidden = rows.length <= LOG_LIMIT;
      more.textContent = state.practiceExpanded ? 'Tampilkan lebih sedikit' : 'Tampilkan semua ' + rows.length + ' sesi';
      more.setAttribute('aria-expanded', state.practiceExpanded ? 'true' : 'false');
    }
  }

  function renderPracticeControls() {
    const clear = $('#practice-clear-local');
    if (clear) clear.hidden = localPracticeRaw.length === 0;
  }

  function bindPracticeForm() {
    const form = $('#practice-form');
    if (!form) return;
    const more = $('#practice-more');
    if (more) {
      more.addEventListener('click', function () {
        state.practiceExpanded = !state.practiceExpanded;
        renderPractice();
      });
    }
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const panel = $('#practice-panel');
      if (panel) panel.open = true;
      const rawCandidate = {
        id: 'latihan-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        personId: $('#practice-person').value,
        date: $('#practice-date').value,
        name: $('#practice-name').value.trim(),
        substance: $('#practice-substance').value.trim(),
        subtest: $('#practice-subtest').value,
        score: $('#practice-score').value.trim()
      };
      const merged = basePracticeRaw.concat(localPracticeRaw, [rawCandidate]);
      const candidateIndex = merged.length - 1;
      const check = Core.validatePracticeSessions(merged, people);
      const errors = check.errors.filter(function (error) { return error.index === candidateIndex; });
      if (errors.length) {
        setPracticeMessage('error', errors.map(function (error) { return '- ' + error.message; }).join('\n'));
        const firstField = PRACTICE_FIELD_IDS[errors[0].field];
        const firstInput = firstField ? $('#' + firstField) : null;
        if (firstInput) firstInput.focus();
        return;
      }
      localPracticeRaw.push(rawCandidate);
      saveLocalPractice();
      allPractices = compilePractices();
      state.practiceExpanded = true;
      renderPractice();
      renderPracticeControls();
      $('#practice-name').value = '';
      $('#practice-substance').value = '';
      $('#practice-score').value = '';
      setPracticeMessage('success', 'Sesi latihan ' + nameFor(rawCandidate.personId) + ' tersimpan.');
    });

    const clear = $('#practice-clear-local');
    if (clear) {
      clear.addEventListener('click', function () {
        if (!localPracticeRaw.length) return;
        if (!window.confirm('Hapus semua data latihan soal yang ditambahkan di browser ini?')) return;
        localPracticeRaw = [];
        saveLocalPractice();
        allPractices = compilePractices();
        renderPractice();
        renderPracticeControls();
        setPracticeMessage('success', 'Data latihan lokal sudah dihapus.');
      });
    }
  }

  function resetViewToAll() {
    state.personId = 'all';
    state.provider = 'all';
    state.period = 'all';
    state.search = '';
    state.sortKey = 'date';
    state.sortDir = 'desc';
    state.openRecordId = null;
    state.logExpanded = false;
    state.practiceExpanded = false;
    $('#filter-person').value = 'all';
    $('#filter-provider').value = 'all';
    $('#filter-period').value = 'all';
    $('#log-search').value = '';
  }

  function bindEntryForm() {
    const form = $('#entry-form');
    if (!form) return;
    form.addEventListener('input', function () {
      updateEntryTotalPreview();
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const panel = $('#entry-panel');
      if (panel) panel.open = true;

      const rawCandidate = {
        id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        personId: $('#entry-person').value,
        date: $('#entry-date').value,
        provider: $('#entry-provider').value.trim(),
        packageName: $('#entry-package').value.trim(),
        twk: $('#entry-twk').value.trim(),
        tiu: $('#entry-tiu').value.trim(),
        tkp: $('#entry-tkp').value.trim(),
        durationMin: $('#entry-duration').value.trim(),
        note: $('#entry-note').value.trim()
      };
      const merged = baseRecordsRaw.concat(localRecordsRaw, [rawCandidate]);
      const candidateIndex = merged.length - 1;
      const check = Core.validateRecords(merged, people);
      const errors = check.errors.filter(function (error) { return error.index === candidateIndex; });
      if (errors.length) {
        setEntryMessage('error', errors.map(function (error) { return '- ' + error.message; }).join('\n'));
        const firstField = ENTRY_FIELD_IDS[errors[0].field];
        const firstInput = firstField ? $('#' + firstField) : null;
        if (firstInput) firstInput.focus();
        return;
      }

      const candidate = Object.assign({}, rawCandidate, {
        twk: Core.parseNumber(rawCandidate.twk),
        tiu: Core.parseNumber(rawCandidate.tiu),
        tkp: Core.parseNumber(rawCandidate.tkp),
        durationMin: Core.parseNumber(rawCandidate.durationMin)
      });
      localRecordsRaw.push(candidate);
      saveLocalRecords();
      allRecords = compileRecords();
      populateFilters();
      populateEntryProviders();
      resetViewToAll();
      state.logExpanded = true;
      renderMeta();
      renderDataIssues();
      renderAll({ animate: true });
      renderEntryControls();
      $('#entry-package').value = '';
      $('#entry-note').value = '';
      ['entry-twk', 'entry-tiu', 'entry-tkp', 'entry-duration'].forEach(function (id) {
        $('#' + id).value = '';
      });
      updateEntryTotalPreview();
      setEntryMessage('success', 'TO ' + nameFor(candidate.personId) +
        (candidate.date ? ' (' + fmtDateLong(candidate.date) + ')' : '') +
        ' tersimpan. Filter direset agar record baru terlihat.');
    });

    const clear = $('#entry-clear-local');
    if (clear) {
      clear.addEventListener('click', function () {
        if (!localRecordsRaw.length) return;
        if (!window.confirm('Hapus semua data TO yang ditambahkan di browser ini?')) return;
        localRecordsRaw = [];
        saveLocalRecords();
        allRecords = compileRecords();
        populateFilters();
        populateEntryProviders();
        resetViewToAll();
        renderMeta();
        renderDataIssues();
        renderAll({ animate: true });
        renderEntryControls();
        setEntryMessage('success', 'Data TO lokal sudah dihapus. Data dari data.js kembali menjadi sumber.');
      });
    }
  }

  function bindFilters() {
    function apply() {
      state.personId = $('#filter-person').value;
      state.provider = $('#filter-provider').value;
      state.period = $('#filter-period').value;
      renderAll({ animate: true });
    }
    ['filter-person', 'filter-provider', 'filter-period'].forEach(function (id) {
      $('#' + id).addEventListener('change', apply);
    });
    $('#reset-filters').addEventListener('click', function () {
      resetViewToAll();
      renderAll({ animate: true });
    });
  }

  function bindMetricSwitch() {
    $('#metric-switch').addEventListener('click', function (event) {
      const button = event.target.closest('button[data-metric]');
      if (!button) return;
      state.metric = button.dataset.metric;
      document.querySelectorAll('#metric-switch button').forEach(function (item) {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderTrend(lastRecords, { animate: true });
    });
  }

  function bindLog() {
    const table = $('#log-table');
    table.querySelector('thead').addEventListener('click', function (event) {
      const button = event.target.closest('.sort-btn');
      if (!button) return;
      const th = button.closest('th[data-key]');
      if (!th) return;
      const key = th.dataset.key;
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortKey = key;
        state.sortDir = (key === 'person' || key === 'provider') ? 'asc' : 'desc';
      }
      renderLog(lastRecords);
    });

    const dialog = $('#log-dialog');
    function closeDialog() {
      if (dialog) dialog.close();
    }

    function openRecord(id) {
      const record = lastRecords.find(function (item) { return item.id === id; }) ||
        allRecords.find(function (item) { return item.id === id; });
      if (!record || !dialog) return;
      const status = Core.statusOf(record, thresholds);
      state.openRecordId = id;
      $('#log-dialog-kicker').textContent = record.date ? fmtDateLong(record.date) : 'Tanpa tanggal';
      $('#log-dialog-title').textContent = nameFor(record.personId) + ' / ' + record.packageName;
      $('#log-dialog-sub').textContent = record.provider + ' / ' + durationText(record.durationMin);
      $('#log-dialog-body').innerHTML = detailGridHtml(record, status);
      renderLog(lastRecords);
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      $('#log-dialog-close').focus({ preventScroll: true });
    }

    $('#log-body').addEventListener('click', function (event) {
      const row = event.target.closest('tr.log-row');
      if (!row) return;
      openRecord(row.dataset.id);
    });
    $('#log-dialog-close').addEventListener('click', closeDialog);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) closeDialog();
    });
    dialog.addEventListener('close', function () {
      const closedId = state.openRecordId;
      state.openRecordId = null;
      renderLog(lastRecords);
      if (closedId) {
        const row = Array.from(document.querySelectorAll('#log-body tr.log-row')).find(function (node) {
          return node.dataset.id === closedId;
        });
        const toggle = row && row.querySelector('.row-toggle');
        if (toggle) toggle.focus({ preventScroll: true });
      }
    });

    $('#log-search').addEventListener('input', function (event) {
      state.search = event.target.value;
      renderLog(lastRecords);
    });

    const more = $('#log-more');
    if (more) {
      more.addEventListener('click', function () {
        state.logExpanded = !state.logExpanded;
        renderLog(lastRecords);
      });
    }
  }

  function bindCharts() {
    const trendWrap = $('#trend-wrap');
    trendWrap.addEventListener('pointermove', handleTrendPointer, { passive: true });
    trendWrap.addEventListener('pointerleave', hideTrendOverlay);
    trendWrap.addEventListener('pointercancel', hideTrendOverlay);
  }

  function initNavSpy() {
    if (!('IntersectionObserver' in window)) return;
    const links = Array.from(document.querySelectorAll('.nav-link'));
    const pairs = [];
    links.forEach(function (link) {
      const id = (link.getAttribute('href') || '').slice(1);
      const section = id ? document.getElementById(id) : null;
      if (section) pairs.push({ link: link, section: section });
    });
    if (!pairs.length) return;
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        const pair = pairs.find(function (item) { return item.section === entry.target; });
        if (!pair) return;
        links.forEach(function (link) { link.classList.remove('is-active'); });
        pair.link.classList.add('is-active');
      });
    }, { rootMargin: '-12% 0px -68% 0px', threshold: 0 });
    pairs.forEach(function (pair) { observer.observe(pair.section); });
  }

  function initResize() {
    let raf = 0;
    function expectedSizesChanged() {
      const trendWrap = $('#trend-wrap');
      const tw = Math.max(320, Math.round(trendWrap.clientWidth));
      const th = Math.max(240, Math.round(trendWrap.clientHeight));
      return !!(trendMeta && (trendMeta.width !== tw || trendMeta.height !== th));
    }
    function onResize() {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        raf = 0;
        if (!expectedSizesChanged()) return;
        renderTrend(lastRecords, { animate: false });
      });
    }
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(onResize);
      observer.observe($('#trend-wrap'));
    } else {
      window.addEventListener('resize', onResize);
    }
  }

  function init() {
    populateFilters();
    renderMeta();
    renderDataIssues();
    populateEntryForm();
    populatePracticeForm();
    renderEntryControls();
    renderPracticeControls();
    renderPractice();
    bindFilters();
    bindMetricSwitch();
    bindLog();
    bindCharts();
    bindTodo();
    bindSidebarTodoToggle();
    bindEntryForm();
    bindPracticeForm();
    initNavSpy();
    renderAll({ animate: true });
    initResize();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

