/**
 * compare.js — Perbandingan dua divisi: tabel metrik + radar chart.
 * Bergantung pada: analytics.js, charts.js (Chart.js).
 */

let radarChartInstance = null;

// Nama metrik yang ditampilkan dalam perbandingan
const COMPARE_METRICS = [
  { key: 'wellbeing',         label: 'Wellbeing Score',      unit: '/100', higherBetter: true,  normalize: v => v },
  { key: 'avgOT',             label: 'Lembur (jam/bln)',      unit: ' jam', higherBetter: false, normalize: v => Math.max(0, 100 - v * 2.5) },
  { key: 'avgWE',             label: 'Kerja Akhir Pekan',     unit: ' hari',higherBetter: false, normalize: v => Math.max(0, 100 - v * 20) },
  { key: 'leavePct',          label: 'Utilisasi Cuti (%)',    unit: '%',    higherBetter: true,  normalize: v => Math.min(100, v) },
  { key: 'avgStress',         label: 'Stres (1–5)',           unit: '/5',   higherBetter: false, normalize: v => (5 - v) / 4 * 100 },
  { key: 'avgSatisfaction',   label: 'Kepuasan (1–5)',        unit: '/5',   higherBetter: true,  normalize: v => (v - 1) / 4 * 100 },
  { key: 'avgWLB',            label: 'Work-Life Balance',     unit: '/5',   higherBetter: true,  normalize: v => (v - 1) / 4 * 100 },
  { key: 'avgManagerSupport', label: 'Dukungan Atasan',       unit: '/5',   higherBetter: true,  normalize: v => (v - 1) / 4 * 100 },
];

/**
 * Hitung utilisasi cuti akumulatif untuk sebuah divisi pada bulan tertentu.
 */
function calcLeavePct(divMonthData, division, upToMonth) {
  const monthNum = parseInt(upToMonth.split('-')[1], 10);
  const cumAvgLeave = divMonthData
    .filter(d => d.division === division && d.month <= upToMonth)
    .reduce((s, d) => s + d.avgLeave, 0);
  return monthNum > 0 ? Math.min(100, (cumAvgLeave / monthNum) * 100) : 0;
}

/**
 * Render tabel perbandingan dan radar chart.
 * Dipanggil oleh app.js saat data/filter berubah, dan saat dropdown berubah.
 */
function render(divMonthData) {
  if (!divMonthData || !divMonthData.length) return;

  // Populate dropdown divisi
  const divs = [...new Set(divMonthData.map(d => d.division))].sort();
  ['compareA', 'compareB'].forEach((id, idx) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = divs.map(d => `<option value="${d}">${d}</option>`).join('');
    // Default: Sales vs HR
    if (!current || !divs.includes(current)) {
      sel.value = idx === 0 ? (divs.includes('Sales') ? 'Sales' : divs[0]) : (divs.includes('HR') ? 'HR' : divs[Math.min(1, divs.length - 1)]);
    } else {
      sel.value = current;
    }
  });

  renderComparison(divMonthData);
}

/**
 * Render tabel + radar untuk dua divisi yang dipilih.
 */
function renderComparison(divMonthData) {
  const divA = document.getElementById('compareA')?.value;
  const divB = document.getElementById('compareB')?.value;
  if (!divA || !divB) return;

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  const dataA = divMonthData.find(d => d.division === divA && d.month === lastMonth);
  const dataB = divMonthData.find(d => d.division === divB && d.month === lastMonth);
  if (!dataA || !dataB) return;

  // Tambahkan leavePct ke data
  dataA.leavePct = calcLeavePct(divMonthData, divA, lastMonth);
  dataB.leavePct = calcLeavePct(divMonthData, divB, lastMonth);

  renderTable(dataA, dataB, lastMonth);
  renderRadar(dataA, dataB);
  renderConclusion(dataA, dataB);
}

/**
 * Render tabel perbandingan side-by-side.
 */
function renderTable(dataA, dataB, lastMonth) {
  const tbody = document.querySelector('#compareTable tbody');
  if (!tbody) return;

  // A6: gunakan 1 desimal di semua nilai (bukan 2 desimal)
  tbody.innerHTML = COMPARE_METRICS.map(m => {
    const valA = dataA[m.key];
    const valB = dataB[m.key];
    const diff = valA - valB;
    const aBetter = m.higherBetter ? valA > valB : valA < valB;
    const bBetter = m.higherBetter ? valB > valA : valB < valA;
    const absDiff = Math.abs(diff);
    const diffText = absDiff < 0.05 ? '—' : (diff > 0 ? '+' : '') + diff.toFixed(1);
    const diffClass = absDiff < 0.05 ? '' : aBetter ? 'diff-good' : 'diff-bad';

    return `<tr>
      <td class="metric-label">${m.label}</td>
      <td class="${aBetter ? 'val-better' : ''}">${typeof valA === 'number' ? valA.toFixed(1) : valA}${m.unit}</td>
      <td class="${bBetter ? 'val-better' : ''}">${typeof valB === 'number' ? valB.toFixed(1) : valB}${m.unit}</td>
      <td class="${diffClass}">${diffText}</td>
      <td class="winner-cell">${aBetter ? `✅ ${dataA.division}` : bBetter ? `✅ ${dataB.division}` : '='}</td>
    </tr>`;
  }).join('');

  // Update header
  const ths = document.querySelectorAll('#compareTable thead th');
  if (ths[1]) ths[1].textContent = dataA.division;
  if (ths[2]) ths[2].textContent = dataB.division;
}

/**
 * Render radar chart dengan 8 metrik (ternormalisasi 0–100).
 */
function renderRadar(dataA, dataB) {
  const ctx = document.getElementById('radarChart')?.getContext('2d');
  if (!ctx) return;

  if (radarChartInstance) radarChartInstance.destroy();

  const labels = COMPARE_METRICS.map(m => m.label);
  const normalizedA = COMPARE_METRICS.map(m => parseFloat(m.normalize(dataA[m.key] || 0).toFixed(1)));
  const normalizedB = COMPARE_METRICS.map(m => parseFloat(m.normalize(dataB[m.key] || 0).toFixed(1)));

  const colorA = Charts.DIVISION_COLORS[dataA.division] || '#3b82f6';
  const colorB = Charts.DIVISION_COLORS[dataB.division] || '#ef4444';

  radarChartInstance = new Chart(ctx, {
    type: 'radar',
    data: {
      labels,
      datasets: [
        {
          label: dataA.division,
          data: normalizedA,
          borderColor: colorA,
          backgroundColor: colorA + '33',
          pointBackgroundColor: colorA,
          borderWidth: 2,
        },
        {
          label: dataB.division,
          data: normalizedB,
          borderColor: colorB,
          backgroundColor: colorB + '33',
          pointBackgroundColor: colorB,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        r: {
          min: 0, max: 100,
          ticks: { stepSize: 25, font: { size: 11 } },
          pointLabels: { font: { size: 11 } },
        },
      },
      plugins: {
        legend: { position: 'bottom' },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}: ${ctx.parsed.r.toFixed(1)} (ternormalisasi)`,
          },
        },
      },
    },
  });
}

/**
 * Buat kesimpulan otomatis dalam bahasa sederhana.
 * A6: hapus "selisih ternormalisasi"; gunakan kalimat yang mudah dimengerti.
 */
function renderConclusion(dataA, dataB) {
  const el = document.getElementById('compareConclusion');
  if (!el) return;

  // Cari metrik di mana setiap divisi lebih unggul
  const aWins = [];
  const bWins = [];

  COMPARE_METRICS.forEach(m => {
    const valA = dataA[m.key] || 0;
    const valB = dataB[m.key] || 0;
    const nA = m.normalize(valA);
    const nB = m.normalize(valB);
    // Hanya hitung selisih yang signifikan (>5 poin ternormalisasi)
    if (nA - nB > 5) aWins.push(m.label);
    else if (nB - nA > 5) bWins.push(m.label);
  });

  if (aWins.length === 0 && bWins.length === 0) {
    el.textContent = `${dataA.division} dan ${dataB.division} memiliki kondisi yang hampir sama pada periode ini.`;
    return;
  }

  const parts = [];
  if (aWins.length > 0) {
    parts.push(`<strong>${dataA.division}</strong> lebih baik dalam: ${aWins.slice(0, 3).join(', ')}`);
  }
  if (bWins.length > 0) {
    parts.push(`<strong>${dataB.division}</strong> lebih baik dalam: ${bWins.slice(0, 3).join(', ')}`);
  }

  el.innerHTML = parts.join('. ') + '.';
}

// Ekspor global
window.Compare = { render, renderComparison };
