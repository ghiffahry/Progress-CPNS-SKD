const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('./core.js');

const people = [
  { id: 'ghiffary', name: 'Ghiffary' },
  { id: 'nadyya', name: 'Nadyya' }
];

const thresholds = { twk: 65, tiu: 80, tkp: 166, total: 311 };

function rec(id, personId, date, twk, tiu, tkp, extra) {
  return Object.assign({
    id,
    personId,
    date,
    provider: 'Simulasi BKN',
    packageName: 'TO Uji',
    twk,
    tiu,
    tkp,
    durationMin: 90,
    note: ''
  }, extra || {});
}

function series(personId, count) {
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    const day = String(i + 1).padStart(2, '0');
    rows.push(rec(personId + '-' + i, personId, '2026-09-' + day, 70 + (i % 2) * 5, 80, 170));
  }
  return rows;
}

function normalized(rows) {
  return Core.normalizeRecords(rows);
}

test('sortRecords memetakan kolom Peserta ke personId dan membalik arah', () => {
  const rows = [
    rec('r2', 'nadyya', '2026-10-01', 70, 80, 170),
    rec('r3', 'ghiffary', '2026-10-02', 70, 80, 170),
    rec('r1', 'ghiffary', '2026-10-03', 70, 80, 170)
  ];
  const asc = Core.sortRecords(rows, 'person', 'asc', thresholds);
  const desc = Core.sortRecords(rows, 'person', 'desc', thresholds);
  assert.deepEqual(asc.map((row) => row.personId), ['ghiffary', 'ghiffary', 'nadyya']);
  assert.deepEqual(asc.map((row) => row.id), ['r1', 'r3', 'r2']);
  assert.deepEqual(desc.map((row) => row.personId), ['nadyya', 'ghiffary', 'ghiffary']);
  assert.deepEqual(desc.map((row) => row.id), ['r2', 'r3', 'r1']);
});

test('personSummary melaporkan ukuran jendela tren yang dipakai', () => {
  assert.equal(Core.personSummary(normalized(series('ghiffary', 4)), 'ghiffary', thresholds).trendWindowSize, 2);
  assert.equal(Core.personSummary(normalized(series('ghiffary', 5)), 'ghiffary', thresholds).trendWindowSize, 2);
  assert.equal(Core.personSummary(normalized(series('ghiffary', 6)), 'ghiffary', thresholds).trendWindowSize, 3);
  assert.equal(Core.personSummary(normalized(series('ghiffary', 9)), 'ghiffary', thresholds).trendWindowSize, 3);
});

test('buildInsights menulis ukuran jendela tren aktual, bukan selalu 3 vs 3', () => {
  const four = Core.buildInsights(normalized(series('ghiffary', 4)), people, thresholds);
  const trendFour = four.find((item) => item.tag === 'Tren');
  assert.ok(trendFour);
  assert.match(trendFour.text, /Rata-rata 2 TO terakhir vs 2 TO awal/);

  const six = Core.buildInsights(normalized(series('ghiffary', 6)), people, thresholds);
  const trendSix = six.find((item) => item.tag === 'Tren');
  assert.ok(trendSix);
  assert.match(trendSix.text, /Rata-rata 3 TO terakhir vs 3 TO awal/);
});

test('buildInsights tidak membandingkan peserta dengan dirinya sendiri', () => {
  const rows = [
    rec('g1', 'ghiffary', '2026-11-01', 70, 80, 170),
    rec('g2', 'ghiffary', '2026-11-08', 70, 80, 170),
    rec('g3', 'ghiffary', '2026-11-08', 75, 85, 175)
  ];
  const insights = Core.buildInsights(normalized(rows), people, thresholds);
  const latest = insights.find((item) => item.tag === 'Terakhir');
  assert.ok(latest);
  assert.doesNotMatch(latest.text, /unggul .* atas Ghiffary/);
  assert.match(latest.text, /^Ghiffary mencatat total 335/);
});

test('buildInsights tetap membandingkan dua peserta berbeda di tanggal terakhir', () => {
  const rows = [
    rec('g1', 'ghiffary', '2026-11-08', 75, 85, 170),
    rec('n1', 'nadyya', '2026-11-08', 65, 80, 170)
  ];
  const insights = Core.buildInsights(normalized(rows), people, thresholds);
  const latest = insights.find((item) => item.tag === 'Terakhir');
  assert.ok(latest);
  assert.match(latest.text, /^Ghiffary unggul 15,0 poin atas Nadyya/);
});

test('validateRecords menerima record valid dengan total dihitung atau cocok', () => {
  const withoutTotal = rec('v1', 'ghiffary', '2026-09-06', 70, 80, 170);
  const withTotal = rec('v2', 'nadyya', '2026-09-06', 65, 80, 166, { total: 311 });
  const result = Core.validateRecords([withoutTotal, withTotal], people);
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.invalidIndexes, []);
});

test('validateRecords menolak skor yang tidak sesuai format tanpa diam-diam menjadi 0', () => {
  const cases = [
    rec('b1', 'ghiffary', '2026-09-06', 68, 80, 170),
    rec('b2', 'ghiffary', '2026-09-06', 70, 82, 170),
    rec('b3', 'ghiffary', '2026-09-06', 70, 80, 170.5),
    rec('b4', 'ghiffary', '2026-09-06', 155, 80, 170),
    rec('b5', 'ghiffary', '2026-09-06', 70, 180, 170),
    rec('b6', 'ghiffary', '2026-09-06', 70, 80, 230)
  ];
  cases.forEach((row, index) => {
    const result = Core.validateRecords([row], people);
    assert.equal(result.ok, false, 'kasus ' + (index + 1) + ' harus ditolak');
    assert.ok(result.invalidIndexes.includes(0));
  });

  const blank = Object.assign(rec('b7', 'ghiffary', '2026-09-06', 70, 80, 170), { twk: '' });
  const blankResult = Core.validateRecords([blank], people);
  assert.equal(blankResult.ok, false);
  assert.ok(blankResult.errors.some((error) => error.field === 'twk'));

  const text = Object.assign(rec('b8', 'ghiffary', '2026-09-06', 70, 80, 170), { tiu: 'abc' });
  const textResult = Core.validateRecords([text], people);
  assert.equal(textResult.ok, false);
  assert.ok(textResult.errors.some((error) => error.field === 'tiu'));
});

test('validateRecords menolak tanggal mustahil, peserta asing, durasi nonpositif, dan total tidak cocok', () => {
  const badDate = rec('d1', 'ghiffary', '2026-02-30', 70, 80, 170);
  const badPerson = rec('d2', 'orang-asing', '2026-09-06', 70, 80, 170);
  const badDuration = rec('d3', 'ghiffary', '2026-09-06', 70, 80, 170, { durationMin: 0 });
  const badTotal = rec('d4', 'ghiffary', '2026-09-06', 70, 80, 170, { total: 399 });
  const badProvider = rec('d5', 'ghiffary', '2026-09-06', 70, 80, 170, { provider: '  ' });
  const result = Core.validateRecords([badDate, badPerson, badDuration, badTotal, badProvider], people);
  assert.equal(result.ok, false);
  const fieldsByIndex = (index) => result.errors.filter((error) => error.index === index).map((error) => error.field);
  assert.ok(fieldsByIndex(0).includes('date'));
  assert.ok(fieldsByIndex(1).includes('personId'));
  assert.ok(fieldsByIndex(2).includes('durationMin'));
  assert.ok(fieldsByIndex(3).includes('total'));
  assert.ok(fieldsByIndex(4).includes('provider'));
});

test('validateRecords mendeteksi id ganda', () => {
  const rows = [
    rec('same', 'ghiffary', '2026-09-06', 70, 80, 170),
    rec('same', 'nadyya', '2026-09-07', 70, 80, 170)
  ];
  const result = Core.validateRecords(rows, people);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.field === 'id' && error.index === 1));
});

test('normalizeRecords menghitung total dari TWK + TIU + TKP', () => {
  const normalized = Core.normalizeRecords([
    rec('n1', 'ghiffary', '2026-09-06', 70, 80, 170, { total: 999 })
  ])[0];
  assert.equal(normalized.total, 320);
  assert.equal(normalized.personId, 'ghiffary');
});

test('validateRecords menerima TO tanpa tanggal dan tanpa durasi', () => {
  const row = rec('u1', 'ghiffary', '', 105, 105, 210, { durationMin: '' });
  const result = Core.validateRecords([row], people);
  assert.equal(result.ok, true);
  const normalized = Core.normalizeRecords([row])[0];
  assert.equal(normalized.date, '');
  assert.equal(normalized.durationMin, null);
  assert.equal(normalized.total, 420);
  const blankDuration = Core.validateRecords([rec('u2', 'ghiffary', '', 105, 105, 210, { durationMin: null })], people);
  assert.equal(blankDuration.ok, true);
});

test('filterRecords mendukung periode none dan urutan memakai seq', () => {
  const rows = normalized([
    rec('a', 'ghiffary', '2026-09-06', 70, 80, 170),
    rec('b', 'ghiffary', '', 80, 90, 180),
    rec('c', 'ghiffary', '', 90, 100, 190)
  ]);
  const undated = Core.filterRecords(rows, { period: 'none' });
  assert.deepEqual(undated.map((row) => row.id), ['b', 'c']);
  const september = Core.filterRecords(rows, { period: '2026-09' });
  assert.deepEqual(september.map((row) => row.id), ['a']);
  const summary = Core.personSummary(rows, 'ghiffary', thresholds);
  assert.equal(summary.latest.id, 'c');
  assert.equal(summary.count, 3);
});

test('buildInsights melewati insight waktu bila semua durasi kosong', () => {
  const rows = normalized([
    rec('g1', 'ghiffary', '', 70, 115, 194, { durationMin: null, provider: 'Al Faiz' }),
    rec('g2', 'ghiffary', '', 110, 135, 208, { durationMin: null, provider: 'Al Faiz' }),
    rec('g3', 'ghiffary', '', 100, 125, 191, { durationMin: null, provider: 'Al Faiz' }),
    rec('g4', 'ghiffary', '', 115, 115, 197, { durationMin: null, provider: 'Al Faiz' })
  ]);
  const insights = Core.buildInsights(rows, people, thresholds);
  assert.equal(insights.some((item) => item.tag === 'Waktu'), false);
  assert.match(insights.find((item) => item.tag === 'Terakhir').text, /^Ghiffary mencatat total 427/);
  assert.match(insights.find((item) => item.tag === 'Tren').text, /Rata-rata 2 TO terakhir vs 2 TO awal: Ghiffary \+5,5 poin/);
});

test('validatePracticeSessions menerima sesi latihan valid dan menolak field kosong', () => {
  const good = { id: 'p1', personId: 'ghiffary', date: '', name: 'Drill TIU', substance: 'Deret angka', subtest: 'tiu', score: '8/10' };
  assert.equal(Core.validatePracticeSessions([good], people).ok, true);
  const bad = [
    Object.assign({}, good, { id: 'p2', name: '' }),
    Object.assign({}, good, { id: 'p3', substance: '' }),
    Object.assign({}, good, { id: 'p4', subtest: 'twk-tiu' }),
    Object.assign({}, good, { id: 'p5', score: '' }),
    Object.assign({}, good, { id: 'p6', date: '2026-02-30' }),
    Object.assign({}, good, { id: 'p7', personId: 'orang-asing' })
  ];
  const result = Core.validatePracticeSessions(bad, people);
  assert.equal(result.ok, false);
  assert.deepEqual(result.invalidIndexes, [0, 1, 2, 3, 4, 5]);
  const normalizedPractice = Core.normalizePracticeSessions([good])[0];
  assert.equal(normalizedPractice.seq, 1);
  assert.equal(normalizedPractice.subtest, 'tiu');
});

test('personSummary menyediakan rata-rata semua TO dan lolos 5 terakhir', () => {
  const rows = [
    rec('x1', 'ghiffary', '2026-09-01', 60, 75, 160),
    rec('x2', 'ghiffary', '2026-09-02', 65, 80, 166),
    rec('x3', 'ghiffary', '2026-09-03', 70, 80, 170),
    rec('x4', 'ghiffary', '2026-09-04', 75, 85, 175),
    rec('x5', 'ghiffary', '2026-09-05', 80, 90, 180)
  ];
  const summary = Core.personSummary(normalized(rows), 'ghiffary', thresholds);
  assert.equal(summary.count, 5);
  assert.equal(summary.avgTotal, (295 + 311 + 320 + 335 + 350) / 5);
  assert.equal(summary.passLast5Count, 4);
});
