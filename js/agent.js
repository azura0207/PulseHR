/**
 * agent.js — AI Agent rule-based PulseHR (Iterasi 5).
 * Pipeline: normalisasi → deteksi intent → ekstrak entitas → hitung → format jawaban.
 * Intents baru: greeting, single_metric, compare_chat, whatif_chat, early_warning.
 */

// ─── AGENT_PROFILE ───────────────────────────────────────────────────────────
const AGENT_PROFILE = {
  name: 'PulseHR Agent',
  role: 'HR Wellbeing Analyst',
  context: 'Data agregat level divisi sesuai filter aktif (tidak ada data individu)',
  task: 'Menjawab pertanyaan HR tentang wellbeing, risiko burnout, tren, korelasi, dan memberikan rekomendasi berbasis data',
  outputFormat: '(1) Jawaban langsung · (2) Angka pendukung · (3) Rekomendasi tindakan',
  constraints: [
    'Hanya menggunakan dataset yang sedang dimuat',
    'Tidak pernah mengungkap data individu',
    'Menyatakan dengan jelas bila pertanyaan di luar cakupan',
  ],
};

// ─── Pemetaan intent ──────────────────────────────────────────────────────────
const INTENT_PATTERNS = [
  // Greeting & small talk — cek lebih awal dari privacy agar "hai siapa" tidak di-privacy-refuse
  {
    intent: 'greeting',
    keywords: ['halo', 'hai', 'hi', 'hello', 'selamat pagi', 'selamat siang', 'selamat sore',
               'terima kasih', 'makasih', 'thanks', 'thank you', 'terimakasih'],
  },
  {
    intent: 'privacy_refusal',
    keywords: ['siapa', 'karyawan', 'individu', 'nama', 'who', 'employee', 'person', 'personal',
               'pegawai', 'orang', 'individual', 'terbaik dia', 'terlama', 'tertinggi dia'],
  },
  // Compare via chat — sebelum ranking agar "bandingkan" tidak masuk ranking
  {
    intent: 'compare_chat',
    keywords: ['bandingkan', 'compare', 'banding', 'vs', 'versus', 'dibandingkan'],
  },
  {
    intent: 'ranking',
    keywords: ['paling buruk', 'paling baik', 'terbaik', 'terburuk', 'ranking', 'peringkat',
               'tertinggi', 'terendah', 'worst', 'best', 'top', 'bottom', 'urutan',
               'work-life balance paling', 'wellbeing paling', 'divisi mana yang'],
  },
  {
    intent: 'trend',
    keywords: ['tren', 'trend', 'perkembangan', 'sepanjang tahun', 'dari bulan', 'naik', 'turun',
               'berubah', 'over time', 'historical', 'history', 'grafik', 'sejak', 'progress'],
  },
  {
    intent: 'correlation',
    keywords: ['korelasi', 'berpengaruh', 'hubungan', 'correlation', 'pengaruh', 'keterkaitan',
               'berhubungan', 'affect', 'impact', 'dampak', 'pengaruhi', 'kaitnya'],
  },
  // What-if via chat — sebelum diagnosis agar "kalau" tidak masuk diagnosis
  {
    intent: 'whatif_chat',
    keywords: ['kalau', 'jika', 'if', 'seandainya', 'apa yang terjadi kalau', 'dikurangi',
               'dikurangi berapa', 'simulasi', 'proyeksi', 'what if', 'andai'],
  },
  {
    intent: 'diagnosis',
    keywords: ['kenapa', 'mengapa', 'why', 'alasan', 'penyebab', 'cause', 'masuk risiko',
               'masuk kategori', 'flagged', 'burnout', 'risiko', 'waspada', 'masalahnya'],
  },
  {
    intent: 'recommendation',
    keywords: ['rekomendasi', 'saran', 'solusi', 'apa yang harus', 'bagaimana cara',
               'recommendation', 'suggest', 'improve', 'tingkatkan', 'perbaiki', 'langkah',
               'apa langkah', 'strategi'],
  },
  {
    intent: 'summary',
    keywords: ['ringkasan', 'summary', 'kondisi perusahaan', 'kondisi keseluruhan', 'overview',
               'gambaran', 'laporan', 'report', 'keadaan', 'situasi', 'rangkuman'],
  },
  // Peringatan dini
  {
    intent: 'early_warning',
    keywords: ['peringatan', 'diwaspadai', 'warning', 'perlu diwaspadai', 'ada peringatan',
               'early warning', 'waspada ke depan', 'proyeksi divisi', 'divisi mana yang perlu'],
  },
  {
    intent: 'help',
    keywords: ['bantuan', 'help', 'bisa apa', 'apa saja', 'kemampuan', 'fitur', 'apa yang kamu bisa',
               'apa yang bisa', 'contoh', 'panduan'],
  },
  // Pertanyaan metrik tunggal — cocokkan nama metrik + divisi
  {
    intent: 'single_metric',
    keywords: ['lembur', 'overtime', 'stres', 'stress', 'cuti', 'leave', 'kepuasan', 'satisfaction',
               'work-life balance', 'wlb', 'dukungan atasan', 'manager support', 'akhir pekan',
               'weekend', 'berapa lembur', 'berapa stres', 'berapa cuti', 'berapa kepuasan',
               'rata-rata lembur', 'rata-rata stres'],
  },
];

// ─── Daftar divisi yang dikenali ──────────────────────────────────────────────
const KNOWN_DIVISIONS = ['sales', 'it', 'operasional', 'keuangan', 'hr', 'marketing'];
const DIVISION_MAP = {
  sales: 'Sales', it: 'IT', operasional: 'Operasional',
  keuangan: 'Keuangan', hr: 'HR', marketing: 'Marketing',
};

// ─── Pemetaan nama bulan → format YYYY-MM ─────────────────────────────────────
const MONTH_NAMES = {
  januari: '01', februari: '02', maret: '03', april: '04', mei: '05', juni: '06',
  juli: '07', agustus: '08', september: '09', oktober: '10', november: '11', desember: '12',
  january: '01', february: '02', march: '03', may: '05', june: '06', july: '07',
  august: '08', september2: '09', october: '10', november2: '11', december: '12',
};

// ─── Pemetaan masalah → rekomendasi ──────────────────────────────────────────
const PROBLEM_RECS = {
  overtime: [
    'Evaluasi dan redistribusi beban kerja agar lebih merata antar anggota tim.',
    'Tetapkan batas maksimal lembur (misal 20 jam/bulan) dan pantau setiap minggu.',
    'Tambah kapasitas tim atau gunakan tenaga kontrak pada periode puncak.',
  ],
  leave: [
    'Luncurkan kampanye "Ambil Cutimu" dan jadikan atasan sebagai role model.',
    'Terapkan kebijakan cuti wajib minimal (misal 1 hari/bulan) untuk seluruh tim.',
    'Pastikan beban kerja tidak menumpuk saat seseorang mengambil cuti.',
  ],
  weekend: [
    'Terapkan rotasi jadwal akhir pekan agar tidak selalu orang yang sama.',
    'Berikan kompensasi/penggantian hari libur bagi yang bekerja di akhir pekan.',
    'Kurangi rapat atau penugasan dadakan di akhir pekan.',
  ],
  stress: [
    'Sediakan program konseling atau Employee Assistance Program (EAP).',
    'Lakukan pulse survey lebih sering untuk menangkap tanda-tanda stres lebih awal.',
    'Fasilitasi sesi check-in 1-on-1 rutin antara karyawan dan manajer langsung.',
  ],
  manager: [
    'Adakan pelatihan kepemimpinan dan manajemen wellbeing untuk para manajer.',
    'Ukur skor dukungan atasan secara berkala dan sertakan dalam evaluasi manajer.',
    'Dorong manajer untuk secara aktif menanyakan kondisi anggota timnya.',
  ],
  seasonal: [
    'Siapkan tenaga tambahan (karyawan kontrak / magang) sebelum periode tutup buku.',
    'Distribusikan tugas penutupan laporan ke beberapa minggu, jangan dikumpulkan di akhir bulan.',
    'Berikan cuti atau pengurangan tugas segera setelah periode puncak selesai.',
  ],
};

/**
 * Normalisasi teks: lowercase, hapus semua tanda kutip & tanda baca, collapse spasi.
 */
function normalizeText(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/["""'''«»`]/g, '')   // hapus semua variasi tanda kutip
    .replace(/[?.!,;:]/g, ' ')    // ganti tanda baca dengan spasi
    .replace(/\s+/g, ' ')          // collapse spasi
    .trim();
}

/**
 * Deteksi intent berdasarkan kata kunci.
 * Mengembalikan string intent atau 'unknown'.
 */
function detectIntent(normalized) {
  for (const { intent, keywords } of INTENT_PATTERNS) {
    if (keywords.some(kw => normalized.includes(kw))) return intent;
  }
  return 'unknown';
}

/**
 * Ekstrak nama divisi dari teks.
 * Mengembalikan nama divisi yang canonical atau null.
 */
function extractDivision(normalized) {
  for (const key of KNOWN_DIVISIONS) {
    if (normalized.includes(key)) return DIVISION_MAP[key];
  }
  return null;
}

/**
 * Ekstrak bulan dari teks.
 * Mencoba format YYYY-MM, nama bulan Indonesia, dan singkatan kuartal.
 * Mengembalikan string 'YYYY-MM' atau null.
 * @param {string} normalized
 * @param {Object[]} divMonthData - untuk mendapatkan bulan aktif sebagai default
 */
function extractMonth(normalized, divMonthData) {
  // Format YYYY-MM langsung
  const isoMatch = normalized.match(/\b(2024|2025|2026)-(\d{2})\b/);
  if (isoMatch) return isoMatch[0];

  // Nama bulan Indonesia / Inggris (coba nama panjang dulu)
  for (const [name, num] of Object.entries(MONTH_NAMES)) {
    if (normalized.includes(name.replace(/\d/, ''))) {
      // Cari tahun terdekat
      const yearMatch = normalized.match(/\b(2024|2025|2026)\b/);
      const year = yearMatch ? yearMatch[1] : (divMonthData && divMonthData.length
        ? [...new Set(divMonthData.map(d => d.month.split('-')[0]))].sort().pop()
        : '2025');
      return `${year}-${num}`;
    }
  }

  // "bulan ini" / "bulan terakhir" / "sekarang"
  if (/bulan ini|bulan terakhir|sekarang|terbaru|last month/.test(normalized)) {
    if (divMonthData && divMonthData.length) {
      const months = [...new Set(divMonthData.map(d => d.month))].sort();
      return months[months.length - 1];
    }
  }

  return null;
}

/**
 * Deteksi metrik dari teks normalisasi.
 * Mengembalikan { key, label, unit } atau null.
 */
function extractMetric(normalized) {
  const METRIC_MAP = [
    { patterns: ['lembur', 'overtime', 'jam kerja tambahan'], key: 'avgOT', label: 'lembur', unit: ' jam/bulan' },
    { patterns: ['stres', 'stress', 'tekanan kerja'], key: 'avgStress', label: 'stres', unit: '/5' },
    { patterns: ['cuti', 'leave', 'hari libur', 'utilisasi cuti', 'pemakaian cuti'], key: 'avgLeave', label: 'cuti', unit: ' hari/bulan' },
    { patterns: ['kepuasan', 'satisfaction', 'puas'], key: 'avgSatisfaction', label: 'kepuasan', unit: '/5' },
    { patterns: ['work-life balance', 'wlb', 'keseimbangan kerja'], key: 'avgWLB', label: 'work-life balance', unit: '/5' },
    { patterns: ['dukungan atasan', 'manager support', 'atasan', 'manajer'], key: 'avgManagerSupport', label: 'dukungan atasan', unit: '/5' },
    { patterns: ['akhir pekan', 'weekend', 'kerja sabtu', 'kerja minggu'], key: 'avgWE', label: 'kerja akhir pekan', unit: ' hari/bulan' },
    { patterns: ['wellbeing', 'skor', 'score', 'nilai wellbeing'], key: 'wellbeing', label: 'wellbeing score', unit: '/100' },
  ];
  for (const m of METRIC_MAP) {
    if (m.patterns.some(p => normalized.includes(p))) return m;
  }
  return null;
}

// ─── Handler per intent ───────────────────────────────────────────────────────

function handlePrivacyRefusal() {
  return `🔒 **Maaf, pertanyaan ini tidak dapat dijawab.**

PulseHR hanya menampilkan data **agregat per divisi** untuk menjaga privasi karyawan. Saya tidak menyimpan atau menampilkan data individu seperti nama, ID karyawan, atau riwayat personal.

Silakan tanyakan tentang kondisi atau tren **per divisi**, misalnya:
- Divisi mana yang lembur paling tinggi?
- Bagaimana tren wellbeing divisi Sales?`;
}

/**
 * Handle sapaan dan small talk.
 */
function handleGreeting(normalized) {
  const isThankYou = /terima kasih|makasih|thanks|thank you|terimakasih/.test(normalized);
  if (isThankYou) {
    return `😊 **Sama-sama!**

Senang bisa membantu. Jika ada pertanyaan lain tentang kondisi wellbeing divisi, silakan tanyakan kapan saja.

**Contoh pertanyaan:**
- Berapa lembur Sales di bulan Juni?
- Bandingkan Sales dan HR
- Divisi mana yang perlu diwaspadai?`;
  }

  return `👋 **Halo! Saya PulseHR Agent.**

Saya siap membantu Anda menganalisis data wellbeing karyawan per divisi. Apa yang ingin Anda ketahui?

**Contoh pertanyaan yang bisa saya jawab:**
- Berapa lembur Sales di bulan Juni?
- Bandingkan Sales dan HR
- Kenapa divisi Keuangan berisiko?
- Divisi mana yang perlu diwaspadai?`;
}

function handleRanking(divMonthData) {
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const lastData = divMonthData
    .filter(d => d.month === lastMonth)
    .sort((a, b) => a.wellbeing - b.wellbeing);

  if (lastData.length === 0) return 'Tidak ada data untuk periode yang dipilih.';

  const worst = lastData[0];
  const best = lastData[lastData.length - 1];

  const rows = lastData.map((d, i) => {
    const icon = d.wellbeing >= 70 ? '🟢' : d.wellbeing >= 50 ? '🟡' : '🔴';
    return `${i + 1}. **${d.division}** — ${d.wellbeing.toFixed(1)} (${d.status}) ${icon}`;
  }).join('\n');

  const wlbRanked = [...divMonthData.filter(d => d.month === lastMonth)]
    .sort((a, b) => a.avgWLB - b.avgWLB);
  const wlbWorst = wlbRanked[0];

  return `📊 **Ranking Wellbeing Score (${lastMonth}):**

${rows}

**Work-Life Balance terendah:** Divisi **${wlbWorst.division}** dengan rata-rata WLB ${wlbWorst.avgWLB.toFixed(1)}/5.

💡 **Rekomendasi:** Prioritaskan perhatian pada divisi **${worst.division}** (skor ${worst.wellbeing.toFixed(1)}) dan tinjau ulang distribusi beban kerja.`;
}

function handleTrend(divMonthData, division) {
  const divs = division
    ? [division]
    : [...new Set(divMonthData.map(d => d.division))].sort();

  const results = divs.map(div => {
    const data = divMonthData.filter(d => d.division === div).sort((a, b) => a.month.localeCompare(b.month));
    if (data.length === 0) return null;

    const first = data[0];
    const last = data[data.length - 1];
    const minEntry = data.reduce((m, d) => d.wellbeing < m.wellbeing ? d : m, data[0]);
    const maxEntry = data.reduce((m, d) => d.wellbeing > m.wellbeing ? d : m, data[0]);
    const delta = last.wellbeing - first.wellbeing;
    const arah = delta > 2 ? '📈 membaik' : delta < -2 ? '📉 memburuk' : '➡️ stabil';

    // Deteksi lonjakan musiman vs penurunan kronik
    let insight = '';
    const scores = data.map(d => d.wellbeing);
    const isChronicDecline = data.length >= 4 &&
      scores.slice(-3).every((s, i, arr) => i === 0 || s <= arr[i - 1]);

    if (isChronicDecline) insight = '⚠️ Terdeteksi **penurunan kronik** (steady decline) — perlu intervensi segera.';
    else if (Analytics.isSeasonal(data)) insight = '📅 Terdeteksi **lonjakan risiko musiman** (seasonal spike) — terkait periode tertentu (tutup buku Maret/Desember). Kondisi di luar periode tersebut relatif normal.';

    return `**${div}** ${arah}: ${first.wellbeing.toFixed(1)} → ${last.wellbeing.toFixed(1)} | Terendah: ${minEntry.wellbeing.toFixed(1)} (${minEntry.month}) | Tertinggi: ${maxEntry.wellbeing.toFixed(1)} (${maxEntry.month})${insight ? '\n' + insight : ''}`;
  }).filter(Boolean);

  const header = division ? `📈 **Tren Wellbeing — ${division}**` : '📈 **Tren Wellbeing Semua Divisi**';
  return `${header}

${results.join('\n\n')}

💡 Gunakan grafik Line Chart di dashboard untuk melihat visualisasi tren secara lebih detail.`;
}

function handleCorrelation(divMonthData) {
  const corr = Analytics.calcCorrelations(divMonthData);

  const otSatInterp = Analytics.interpretR(corr.otSat, 'Lembur ↔ Kepuasan');
  const otStressInterp = Analytics.interpretR(corr.otStress, 'Lembur ↔ Stres');
  const weWLBInterp = Analytics.interpretR(corr.weWLB, 'Kerja Akhir Pekan ↔ WLB');

  const absOtSat = Math.abs(corr.otSat);
  let insightOtSat = absOtSat > 0.6
    ? 'Hubungan **kuat**: setiap penambahan lembur secara konsisten dikaitkan dengan penurunan kepuasan kerja.'
    : absOtSat > 0.3
    ? 'Hubungan **sedang**: lembur berpengaruh terhadap kepuasan, namun faktor lain juga berkontribusi.'
    : 'Hubungan **lemah**: lembur bukan satu-satunya penentu kepuasan kerja.';

  return `🔗 **Analisis Korelasi (Pearson r)**

- ${otSatInterp}
- ${otStressInterp}
- ${weWLBInterp}

**Insight:** ${insightOtSat}

Nilai r berkisar -1 hingga +1. Interpretasi: |r| < 0,3 = lemah · 0,3–0,6 = sedang · > 0,6 = kuat.

💡 **Rekomendasi:** Karena lembur berkorelasi kuat dengan stres dan penurunan kepuasan, kebijakan pembatasan jam lembur adalah intervensi yang paling berdampak.`;
}

/**
 * Handle diagnosis risiko burnout — membedakan kronik vs musiman.
 * Fix A2: Keuangan mendapat penjelasan musiman yang spesifik.
 */
function handleDiagnosis(divMonthData, division, burnoutFlags) {
  const flags = burnoutFlags || Analytics.calcBurnoutFlags(divMonthData);

  if (!division) {
    const risked = flags.filter(f => f.flagged);
    if (risked.length === 0) return 'Tidak ada divisi yang saat ini berstatus risiko burnout berdasarkan data yang dimuat.';
    const lines = risked.map(f => `**${f.division}** (Skor: ${f.latestScore?.toFixed(1) ?? '-'}): ${f.reasons.join(' · ')}`).join('\n');
    return `🔴 **Divisi yang Terflag Risiko Burnout:**\n\n${lines}\n\n💡 Lihat tabel Risiko Burnout di dashboard untuk detail kriteria.`;
  }

  const flag = flags.find(f => f.division === division);
  if (!flag) return `Tidak ada data burnout untuk divisi ${division}.`;

  // Periksa apakah pola musiman
  const divData = divMonthData.filter(d => d.division === division).sort((a, b) => a.month.localeCompare(b.month));
  const scores = divData.map(d => d.wellbeing);
  const isChronicDecline = scores.length >= 4 &&
    scores.slice(-3).every((s, i, arr) => i === 0 || s <= arr[i - 1]);
  const isSeason = Analytics.isSeasonal(divData);

  if (!flag.flagged) {
    let typeNote = '';
    if (isSeason) typeNote = '\n\n📅 Catatan: divisi ini memiliki pola **musiman** — skor cenderung turun di Maret dan Desember (tutup buku), lalu pulih di bulan-bulan lain.';
    return `✅ Divisi **${division}** saat ini **tidak terflag** risiko burnout (memenuhi < 2 kriteria). Skor: ${flag.latestScore?.toFixed(1) ?? '-'}.${typeNote}`;
  }

  const reasons = flag.reasons.map((r, i) => `${i + 1}. ${r}`).join('\n');

  // Teks tipe risiko
  let typeExplain = '';
  let seasonalRecs = '';
  if (isChronicDecline) {
    typeExplain = '\n\n⚠️ **Tipe: Penurunan Kronik** — skor turun secara bertahap selama beberapa bulan berturut-turut. Intervensi menyeluruh diperlukan.';
  } else if (isSeason) {
    typeExplain = '\n\n📅 **Tipe: Musiman (Seasonal Spike)** — risiko ini dipicu oleh periode tertentu (kemungkinan tutup buku Maret & Desember). Di bulan-bulan lain, kondisi divisi ini relatif normal.';
    seasonalRecs = `\n\n💡 **Rekomendasi untuk risiko musiman ${division}:**\n1. Siapkan tenaga tambahan (kontrak/magang) sebelum Maret dan Desember.\n2. Distribusikan tugas penutupan laporan ke beberapa minggu, jangan dikumpulkan di akhir bulan.\n3. Berikan cuti atau pengurangan beban segera setelah periode tutup buku selesai.`;
  }

  return `🔴 **Diagnosis Risiko Burnout — ${division}**

Divisi **${division}** memenuhi **${flag.criteria.length} dari 4 kriteria** burnout:

${reasons}

Skor Wellbeing saat ini: **${flag.latestScore?.toFixed(1) ?? '-'}** (${Analytics.getStatus(flag.latestScore || 0)}).${typeExplain}${seasonalRecs}`;
}

function handleRecommendation(divMonthData, division) {
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  let targetData;
  if (division) {
    targetData = divMonthData.find(d => d.division === division && d.month === lastMonth);
  } else {
    const worst = divMonthData
      .filter(d => d.month === lastMonth)
      .sort((a, b) => a.wellbeing - b.wellbeing)[0];
    targetData = worst;
    division = worst?.division;
  }

  if (!targetData) return `Tidak ada data untuk divisi ${division} pada periode yang dipilih.`;

  // Cek musiman
  const divData = divMonthData.filter(d => d.division === division).sort((a, b) => a.month.localeCompare(b.month));
  const isSeason = Analytics.isSeasonal(divData);

  const problems = [];
  if (isSeason) problems.push('seasonal');
  if (targetData.avgOT > 25) problems.push('overtime');
  if (targetData.avgWE > 2) problems.push('weekend');
  const monthNum = parseInt(lastMonth.split('-')[1], 10);
  const cumAvgLeave = divMonthData
    .filter(d => d.division === division && d.month <= lastMonth)
    .reduce((s, d) => s + d.avgLeave, 0);
  if (monthNum > 0 && (cumAvgLeave / monthNum) < 0.3) problems.push('leave');
  if (targetData.avgStress >= 3.5) problems.push('stress');
  if (targetData.avgManagerSupport < 3) problems.push('manager');

  if (problems.length === 0) problems.push('stress'); // fallback

  const recs = problems.flatMap(p => PROBLEM_RECS[p] || []).slice(0, 5);
  const recLines = recs.map((r, i) => `${i + 1}. ${r}`).join('\n');

  const problemLabels = {
    overtime: 'Lembur tinggi', leave: 'Cuti kurang terpakai', weekend: 'Kerja akhir pekan berlebih',
    stress: 'Stres tinggi', manager: 'Dukungan atasan rendah', seasonal: 'Risiko musiman (tutup buku)',
  };

  return `💡 **Rekomendasi untuk Divisi ${division}** (Skor: ${targetData.wellbeing.toFixed(1)} — ${targetData.status})

**Masalah dominan:** ${problems.map(p => problemLabels[p] || p).join(', ')}

**Rekomendasi tindakan:**
${recLines}

📌 Pantau kembali setelah 1–2 bulan penerapan untuk melihat dampaknya.`;
}

function handleSummary(divMonthData, burnoutFlags) {
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const lastData = divMonthData.filter(d => d.month === lastMonth);

  if (lastData.length === 0) return 'Tidak ada data untuk periode yang dipilih.';

  const avgWB = lastData.reduce((s, d) => s + d.wellbeing, 0) / lastData.length;
  const riskDivs = lastData.filter(d => d.status === 'Risiko').map(d => d.division);
  const sehatDivs = lastData.filter(d => d.status === 'Sehat').map(d => d.division);
  const waspadaDivs = lastData.filter(d => d.status === 'Waspada').map(d => d.division);

  const avgOT = lastData.reduce((s, d) => s + d.avgOT, 0) / lastData.length;
  const flags = burnoutFlags || Analytics.calcBurnoutFlags(divMonthData);
  const flaggedCount = flags.filter(f => f.flagged).length;

  const corr = Analytics.calcCorrelations(divMonthData);
  const insightCorr = Math.abs(corr.otSat) > 0.4
    ? `Terdapat korelasi negatif ${Math.abs(corr.otSat) > 0.6 ? 'kuat' : 'sedang'} antara lembur dan kepuasan (r=${corr.otSat.toFixed(2)}).`
    : `Korelasi lembur–kepuasan relatif lemah pada periode ini (r=${corr.otSat.toFixed(2)}).`;

  return `📋 **Ringkasan Kondisi Perusahaan — ${lastMonth}**

🔢 **KPI Utama:**
- Rata-rata Wellbeing Score: **${avgWB.toFixed(1)}** (${Analytics.getStatus(avgWB)})
- Rata-rata lembur per karyawan: **${avgOT.toFixed(1)} jam/bulan**
- Jumlah divisi terflag risiko burnout: **${flaggedCount}**

📊 **Status per Divisi:**
${riskDivs.length ? `🔴 Risiko: ${riskDivs.join(', ')}` : ''}
${waspadaDivs.length ? `🟡 Waspada: ${waspadaDivs.join(', ')}` : ''}
${sehatDivs.length ? `🟢 Sehat: ${sehatDivs.join(', ')}` : ''}

🔍 **Insight Utama:** ${insightCorr}

💡 **Rekomendasi:** Fokuskan program wellbeing pada divisi ${riskDivs.length ? riskDivs.join(' & ') : 'dengan skor terendah'} segera.`;
}

/**
 * Handle pertanyaan metrik tunggal: "Berapa lembur Sales di bulan Juni?"
 * Fix B2: jawab dengan nilai, perbandingan rata-rata perusahaan, dan perbandingan bulan lalu.
 */
function handleSingleMetric(normalized, divMonthData) {
  const division = extractDivision(normalized);
  const metricInfo = extractMetric(normalized);
  const monthStr = extractMonth(normalized, divMonthData);

  // Jika tidak ada divisi atau metrik, arahkan ke pertanyaan yang lebih spesifik
  if (!division && !metricInfo) {
    return `🤔 Mohon sebutkan nama divisi dan metrik yang ingin ditanyakan.\n\nContoh: "Berapa lembur Sales di bulan Juni?" atau "Stres divisi IT bulan ini?"`;
  }

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const targetMonth = monthStr || months[months.length - 1];
  const prevMonth = months[months.indexOf(targetMonth) - 1] || null;

  // Jika metrik tapi tidak ada divisi — tampilkan semua divisi
  if (!division && metricInfo) {
    const allDivData = divMonthData.filter(d => d.month === targetMonth);
    if (allDivData.length === 0) return `Tidak ada data untuk bulan ${targetMonth}.`;
    const rows = allDivData
      .sort((a, b) => a[metricInfo.key] - b[metricInfo.key])
      .map(d => `- **${d.division}**: ${(d[metricInfo.key] || 0).toFixed(1)}${metricInfo.unit}`)
      .join('\n');
    return `📊 **${metricInfo.label.charAt(0).toUpperCase() + metricInfo.label.slice(1)} semua divisi — ${targetMonth}:**\n\n${rows}`;
  }

  // Spesifik divisi + metrik
  const targetData = divMonthData.find(d => d.division === division && d.month === targetMonth);
  if (!targetData) return `Tidak ada data untuk divisi **${division}** pada bulan **${targetMonth}**.`;

  const val = targetData[metricInfo.key];
  if (val === undefined) return `Metrik tersebut tidak tersedia.`;

  // Rata-rata semua divisi pada bulan yang sama
  const allSameMonth = divMonthData.filter(d => d.month === targetMonth);
  const companyAvg = allSameMonth.reduce((s, d) => s + (d[metricInfo.key] || 0), 0) / allSameMonth.length;

  // Perbandingan dengan bulan sebelumnya
  let prevText = '';
  if (prevMonth) {
    const prevData = divMonthData.find(d => d.division === division && d.month === prevMonth);
    if (prevData) {
      const prevVal = prevData[metricInfo.key];
      const delta = val - prevVal;
      const arah = Math.abs(delta) < 0.05 ? 'sama' : delta > 0 ? `naik ${Math.abs(delta).toFixed(1)}` : `turun ${Math.abs(delta).toFixed(1)}`;
      prevText = `\n- Dibanding bulan lalu (${prevMonth}): **${arah}** (${prevVal.toFixed(1)}${metricInfo.unit} → ${val.toFixed(1)}${metricInfo.unit})`;
    }
  }

  const vsAvg = val - companyAvg;
  const vsAvgText = Math.abs(vsAvg) < 0.05
    ? 'sama dengan rata-rata perusahaan'
    : vsAvg > 0 ? `${vsAvg.toFixed(1)} di atas rata-rata perusahaan` : `${Math.abs(vsAvg).toFixed(1)} di bawah rata-rata perusahaan`;

  return `📊 **${metricInfo.label.charAt(0).toUpperCase() + metricInfo.label.slice(1)} — ${division} (${targetMonth})**

- Nilai: **${val.toFixed(1)}${metricInfo.unit}**
- Rata-rata perusahaan: ${companyAvg.toFixed(1)}${metricInfo.unit} (${division} ${vsAvgText})${prevText}`;
}

/**
 * Handle perbandingan dua divisi via chat.
 * Fix B3: tampilkan 3 perbedaan terbesar + hint ke panel Compare.
 */
function handleCompareChat(normalized, divMonthData) {
  // Ekstrak dua divisi
  const foundDivs = KNOWN_DIVISIONS.filter(k => normalized.includes(k)).map(k => DIVISION_MAP[k]);
  if (foundDivs.length < 2) {
    return `Untuk membandingkan, sebutkan dua nama divisi. Contoh: "Bandingkan Sales dan HR".\n\nAnda juga bisa menggunakan panel **Perbandingan Dua Divisi** di dashboard untuk perbandingan lengkap.`;
  }

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const divA = foundDivs[0];
  const divB = foundDivs[1];

  const dA = divMonthData.find(d => d.division === divA && d.month === lastMonth);
  const dB = divMonthData.find(d => d.division === divB && d.month === lastMonth);
  if (!dA || !dB) return `Tidak ada data untuk ${divA} atau ${divB} pada periode terakhir.`;

  // Metrik perbandingan — format sederhana
  const metrics = [
    { label: 'Wellbeing Score', key: 'wellbeing', unit: '/100', higherBetter: true },
    { label: 'Lembur', key: 'avgOT', unit: ' jam', higherBetter: false },
    { label: 'Stres', key: 'avgStress', unit: '/5', higherBetter: false },
    { label: 'Kepuasan', key: 'avgSatisfaction', unit: '/5', higherBetter: true },
    { label: 'Work-Life Balance', key: 'avgWLB', unit: '/5', higherBetter: true },
    { label: 'Kerja Akhir Pekan', key: 'avgWE', unit: ' hari', higherBetter: false },
    { label: 'Dukungan Atasan', key: 'avgManagerSupport', unit: '/5', higherBetter: true },
  ];

  // Hitung selisih ternormalisasi untuk menemukan 3 terbesar
  const diffs = metrics.map(m => {
    const vA = dA[m.key] || 0;
    const vB = dB[m.key] || 0;
    // Normalisasi kasar: bandingkan persentase selisih terhadap range yang masuk akal
    const range = m.key === 'wellbeing' ? 100 : m.key === 'avgOT' ? 40 : 4;
    const relDiff = Math.abs(vA - vB) / range;
    const aBetter = m.higherBetter ? vA > vB : vA < vB;
    return { ...m, vA, vB, relDiff, aBetter };
  }).sort((a, b) => b.relDiff - a.relDiff);

  const top3 = diffs.slice(0, 3);
  const lines = top3.map(m => {
    const winner = m.aBetter ? divA : (m.vA === m.vB ? '=' : divB);
    return `- **${m.label}:** ${divA} ${m.vA.toFixed(1)}${m.unit} vs ${divB} ${m.vB.toFixed(1)}${m.unit} → ${winner === '=' ? 'sama' : `✅ ${winner} lebih baik`}`;
  }).join('\n');

  // Hitung siapa lebih unggul secara keseluruhan
  const aWins = diffs.filter(m => m.aBetter).length;
  const bWins = diffs.filter(m => !m.aBetter && m.vA !== m.vB).length;
  const overall = aWins > bWins ? divA : aWins < bWins ? divB : 'seimbang';
  const overallText = overall === 'seimbang'
    ? `${divA} dan ${divB} cukup seimbang secara keseluruhan.`
    : `Secara keseluruhan, **${overall}** lebih unggul di lebih banyak metrik (${overall === divA ? aWins : bWins} dari ${metrics.length}).`;

  return `⚖️ **Perbandingan ${divA} vs ${divB} — 3 Perbedaan Terbesar (${lastMonth})**

${lines}

📌 **Kesimpulan:** ${overallText}

💡 Buka panel **Perbandingan Dua Divisi** di dashboard untuk tabel lengkap 8 metrik dan radar chart.`;
}

/**
 * Handle simulasi what-if via chat.
 * Fix B4: "Kalau lembur Sales dikurangi 20%, skornya jadi berapa?"
 */
function handleWhatifChat(normalized, divMonthData) {
  const division = extractDivision(normalized);

  // Coba deteksi persentase dari teks
  const pctMatch = normalized.match(/(\d+)\s*%/);
  const pct = pctMatch ? parseInt(pctMatch[1]) : 20; // default 20%

  // Deteksi apakah pertanyaan tentang lembur atau akhir pekan
  const isWeekend = /akhir pekan|weekend|sabtu|minggu/.test(normalized);
  const otReduction = isWeekend ? 0 : Math.min(50, pct);
  const weReduction = isWeekend ? Math.min(50, pct) : 0;

  if (!division) {
    return `Untuk simulasi, sebutkan nama divisi. Contoh: "Kalau lembur Sales dikurangi 20%, skornya jadi berapa?"`;
  }

  const results = Analytics.simulateWhatIf(divMonthData, division, otReduction, weReduction);
  if (results.length === 0) return `Tidak ada data untuk divisi **${division}**.`;

  const r = results[0];
  const delta = r.afterScore - r.beforeScore;
  const absDelta = Math.abs(delta);
  const noChange = absDelta < 0.05;

  const changeType = isWeekend ? 'kerja akhir pekan' : 'lembur';
  const changeText = noChange
    ? 'Tidak ada perubahan'
    : delta > 0
      ? `Naik **+${absDelta.toFixed(1)} poin**`
      : `Turun **${absDelta.toFixed(1)} poin**`;

  const statusNote = r.beforeStatus !== r.afterStatus
    ? `\n🎯 **Status berubah:** ${r.beforeStatus} → ${r.afterStatus}`
    : `\nStatus tetap: ${r.afterStatus}`;

  return `🎛️ **Simulasi What-if — ${division}**

Jika ${changeType} dikurangi **${isWeekend ? weReduction : otReduction}%**:

- Sebelum: **${r.beforeScore.toFixed(1)}/100** (${r.beforeStatus})
- Sesudah: **${r.afterScore.toFixed(1)}/100** (${r.afterStatus})
- Perubahan: ${changeText}${statusNote}

⚠️ Ini adalah **estimasi berbasis pola historis**, bukan kepastian. Gunakan panel Simulasi Kebijakan untuk eksplorasi lebih lengkap.`;
}

/**
 * Handle pertanyaan peringatan dini.
 * Fix C4: jawab menggunakan calcEarlyWarnings.
 */
function handleEarlyWarning(divMonthData) {
  const warnings = Analytics.calcEarlyWarnings(divMonthData);
  const active = warnings.filter(w => w.warning);

  if (active.length === 0) {
    return `✅ **Tidak ada peringatan dini** untuk periode ini.\n\nSemua divisi yang saat ini Sehat atau Waspada tidak menunjukkan tren penurunan yang mengkhawatirkan dalam 3 bulan ke depan berdasarkan data historis.`;
  }

  const lines = active.map(w => {
    const nextStatus = w.nextThreshold === 70 ? 'Waspada' : 'Risiko';
    return `⚠️ **${w.division}** — saat ini ${w.currentScore.toFixed(1)} (${w.currentStatus}), tren turun ${Math.abs(w.slope).toFixed(2)} poin/bulan. Diperkirakan masuk **${nextStatus}** dalam ±${w.monthsUntilThreshold} bulan.`;
  }).join('\n');

  return `🚨 **Peringatan Dini — Divisi yang Perlu Diwaspadai**

${lines}

💡 **Rekomendasi:** Lakukan intervensi pencegahan sekarang sebelum status berubah menjadi lebih buruk. Periksa faktor lembur dan stres pada divisi ini.

📌 Lihat badge peringatan di kartu divisi dan tabel Peringatan Dini di dashboard.`;
}

function handleHelp() {
  return `🤖 **PulseHR Agent — Kemampuan Saya**

Saya adalah AI agent berbasis aturan yang menganalisis data wellbeing karyawan per divisi. Saya bisa menjawab pertanyaan tentang:

1. 📊 **Ranking** — Divisi mana yang wellbeing-nya paling buruk atau terbaik?
2. 📈 **Tren** — Bagaimana tren wellbeing divisi Sales sepanjang tahun?
3. 🔗 **Korelasi** — Apakah lembur berpengaruh terhadap kepuasan kerja?
4. 🔍 **Diagnosis** — Kenapa divisi Sales masuk kategori risiko?
5. 💡 **Rekomendasi** — Apa yang harus dilakukan untuk divisi Operasional?
6. 📋 **Ringkasan** — Buatkan ringkasan kondisi perusahaan bulan ini.
7. 📊 **Metrik spesifik** — Berapa lembur Sales di bulan Juni?
8. ⚖️ **Perbandingan** — Bandingkan Sales dan HR.
9. 🎛️ **Simulasi** — Kalau lembur Sales dikurangi 20%, skornya jadi berapa?
10. ⚠️ **Peringatan dini** — Divisi mana yang perlu diwaspadai?

Yang tidak bisa saya lakukan: menampilkan data individu karyawan — demi menjaga privasi.

Ketik pertanyaan Anda atau klik salah satu contoh pertanyaan!`;
}

/**
 * Handle pertanyaan yang tidak dikenali.
 * Fix A4: hapus tanda kutip di sekitar kata "bantuan".
 */
function handleUnknown(query) {
  return `🤔 **Pertanyaan di Luar Cakupan**

Maaf, saya tidak dapat memahami pertanyaan: *${query}*

Topik yang bisa saya bantu:
- Ranking dan perbandingan divisi
- Tren wellbeing per divisi
- Korelasi lembur–kepuasan–stres
- Diagnosis penyebab risiko burnout
- Rekomendasi kebijakan HR
- Ringkasan kondisi perusahaan

Ketik bantuan untuk melihat daftar lengkap kemampuan saya.`;
}

// ─── Fungsi utama: proses pertanyaan ─────────────────────────────────────────

/**
 * Proses pertanyaan pengguna dan kembalikan jawaban teks.
 * @param {string} query - pertanyaan pengguna
 * @param {Object[]} divMonthData - hasil aggregateByDivisionMonth (sudah difilter)
 * @param {Object[]|null} burnoutFlags - opsional, pre-computed flags
 */
function processQuery(query, divMonthData, burnoutFlags) {
  if (!query || !divMonthData || divMonthData.length === 0) {
    return 'Tidak ada data yang dimuat. Silakan reset ke data contoh atau upload CSV yang valid.';
  }

  const normalized = normalizeText(query);
  const intent = detectIntent(normalized);
  const division = extractDivision(normalized);

  switch (intent) {
    case 'greeting':
      return handleGreeting(normalized);
    case 'privacy_refusal':
      return handlePrivacyRefusal();
    case 'ranking':
      return handleRanking(divMonthData);
    case 'trend':
      return handleTrend(divMonthData, division);
    case 'correlation':
      return handleCorrelation(divMonthData);
    case 'diagnosis':
      return handleDiagnosis(divMonthData, division, burnoutFlags);
    case 'recommendation':
      return handleRecommendation(divMonthData, division);
    case 'summary':
      return handleSummary(divMonthData, burnoutFlags);
    case 'help':
      return handleHelp();
    case 'single_metric':
      return handleSingleMetric(normalized, divMonthData);
    case 'compare_chat':
      return handleCompareChat(normalized, divMonthData);
    case 'whatif_chat':
      return handleWhatifChat(normalized, divMonthData);
    case 'early_warning':
      return handleEarlyWarning(divMonthData);
    default:
      return handleUnknown(query);
  }
}

// ─── Render markdown sederhana ke HTML ───────────────────────────────────────
function markdownToHtml(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')  // bold
    .replace(/\*(.*?)\*/g, '<em>$1</em>')               // italic
    .replace(/^(#{1,3})\s(.+)$/gm, (_, h, t) => `<h${h.length + 2}>${t}</h${h.length + 2}>`)
    .replace(/\n/g, '<br>');
}

// Ekspor global
window.Agent = {
  AGENT_PROFILE,
  processQuery,
  markdownToHtml,
  detectIntent,
  extractDivision,
};
