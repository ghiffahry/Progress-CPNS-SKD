/*
  Data TO asli. Tanggal dan durasi opsional; kosongkan jika tidak tercatat.
  Field minimum per baris: personId, provider, packageName, twk, tiu, tkp.
  Field total tidak wajib. Jika kosong atau diisi, total selalu dihitung ulang dari TWK + TIU + TKP.
  Validasi core.js: tanggal valid bila diisi, TWK kelipatan 5 (0-150), TIU kelipatan 5 (0-175),
  TKP bilangan bulat (0-225), durasi bilangan bulat > 0 bila diisi, total harus cocok bila diisi.
  personId harus cocok dengan id di people: "ghiffary" atau "nadyya".
  practiceSessions: sesi latihan soal (bukan TO), field: personId, nama pengerjaan (name),
  substansi pengerjaan (substance), substansi tes (subtest: twk/tiu/tkp), skor (score), tanggal opsional.
*/
window.TO_DATA = {
  meta: {
    updatedAt: '2026-12-27',
    isDummy: false,
    thresholds: { twk: 100, tiu: 100, tkp: 200, total: 420 },
    providers: ['Al Faiz', 'Viracun']
  },
  people: [
    { id: 'ghiffary', name: 'Ghiffary', initials: 'G', icon: 'Asset/Icon%20Ghiffary.png' },
    { id: 'nadyya', name: 'Nadyya', initials: 'N', icon: 'Asset/Icon%20Nadyya.png' }
  ],
  defaultTodos: [
    'Bedah 10 soal TIU yang salah',
    'Jaga TWK minimal 100',
    'Latihan TKP sampai 200',
    'Simulasi penuh, target di bawah 95 menit',
    'Review catatan TO terakhir'
  ],
  records: [
    { id: 'g01', personId: 'ghiffary', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 44', twk: 70, tiu: 115, tkp: 194, note: 'Lulus passing grade platform. Perolehan nilai pertama.' },
    { id: 'g02', personId: 'ghiffary', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 40', twk: 110, tiu: 135, tkp: 208, note: 'Lulus passing grade platform.' },
    { id: 'g03', personId: 'ghiffary', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 43', twk: 100, tiu: 125, tkp: 191, note: 'Lulus passing grade platform.' },
    { id: 'g04', personId: 'ghiffary', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 41', twk: 115, tiu: 115, tkp: 197, note: 'Lulus passing grade platform.' },
    { id: 'g05', personId: 'ghiffary', provider: 'Viracun', packageName: 'Tryout SKD Vol 26 · Bundling 3 Tryout SKD Vol. 26, 27, 28', twk: 75, tiu: 145, tkp: 199, durationMin: 96, note: 'Total 419/550; lulus. Durasi 1:36:21, dibulatkan 96 menit; 110/110 soal terjawab.' },
    { id: 'g06', personId: 'ghiffary', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 49', twk: 100, tiu: 135, tkp: 202, note: 'Lulus passing grade platform. Perolehan nilai pertama.' },
    { id: 'g07', personId: 'ghiffary', provider: 'Viracun', packageName: 'Tryout SKD Vol 28 · Bundling 3 Tryout SKD Vol. 26, 27, 28', twk: 135, tiu: 160, tkp: 197, durationMin: 99, note: 'Total 492/550; lulus. Durasi 1:39:03, dibulatkan 99 menit; 110/110 soal terjawab.' },
    { id: 'n01', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 40', twk: 115, tiu: 90, tkp: 184, note: 'Lulus passing grade platform. Perolehan nilai pertama.' },
    { id: 'n02', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 42', twk: 105, tiu: 100, tkp: 195, note: 'Lulus passing grade platform.' },
    { id: 'n03', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 39', twk: 85, tiu: 90, tkp: 203, note: 'Lulus passing grade platform.' },
    { id: 'n04', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 44', twk: 80, tiu: 120, tkp: 210, note: 'Lulus passing grade platform.' },
    { id: 'n05', personId: 'nadyya', provider: 'Viracun', packageName: 'Try Out Viracun', twk: 75, tiu: 90, tkp: 195, durationMin: 89, note: 'Viracun: lulus passing grade (65/80/166). Durasi pengerjaan 01:28:39, dibulatkan 89 menit.' },
    { id: 'n06', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 41', twk: 100, tiu: 105, tkp: 204, note: 'Benar: TWK 20/30, TIU 21/35, TKP 32/45; total 409. Semua subtes di atas passing grade platform.' },
    { id: 'n07', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 50', twk: 115, tiu: 90, tkp: 207, note: 'Lulus passing grade platform. Perolehan nilai pertama.' },
    { id: 'n08', personId: 'nadyya', provider: 'Al Faiz', packageName: 'SKD CASN 2027 - Part 49', twk: 125, tiu: 130, tkp: 198, note: 'Lulus passing grade platform.' }
  ],
  // Sesi 1 sengaja tidak dimasukkan: subtes-nya tidak terbaca di gambar.
  practiceSessions: [
    { id: 'p1', personId: 'ghiffary', date: '2026-12-18', name: 'Sesi 2', substance: 'Drilling soal', subtest: 'tkp', score: '52 dari 65' },
    { id: 'p2', personId: 'ghiffary', date: '2026-12-18', name: 'Sesi 3', substance: 'Drilling soal', subtest: 'tkp', score: '46 dari 50' },
    { id: 'p3', personId: 'ghiffary', date: '2026-12-18', name: 'Sesi 4', substance: 'Drilling soal', subtest: 'tkp', score: '30 dari 30' }
  ]
};
