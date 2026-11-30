/**
 * report.js — Ekspor laporan PDF (via window.print) dan CSV ringkasan.
 * Bergantung pada: analytics.js, app.js (state global).
 *
 * Fix iterasi 3: konten laporan TIDAK PERNAH tampil di layar.
 * Container diberi class "print-only" yang disembunyikan via @media screen.
 * Dibersihkan via afterprint event + fallback setTimeout.
 */

// ─── Print Report ─────────────────────────────────────────────────────────────

/**
 * Buat laporan print-ready dalam container tersembunyi, panggil window.print(),
 * lalu bersihkan container setelah dialog cetak ditutup.
 * Mencegah duplikasi: selalu hapus container lama sebelum membuat yang baru.
 */
function generatePrintReport() {
  const { divMonthData, burnoutFlags, divFilter, monthStart, monthEnd } = window.state || {};
  if (!divMonthData || !divMonthData.length) return;

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const lastData = divMonthData.filter(d => d.month === lastMonth).sort((a, b) => a.wellbeing - b.wellbeing);
  const flags = burnoutFlags || Analytics.calcBurnoutFlags(divMonthData);
  const insights = Analytics.calcAutoInsights(divMonthData, flags);

  // KPI
  const avgWB = lastData.reduce((s, d) => s + d.wellbeing, 0) / (lastData.length || 1);
  const riskDivs = lastData.filter(d => d.status === 'Risiko').map(d => d.division);
  const avgOT = lastData.reduce((s, d) => s + d.avgOT, 0) / (lastData.length || 1);

  // Tanggal generate
  const now = new Date();
  const dateStr = now.toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  // Filter info
  const filterInfo = `Divisi: ${divFilter === 'all' ? 'Semua' : divFilter} · Periode: ${monthStart || months[0]} s.d. ${monthEnd || lastMonth}`;

  // Tabel divisi
  const divTable = lastData.map(d => `
    <tr>
      <td>${d.division}</td>
      <td>${d.wellbeing.toFixed(1)}</td>
      <td class="status-cell status-${d.status.toLowerCase()}">${d.status}</td>
      <td>${d.avgOT.toFixed(1)}</td>
      <td>${d.avgWE.toFixed(1)}</td>
      <td>${d.avgStress.toFixed(2)}</td>
      <td>${d.avgSatisfaction.toFixed(2)}</td>
    </tr>`).join('');

  // Bagian risiko burnout
  const flagged = flags.filter(f => f.flagged);
  const riskSection = flagged.length === 0
    ? '<p class="ok-note">Tidak ada divisi yang terflag risiko burnout.</p>'
    : flagged.map(f => {
        const recs = getRecs(divMonthData, f.division, lastMonth);
        return `<div class="risk-block">
          <h4>${f.division} — Skor ${f.latestScore?.toFixed(1) ?? '-'}</h4>
          <ul>${f.reasons.map(r => `<li>${r}</li>`).join('')}</ul>
          <p><strong>Rekomendasi:</strong></p>
          <ol>${recs.slice(0, 3).map(r => `<li>${r}</li>`).join('')}</ol>
        </div>`;
      }).join('');

  // 3 insights (konversi markdown bold → HTML)
  const insightHtml = insights.map(ins => `<li>${ins.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</li>`).join('');

  const html = `
<div id="printReport">
  <div class="pr-header">
    <h1>PulseHR — Laporan Wellbeing Karyawan</h1>
    <p class="pr-meta">${filterInfo}</p>
    <p class="pr-meta">Dibuat: ${dateStr}</p>
  </div>
  <section class="pr-section">
    <h2>1. Ringkasan KPI</h2>
    <table class="pr-kpi">
      <tr><th>Rata-rata Wellbeing Score</th><td>${avgWB.toFixed(1)} (${Analytics.getStatus(avgWB)})</td></tr>
      <tr><th>Divisi Berisiko</th><td>${riskDivs.length} dari ${lastData.length} divisi${riskDivs.length ? ': ' + riskDivs.join(', ') : ''}</td></tr>
      <tr><th>Rata-rata Lembur</th><td>${avgOT.toFixed(1)} jam/bulan</td></tr>
      <tr><th>Periode Data</th><td>${months[0]} s.d. ${lastMonth}</td></tr>
    </table>
  </section>
  <section class="pr-section">
    <h2>2. Wellbeing per Divisi (${lastMonth})</h2>
    <table class="pr-table">
      <thead><tr><th>Divisi</th><th>Skor</th><th>Status</th><th>Lembur (jam)</th><th>Kerja WE (hari)</th><th>Stres</th><th>Kepuasan</th></tr></thead>
      <tbody>${divTable}</tbody>
    </table>
  </section>
  <section class="pr-section">
    <h2>3. Divisi Berisiko Burnout</h2>
    ${riskSection}
  </section>
  <section class="pr-section">
    <h2>4. Insight Otomatis</h2>
    <ol class="pr-insights">${insightHtml}</ol>
  </section>
  <section class="pr-section">
    <h2>5. Metodologi &amp; Privasi</h2>
    <p><strong>Wellbeing Score</strong> = 0,6 × SurveyScore + 0,4 × WorkloadScore. Status: Sehat ≥70, Waspada 50–69, Risiko &lt;50.</p>
    <p><strong>Flag Burnout</strong>: divisi memenuhi ≥2 dari 4 kriteria (lembur &gt;30 jam, stres ≥3,8, cuti &lt;30%, skor turun ≥10 poin dalam 3 bulan).</p>
    <p><strong>Privasi</strong>: Laporan ini menggunakan data sintetis agregat per divisi. Tidak ada data individu karyawan yang ditampilkan.</p>
  </section>
  <p class="pr-footer">PulseHR · Capstone Hacktiv8 × IBM · Data sintetis untuk tujuan edukasi</p>
</div>`;

  // Hapus container lama terlebih dahulu (cegah duplikasi)
  const old = document.getElementById('printReportContainer');
  if (old) old.remove();

  // Buat container baru dengan class print-only (tersembunyi di layar, muncul saat cetak)
  const container = document.createElement('div');
  container.id = 'printReportContainer';
  container.className = 'print-only';
  container.innerHTML = html;
  document.body.appendChild(container);

  /**
   * Fungsi pembersih — hapus container setelah dialog cetak ditutup.
   * Dipanggil oleh afterprint event ATAU fallback setTimeout jika browser
   * tidak menembakkan afterprint (mis. file://).
   */
  function cleanup() {
    const c = document.getElementById('printReportContainer');
    if (c) c.remove();
    window.removeEventListener('afterprint', cleanup);
    clearTimeout(fallbackTimer);
  }

  // Fallback: bersihkan setelah 60 detik jika afterprint tidak terpicu
  const fallbackTimer = setTimeout(cleanup, 60000);
  window.addEventListener('afterprint', cleanup);

  window.print();
}

/**
 * Helper: ambil rekomendasi untuk satu divisi.
 */
function getRecs(divMonthData, division, lastMonth) {
  const RECS = {
    overtime: ['Evaluasi dan redistribusi beban kerja.', 'Tetapkan batas maksimal lembur (maks 20 jam/bulan).', 'Tambah kapasitas tim pada periode puncak.'],
    leave:    ['Kampanye ambil cuti, jadikan atasan role model.', 'Terapkan cuti wajib minimal.', 'Pastikan beban kerja tidak menumpuk saat cuti.'],
    weekend:  ['Rotasi jadwal akhir pekan.', 'Kompensasi hari libur pengganti.', 'Kurangi penugasan dadakan di akhir pekan.'],
    stress:   ['Sediakan program EAP/konseling.', 'Pulse survey lebih sering.', 'Check-in 1-on-1 rutin.'],
    manager:  ['Pelatihan manajer.', 'Ukur skor dukungan atasan berkala.', 'Dorong manajer aktif bertanya.'],
  };
  const d = divMonthData.find(x => x.division === division && x.month === lastMonth);
  if (!d) return ['Pantau dan evaluasi kondisi divisi secara rutin.'];
  const problems = [];
  if (d.avgOT > 25) problems.push('overtime');
  if (d.avgWE > 2) problems.push('weekend');
  if (d.avgStress >= 3.5) problems.push('stress');
  if (d.avgManagerSupport < 3) problems.push('manager');
  if (!problems.length) problems.push('stress');
  return problems.flatMap(p => RECS[p]).slice(0, 3);
}

// ─── CSV Export ───────────────────────────────────────────────────────────────

/**
 * Unduh data agregat divisi-bulan sebagai CSV.
 * Tidak mengandung data individu.
 */
function downloadSummaryCSV() {
  const { divMonthData } = window.state || {};
  if (!divMonthData || !divMonthData.length) return;

  const headers = [
    'division', 'month', 'wellbeing_score', 'status',
    'avg_overtime_hours', 'avg_weekend_days', 'leave_utilization_pct',
    'avg_stress', 'avg_satisfaction', 'avg_work_life_balance', 'avg_manager_support',
    'employee_count',
  ];

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  const rows = divMonthData.map(d => {
    // Hitung leave utilization%
    const monthNum = parseInt(d.month.split('-')[1], 10);
    const cumAvgLeave = divMonthData
      .filter(x => x.division === d.division && x.month <= d.month)
      .reduce((s, x) => s + x.avgLeave, 0);
    const leavePct = monthNum > 0 ? Math.min(100, (cumAvgLeave / monthNum) * 100) : 0;

    return [
      d.division,
      d.month,
      d.wellbeing.toFixed(2),
      d.status,
      d.avgOT.toFixed(2),
      d.avgWE.toFixed(2),
      leavePct.toFixed(1),
      d.avgStress.toFixed(2),
      d.avgSatisfaction.toFixed(2),
      d.avgWLB.toFixed(2),
      d.avgManagerSupport.toFixed(2),
      d.employeeCount,
    ].join(',');
  });

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pulsehr_ringkasan_${lastMonth}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Ekspor global
window.Report = { generatePrintReport, downloadSummaryCSV };
