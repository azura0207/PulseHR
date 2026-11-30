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

  tbody.innerHTML = COMPARE_METRICS.map(m => {
    const valA = dataA[m.key];
    const valB = dataB[m.key];
    const diff = valA - valB;
    const aBetter = m.higherBetter ? valA > valB : valA < valB;
    const bBetter = m.higherBetter ? valB > valA : valB < valA;
    const diffText = diff === 0 ? '—' : (diff > 0 ? '+' : '') + (typeof diff === 'number' ? diff.toFixed(2) : diff);
    const diffClass = diff === 0 ? '' : aBetter ? 'diff-good' : 'diff-bad';

    return `<tr>
      <td class="metric-label">${m.label}</td>
      <td class="${aBetter ? 'val-better' : ''}">${typeof valA === 'number' ? valA.toFixed(2) : valA}${m.unit}</td>
      <td class="${bBetter ? 'val-better' : ''}">${typeof valB === 'number' ? valB.toFixed(2) : valB}${m.unit}</td>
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
 * Buat satu kalimat kesimpulan otomatis.
 */
function renderConclusion(dataA, dataB) {
  const el = document.getElementById('compareConclusion');
  if (!el) return;

  // Cari metrik dengan selisih terbesar (di mana satu divisi kalah)
  let maxGap = 0;
  let worstMetric = null;
  let loser = null;

  COMPARE_METRICS.forEach(m => {
    const valA = dataA[m.key] || 0;
    const valB = dataB[m.key] || 0;
    // Normalisasi ke skala yg sama untuk perbandingan
    const nA = m.normalize(valA);
    const nB = m.normalize(valB);
    const gap = Math.abs(nA - nB);
    if (gap > maxGap) {
      maxGap = gap;
      worstMetric = m;
      loser = nA < nB ? dataA.division : dataB.division;
    }
  });

  if (!worstMetric) {
    el.textContent = `${dataA.division} dan ${dataB.division} memiliki kondisi yang serupa pada periode ini.`;
    return;
  }

  // Cari semua metrik di mana loser ketinggalan signifikan (>10 poin)
  const loserDiv = loser;
  const gaps = COMPARE_METRICS.filter(m => {
    const v1 = loserDiv === dataA.division ? m.normalize(dataA[m.key] || 0) : m.normalize(dataB[m.key] || 0);
    const v2 = loserDiv === dataA.division ? m.normalize(dataB[m.key] || 0) : m.normalize(dataA[m.key] || 0);
    return v2 - v1 > 10;
  }).map(m => m.label);

  const winner = loserDiv === dataA.division ? dataB.division : dataA.division;
  const gapStr = gaps.length > 0 ? gaps.slice(0, 2).join(' dan ') : worstMetric.label;

  el.innerHTML = `<strong>${loserDiv}</strong> tertinggal dari <strong>${winner}</strong> terutama pada metrik <em>${gapStr}</em> (selisih ternormalisasi ${maxGap.toFixed(0)} poin).`;
}

// Ekspor global
window.Compare = { render, renderComparison };
