/**
 * agent.js — AI Agent rule-based PulseHR.
 * Pipeline: normalisasi → deteksi intent → ekstrak entitas → hitung → format jawaban.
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
  {
    intent: 'privacy_refusal',
    keywords: ['siapa', 'karyawan', 'individu', 'nama', 'who', 'employee', 'person', 'personal',
               'pegawai', 'orang', 'individual', 'terbaik dia', 'terlama', 'tertinggi dia'],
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
  {
    intent: 'help',
    keywords: ['bantuan', 'help', 'bisa apa', 'apa saja', 'kemampuan', 'fitur', 'apa yang kamu bisa',
               'apa yang bisa', 'contoh', 'panduan'],
  },
];

// ─── Daftar divisi yang dikenali ──────────────────────────────────────────────
const KNOWN_DIVISIONS = ['sales', 'it', 'operasional', 'keuangan', 'hr', 'marketing'];
const DIVISION_MAP = {
  sales: 'Sales', it: 'IT', operasional: 'Operasional',
  keuangan: 'Keuangan', hr: 'HR', marketing: 'Marketing',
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
};

/**
 * Normalisasi teks: lowercase, hapus semua tanda kutip & tanda baca, collapse spasi.
 * Mendukung: bantuan · "Bantuan" · 'help' · BANTUAN! · "bantuan?"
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
 * Ekstrak bulan/kuartal dari teks (opsional, untuk penggunaan masa depan).
 */
function extractMonth(normalized) {
  const m = normalized.match(/\b(2025-\d{2}|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b/);
  return m ? m[1] : null;
}

// ─── Handler per intent ───────────────────────────────────────────────────────

function handlePrivacyRefusal() {
  return `🔒 **Maaf, pertanyaan ini tidak dapat dijawab.**

PulseHR hanya menampilkan data **agregat per divisi** untuk menjaga privasi karyawan. Saya tidak menyimpan atau menampilkan data individu seperti nama, ID karyawan, atau riwayat personal.

Silakan tanyakan tentang kondisi atau tren **per divisi**, misalnya:
- Divisi mana yang lembur paling tinggi?
- Bagaimana tren wellbeing divisi Sales?`;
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

  // Periksa work-life balance khusus
  const wlbRanked = [...divMonthData.filter(d => d.month === lastMonth)]
    .sort((a, b) => a.avgWLB - b.avgWLB);
  const wlbWorst = wlbRanked[0];

  return `📊 **Ranking Wellbeing Score (${lastMonth}):**

${rows}

**Work-Life Balance terendah:** Divisi **${wlbWorst.division}** dengan rata-rata WLB ${wlbWorst.avgWLB.toFixed(2)}/5.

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
    const hasSeasonalSpike = data.some(d => {
      const m = parseInt(d.month.split('-')[1]);
      return (m === 3 || m === 12) && d.wellbeing < (data.reduce((s, x) => s + x.wellbeing, 0) / data.length) - 5;
    });

    if (isChronicDecline) insight = '⚠️ Terdeteksi **penurunan kronik** (steady decline) — perlu intervensi segera.';
    else if (hasSeasonalSpike) insight = '📅 Terdeteksi **lonjakan risiko musiman** (seasonal spike) — terkait periode tertentu (misalnya tutup buku).';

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

function handleDiagnosis(divMonthData, division, burnoutFlags) {
  const flags = burnoutFlags || Analytics.calcBurnoutFlags(divMonthData);

  if (!division) {
    const risked = flags.filter(f => f.flagged);
    if (risked.length === 0) return 'Tidak ada divisi yang saat ini berstatus risiko burnout berdasarkan data yang dimuat.';
    const lines = risked.map(f => `**${f.division}** (Skor: ${f.latestScore?.toFixed(1) ?? '-'}): ${f.reasons.join(' · ')}`).join('\n');
    return `🔴 **Divisi yang Terflag Risiko Burnout:**\n\n${lines}\n\n💡 Lihat tabel "Risiko Burnout" di dashboard untuk detail kriteria.`;
  }

  const flag = flags.find(f => f.division === division);
  if (!flag) return `Tidak ada data burnout untuk divisi ${division}.`;

  if (!flag.flagged) {
    return `✅ Divisi **${division}** saat ini **tidak terflag** risiko burnout (memenuhi < 2 kriteria). Skor: ${flag.latestScore?.toFixed(1) ?? '-'}.`;
  }

  const reasons = flag.reasons.map((r, i) => `${i + 1}. ${r}`).join('\n');
  return `🔴 **Diagnosis Risiko Burnout — ${division}**

Divisi **${division}** memenuhi **${flag.criteria.length} dari 4 kriteria** burnout:

${reasons}

Skor Wellbeing saat ini: **${flag.latestScore?.toFixed(1) ?? '-'}** (${Analytics.getStatus(flag.latestScore || 0)}).

💡 Lihat bagian rekomendasi untuk langkah penanganan.`;
}

function handleRecommendation(divMonthData, division) {
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  let targetData;
  if (division) {
    targetData = divMonthData.find(d => d.division === division && d.month === lastMonth);
  } else {
    // Rekomendasi untuk divisi terburuk
    const worst = divMonthData
      .filter(d => d.month === lastMonth)
      .sort((a, b) => a.wellbeing - b.wellbeing)[0];
    targetData = worst;
    division = worst?.division;
  }

  if (!targetData) return `Tidak ada data untuk divisi ${division} pada periode yang dipilih.`;

  // Tentukan masalah dominan
  const problems = [];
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

  return `💡 **Rekomendasi untuk Divisi ${division}** (Skor: ${targetData.wellbeing.toFixed(1)} — ${targetData.status})

**Masalah dominan:** ${problems.map(p => ({ overtime: 'Lembur tinggi', leave: 'Cuti kurang terpakai', weekend: 'Kerja akhir pekan berlebih', stress: 'Stres tinggi', manager: 'Dukungan atasan rendah' }[p])).join(', ')}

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

function handleHelp() {
  return `🤖 **PulseHR Agent — Kemampuan Saya**

Saya adalah AI agent berbasis aturan yang menganalisis data wellbeing karyawan per divisi. Saya bisa menjawab pertanyaan tentang:

1. 📊 **Ranking** — Divisi mana yang wellbeing-nya paling buruk atau terbaik?
2. 📈 **Tren** — Bagaimana tren wellbeing divisi Sales sepanjang tahun?
3. 🔗 **Korelasi** — Apakah lembur berpengaruh terhadap kepuasan kerja?
4. 🔍 **Diagnosis** — Kenapa divisi Sales masuk kategori risiko?
5. 💡 **Rekomendasi** — Apa yang harus dilakukan untuk divisi Operasional?
6. 📋 **Ringkasan** — Buatkan ringkasan kondisi perusahaan bulan ini.

⚠️ **Yang tidak bisa saya lakukan:** Menampilkan data individu karyawan — demi menjaga privasi.

Ketik pertanyaan Anda atau klik salah satu contoh pertanyaan!`;
}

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

Ketik **"bantuan"** untuk melihat daftar lengkap kemampuan saya.`;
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
