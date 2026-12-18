(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.DashboardCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const METRICS = {
    total: { key: 'total', label: 'Total', thresholdKey: 'total' },
    twk: { key: 'twk', label: 'TWK', thresholdKey: 'twk' },
    tiu: { key: 'tiu', label: 'TIU', thresholdKey: 'tiu' },
    tkp: { key: 'tkp', label: 'TKP', thresholdKey: 'tkp' }
  };

  const SUBTESTS = ['twk', 'tiu', 'tkp'];

  const SCORE_RULES = {
    twk: { label: 'TWK', min: 0, max: 150, multipleOf: 5 },
    tiu: { label: 'TIU', min: 0, max: 175, multipleOf: 5 },
    tkp: { label: 'TKP', min: 0, max: 225, multipleOf: 1 }
  };

  function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function isValidIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parts = value.split('-').map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  function knownPersonIds(people) {
    const ids = new Set();
    (people || []).forEach(function (person) {
      const id = String(person && person.id ? person.id : '').trim().toLowerCase();
      if (id) ids.add(id);
    });
    return ids;
  }

  function validateRecord(record, people) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return [{ field: 'record', message: 'Record harus berupa objek.' }];
    }
    const errors = [];
    function add(field, message) {
      errors.push({ field: field, message: message });
    }

    const personId = String(record.personId || '').trim().toLowerCase();
    const ids = knownPersonIds(people);
    if (!personId) {
      add('personId', 'Peserta wajib dipilih.');
    } else if (ids.size && !ids.has(personId)) {
      add('personId', 'Peserta tidak dikenal: ' + personId + '.');
    }
    const recordDate = record.date === undefined || record.date === null ? '' : String(record.date).trim();
    if (recordDate && !isValidIsoDate(recordDate)) {
      add('date', 'Tanggal harus valid dengan format YYYY-MM-DD.');
    }
    if (!String(record.provider || '').trim()) {
      add('provider', 'Provider wajib diisi.');
    }
    if (!String(record.packageName || '').trim()) {
      add('packageName', 'Nama paket wajib diisi.');
    }

    const values = {};
    SUBTESTS.forEach(function (key) {
      const rule = SCORE_RULES[key];
      const n = parseNumber(record[key]);
      values[key] = n;
      if (n === null) {
        add(key, rule.label + ' wajib diisi angka.');
        return;
      }
      if (!Number.isInteger(n) || (rule.multipleOf > 1 && n % rule.multipleOf !== 0)) {
        add(key, rule.label + ' harus bilangan bulat kelipatan ' + rule.multipleOf + '.');
      } else if (n < rule.min || n > rule.max) {
        add(key, rule.label + ' harus di antara ' + rule.min + ' dan ' + rule.max + '.');
      }
    });

    const rawDuration = record.durationMin;
    const durationEmpty = rawDuration === undefined || rawDuration === null ||
      (typeof rawDuration === 'string' && rawDuration.trim() === '');
    if (!durationEmpty) {
      const duration = parseNumber(rawDuration);
      if (duration === null) {
        add('durationMin', 'Durasi harus berupa angka.');
      } else if (!Number.isInteger(duration) || duration <= 0) {
        add('durationMin', 'Durasi harus bilangan bulat lebih dari 0 menit.');
      }
    }

    const hasTotal = record.total !== undefined && record.total !== null && record.total !== '';
    if (hasTotal) {
      const total = parseNumber(record.total);
      if (total === null) {
        add('total', 'Total harus berupa angka.');
      } else if (values.twk !== null && values.tiu !== null && values.tkp !== null) {
        const sum = values.twk + values.tiu + values.tkp;
        if (total !== sum) {
          add('total', 'Total harus sama dengan TWK + TIU + TKP (' + sum + ').');
        }
      }
    }
    return errors;
  }

  function validateRecords(records, people) {
    if (!Array.isArray(records)) {
      return {
        ok: false,
        errors: [{ index: null, id: '', field: 'records', message: 'Data record harus berupa array.' }],
        invalidIndexes: []
      };
    }
    const errors = [];
    const seen = Object.create(null);
    records.forEach(function (record, index) {
      const id = record && record.id !== undefined && record.id !== null ? String(record.id).trim() : '';
      if (id && Object.prototype.hasOwnProperty.call(seen, id)) {
        errors.push({ index: index, id: id, field: 'id', message: 'ID record ganda: ' + id + '.' });
      } else if (id) {
        seen[id] = index;
      }
      validateRecord(record, people).forEach(function (error) {
        errors.push({ index: index, id: id, field: error.field, message: error.message });
      });
    });
    const invalid = Object.create(null);
    errors.forEach(function (error) {
      if (error.index !== null) invalid[error.index] = true;
    });
    return {
      ok: errors.length === 0,
      errors: errors,
      invalidIndexes: Object.keys(invalid).map(Number).sort(function (a, b) { return a - b; })
    };
  }

  function normalizeRecords(records) {
    return (records || []).map(function (record, index) {
      const twk = parseNumber(record.twk);
      const tiu = parseNumber(record.tiu);
      const tkp = parseNumber(record.tkp);
      const complete = twk !== null && tiu !== null && tkp !== null;
      const rawDuration = record.durationMin;
      const hasDuration = !(rawDuration === undefined || rawDuration === null ||
        (typeof rawDuration === 'string' && rawDuration.trim() === ''));
      return Object.assign({}, record, {
        id: record.id || ('row-' + (index + 1)),
        seq: index + 1,
        personId: String(record.personId || '').toLowerCase(),
        date: record.date ? String(record.date).trim() : '',
        provider: String(record.provider || 'Tanpa penyelenggara'),
        packageName: String(record.packageName || '-'),
        twk: twk,
        tiu: tiu,
        tkp: tkp,
        total: complete ? twk + tiu + tkp : null,
        durationMin: hasDuration ? parseNumber(rawDuration) : null,
        note: record.note ? String(record.note) : ''
      });
    });
  }

  function validatePractice(session, people) {
    if (!session || typeof session !== 'object' || Array.isArray(session)) {
      return [{ field: 'session', message: 'Sesi latihan harus berupa objek.' }];
    }
    const errors = [];
    function add(field, message) {
      errors.push({ field: field, message: message });
    }
    const personId = String(session.personId || '').trim().toLowerCase();
    const ids = knownPersonIds(people);
    if (!personId) {
      add('personId', 'Peserta wajib dipilih.');
    } else if (ids.size && !ids.has(personId)) {
      add('personId', 'Peserta tidak dikenal: ' + personId + '.');
    }
    const sessionDate = session.date === undefined || session.date === null ? '' : String(session.date).trim();
    if (sessionDate && !isValidIsoDate(sessionDate)) {
      add('date', 'Tanggal harus valid dengan format YYYY-MM-DD.');
    }
    if (!String(session.name || '').trim()) {
      add('name', 'Nama pengerjaan wajib diisi.');
    }
    if (!String(session.substance || '').trim()) {
      add('substance', 'Substansi pengerjaan wajib diisi.');
    }
    const subtest = String(session.subtest || '').trim().toLowerCase();
    if (SUBTESTS.indexOf(subtest) === -1) {
      add('subtest', 'Substansi tes harus TWK, TIU, atau TKP.');
    }
    if (!String(session.score === undefined || session.score === null ? '' : session.score).trim()) {
      add('score', 'Skor latihan wajib diisi.');
    }
    return errors;
  }

  function validatePracticeSessions(sessions, people) {
    if (!Array.isArray(sessions)) {
      return {
        ok: false,
        errors: [{ index: null, id: '', field: 'sessions', message: 'Data sesi latihan harus berupa array.' }],
        invalidIndexes: []
      };
    }
    const errors = [];
    const seen = Object.create(null);
    sessions.forEach(function (session, index) {
      const id = session && session.id !== undefined && session.id !== null ? String(session.id).trim() : '';
      if (id && Object.prototype.hasOwnProperty.call(seen, id)) {
        errors.push({ index: index, id: id, field: 'id', message: 'ID sesi latihan ganda: ' + id + '.' });
      } else if (id) {
        seen[id] = index;
      }
      validatePractice(session, people).forEach(function (error) {
        errors.push({ index: index, id: id, field: error.field, message: error.message });
      });
    });
    const invalid = Object.create(null);
    errors.forEach(function (error) {
      if (error.index !== null) invalid[error.index] = true;
    });
    return {
      ok: errors.length === 0,
      errors: errors,
      invalidIndexes: Object.keys(invalid).map(Number).sort(function (a, b) { return a - b; })
    };
  }

  function normalizePracticeSessions(sessions) {
    return (sessions || []).map(function (session, index) {
      return {
        id: session.id || ('latihan-' + (index + 1)),
        seq: index + 1,
        personId: String(session.personId || '').toLowerCase(),
        date: session.date ? String(session.date).trim() : '',
        name: String(session.name || '').trim(),
        substance: String(session.substance || '').trim(),
        subtest: String(session.subtest || '').toLowerCase(),
        score: String(session.score === undefined || session.score === null ? '' : session.score).trim()
      };
    });
  }

  function statusOf(record, thresholds) {
    const failed = [];
    SUBTESTS.forEach(function (key) {
      const value = parseNumber(record[key]);
      if (value === null || value < thresholds[key]) failed.push(key.toUpperCase());
    });
    const total = parseNumber(record.total);
    if (total === null || total < thresholds.total) failed.push('Total');
    return { pass: failed.length === 0, failed: failed };
  }

  function average(values) {
    const nums = (values || []).filter(function (value) {
      return typeof value === 'number' && Number.isFinite(value);
    });
    if (!nums.length) return null;
    return nums.reduce(function (sum, value) { return sum + value; }, 0) / nums.length;
  }

  function filterRecords(records, filters) {
    const f = filters || {};
    return records.filter(function (record) {
      if (f.personId && f.personId !== 'all' && record.personId !== f.personId) return false;
      if (f.provider && f.provider !== 'all' && record.provider !== f.provider) return false;
      if (f.period && f.period !== 'all') {
        if (f.period === 'none') return !record.date;
        return record.date.slice(0, 7) === f.period;
      }
      return true;
    });
  }

  function metricAverages(records) {
    const keys = ['twk', 'tiu', 'tkp', 'total', 'durationMin'];
    const out = {};
    keys.forEach(function (key) {
      out[key] = average(records.map(function (record) { return record[key]; }));
    });
    return out;
  }

  function bySeqAsc(a, b) {
    return (a.seq || 0) - (b.seq || 0) || a.id.localeCompare(b.id);
  }

  function personSummary(records, personId, thresholds) {
    const rows = records
      .filter(function (record) { return record.personId === personId; })
      .slice()
      .sort(bySeqAsc);
    const count = rows.length;
    const metrics = metricAverages(rows);
    const totals = rows.map(function (record) { return record.total; });
    const passCount = rows.filter(function (record) {
      return statusOf(record, thresholds).pass;
    }).length;

    let earlyAvg = null;
    let recentAvg = null;
    let deltaAvg = null;
    let earlyDuration = null;
    let recentDuration = null;
    let durationDelta = null;
    const trendWindowSize = count >= 4 ? Math.min(3, Math.floor(count / 2)) : 0;

    if (trendWindowSize) {
      const early = rows.slice(0, trendWindowSize);
      const recent = rows.slice(-trendWindowSize);
      earlyAvg = average(early.map(function (record) { return record.total; }));
      recentAvg = average(recent.map(function (record) { return record.total; }));
      deltaAvg = recentAvg - earlyAvg;
      earlyDuration = average(early.map(function (record) { return record.durationMin; }));
      recentDuration = average(recent.map(function (record) { return record.durationMin; }));
      durationDelta = earlyDuration !== null && recentDuration !== null
        ? recentDuration - earlyDuration
        : null;
    }

    const last3Rows = rows.slice(-3);
    const recentFiveRows = rows.slice(-5);
    const last3Avg = last3Rows.length
      ? average(last3Rows.map(function (record) { return record.total; }))
      : null;
    const passLast5Count = recentFiveRows.filter(function (record) {
      return statusOf(record, thresholds).pass;
    }).length;

    return {
      personId: personId,
      rows: rows,
      count: count,
      metrics: metrics,
      avgTotal: metrics.total,
      avgDuration: metrics.durationMin,
      best: totals.length ? Math.max.apply(null, totals) : null,
      worst: totals.length ? Math.min.apply(null, totals) : null,
      latest: rows.length ? rows[rows.length - 1] : null,
      latestStatus: rows.length ? statusOf(rows[rows.length - 1], thresholds) : null,
      passCount: passCount,
      failCount: count - passCount,
      passLast5Count: passLast5Count,
      last3Count: last3Rows.length,
      last3Avg: last3Avg,
      trendWindowSize: trendWindowSize,
      earlyAvg: earlyAvg,
      recentAvg: recentAvg,
      deltaAvg: deltaAvg,
      earlyDuration: earlyDuration,
      recentDuration: recentDuration,
      durationDelta: durationDelta
    };
  }

  function providerRows(records, thresholds) {
    const groups = {};
    records.forEach(function (record) {
      if (!groups[record.provider]) groups[record.provider] = [];
      groups[record.provider].push(record);
    });
    return Object.keys(groups).map(function (provider) {
      const rows = groups[provider];
      const metrics = metricAverages(rows);
      return {
        provider: provider,
        count: rows.length,
        avgTotal: metrics.total,
        avgTwk: metrics.twk,
        avgTiu: metrics.tiu,
        avgTkp: metrics.tkp,
        avgDuration: metrics.durationMin,
        passCount: rows.filter(function (record) {
          return statusOf(record, thresholds).pass;
        }).length
      };
    }).sort(function (a, b) {
      return b.avgTotal - a.avgTotal || a.provider.localeCompare(b.provider);
    });
  }

  function periodOptions(records) {
    const months = {};
    records.forEach(function (record) {
      const month = record.date.slice(0, 7);
      if (month) months[month] = true;
    });
    return Object.keys(months).sort().reverse();
  }

  function sortRecords(records, key, direction, thresholds) {
    const dir = direction === 'asc' ? 1 : -1;
    const numericKeys = ['twk', 'tiu', 'tkp', 'total', 'durationMin'];
    function valueOf(record) {
      if (key === 'status') return statusOf(record, thresholds).pass ? 1 : 0;
      if (key === 'person') return String(record.personId || '').toLowerCase();
      if (numericKeys.indexOf(key) !== -1) return parseNumber(record[key]);
      return String(record[key] || '').toLowerCase();
    }
    return records.slice().sort(function (a, b) {
      if (numericKeys.indexOf(key) !== -1) {
        const av = parseNumber(a[key]);
        const bv = parseNumber(b[key]);
        if (av === null && bv !== null) return 1;
        if (bv === null && av !== null) return -1;
        if (av !== null && bv !== null && av !== bv) return (av - bv) * dir;
      } else {
        const av = valueOf(a);
        const bv = valueOf(b);
        const cmp = String(av === null ? '' : av).localeCompare(String(bv === null ? '' : bv), 'id');
        if (cmp) return cmp * dir;
      }
      return a.id.localeCompare(b.id) * dir;
    });
  }

  function fmt1(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return '-';
    return value.toFixed(1).replace('.', ',');
  }

  function signed(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return '-';
    return (value > 0 ? '+' : value < 0 ? '−' : '') + fmt1(Math.abs(value));
  }

  function nameFor(people, personId) {
    const found = (people || []).find(function (person) { return person.id === personId; });
    return found ? found.name : personId;
  }

  function buildInsights(records, people, thresholds) {
    const out = [];
    if (!records.length) return out;

    const latestByPerson = [];
    records.forEach(function (record) {
      const pos = latestByPerson.findIndex(function (row) { return row.personId === record.personId; });
      if (pos === -1) latestByPerson.push(record);
      else if (bySeqAsc(latestByPerson[pos], record) <= 0) latestByPerson[pos] = record;
    });
    if (latestByPerson.length >= 2) {
      const ranked = latestByPerson.slice().sort(function (a, b) {
        return b.total - a.total || a.personId.localeCompare(b.personId);
      });
      const top = ranked[0];
      const next = ranked[1];
      const gap = top.total - next.total;
      out.push({
        tag: 'Terakhir',
        text: nameFor(people, top.personId) + ' unggul ' + fmt1(gap) + ' poin atas ' +
          nameFor(people, next.personId) + ' di TO terakhir (' + top.total + ' vs ' + next.total + ').'
      });
    } else if (latestByPerson.length === 1) {
      const row = latestByPerson[0];
      const st = statusOf(row, thresholds);
      out.push({
        tag: 'Terakhir',
        text: nameFor(people, row.personId) + ' mencatat total ' + row.total + ' pada TO terakhir. Status: ' +
          (st.pass ? 'lolos semua target.' : 'belum lolos ' + st.failed.join(', ') + '.')
      });
    }

    const trendParts = [];
    const trendSizes = [];
    (people || []).forEach(function (person) {
      const s = personSummary(records, person.id, thresholds);
      if (s.deltaAvg !== null) {
        trendParts.push(person.name + ' ' + signed(s.deltaAvg) + ' poin');
        trendSizes.push(s.trendWindowSize);
      }
    });
    if (trendParts.length) {
      const uniqueSizes = Array.from(new Set(trendSizes));
      const windowText = uniqueSizes.length === 1
        ? uniqueSizes[0] + ' TO terakhir vs ' + uniqueSizes[0] + ' TO awal'
        : 'jendela awal vs akhir';
      out.push({
        tag: 'Tren',
        text: 'Rata-rata ' + windowText + ': ' + trendParts.join('; ') + '.'
      });
    }

    const failedCounts = { TWK: 0, TIU: 0, TKP: 0, Total: 0 };
    let failedRecords = 0;
    records.forEach(function (record) {
      const st = statusOf(record, thresholds);
      if (!st.pass) {
        failedRecords += 1;
        st.failed.forEach(function (label) {
          if (failedCounts[label] !== undefined) failedCounts[label] += 1;
        });
      }
    });
    if (failedRecords === 0) {
      out.push({ tag: 'Target', text: 'Semua record pada filter ini lolos target TWK, TIU, TKP, dan total.' });
    } else {
      const worst = Object.keys(failedCounts).sort(function (a, b) {
        return failedCounts[b] - failedCounts[a];
      })[0];
      out.push({
        tag: 'Target',
        text: failedRecords + ' dari ' + records.length + ' record belum lolos semua target. Paling sering: ' +
          worst + ' (' + failedCounts[worst] + ' record).'
      });
    }

    const durationParts = [];
    (people || []).forEach(function (person) {
      const rows = records.filter(function (record) { return record.personId === person.id; });
      if (rows.length) {
        const avg = average(rows.map(function (record) { return record.durationMin; }));
        if (avg !== null) durationParts.push(person.name + ' ' + fmt1(avg) + ' mnt');
      }
    });
    const allAvg = average(records.map(function (record) { return record.durationMin; }));
    if (allAvg !== null) {
      out.push({
        tag: 'Waktu',
        text: 'Rata-rata durasi ' + fmt1(allAvg) + ' menit' +
          (durationParts.length ? '. ' + durationParts.join('; ') + '.' : '.')
      });
    }

    return out.slice(0, 4);
  }

  return {
    METRICS: METRICS,
    SUBTESTS: SUBTESTS,
    SCORE_RULES: SCORE_RULES,
    parseNumber: parseNumber,
    isValidIsoDate: isValidIsoDate,
    validateRecord: validateRecord,
    validateRecords: validateRecords,
    normalizeRecords: normalizeRecords,
    validatePractice: validatePractice,
    validatePracticeSessions: validatePracticeSessions,
    normalizePracticeSessions: normalizePracticeSessions,
    statusOf: statusOf,
    average: average,
    filterRecords: filterRecords,
    metricAverages: metricAverages,
    personSummary: personSummary,
    providerRows: providerRows,
    periodOptions: periodOptions,
    sortRecords: sortRecords,
    buildInsights: buildInsights
  };
});
