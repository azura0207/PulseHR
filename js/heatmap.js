/**
 * heatmap.js — Heatmap divisi × bulan (Iterasi 4).
 * Menggunakan <table> (bukan CSS grid div) agar alignment selalu tepat.
 * Fitur: pilihan metrik, tanda penurunan tajam, kolom rata-rata, sticky label.
 * Bergantung pada: analytics.js, app.js (window.sendMessage).
 */

// ─── Konfigurasi metrik ───────────────────────────────────────────────────────

/**
 * Daftar metrik yang tersedia di dropdown.
 * key     : field di objek divMonthData
 * label   : teks dropdown
 * higher  : apakah nilai lebih tinggi = lebih baik
 * decimals: jumlah desimal yang ditampilkan
 * thresholds: [good, warn] — di atas good = hijau, di atas warn = kuning, sisanya merah
 *             Untuk metrik higherBetter=false, pemeriksaan dibalik.
 * legendLabels: [hijau, kuning, merah]
 */
const HEATMAP_METRICS = [
  {
    key: 'wellbeing',
    label: 'Wellbeing Score',
    higher: true,
    decimals: 1,
    thresholds: [70, 50],
    legendLabels: ['Sehat (≥70)', 'Waspada (50–69)', 'Risiko (<50)'],
    unit: '',
  },
  {
    key: 'avgOT',
    label: 'Rata-rata Lembur (jam)',
    higher: false,         // lebih tinggi = lebih buruk
    decimals: 1,
    thresholds: [20, 30],  // ≤20 = baik, ≤30 = sedang, >30 = buruk
    legendLabels: ['Rendah (≤20)', 'Sedang (20–30)', 'Tinggi (>30)'],
    unit: ' j',
  },
  {
    key: 'avgStress',
    label: 'Rata-rata Stres (1–5)',
    higher: false,         // lebih tinggi = lebih buruk
    decimals: 2,
    thresholds: [3.0, 3.8], // ≤3.0 = baik, ≤3.8 = sedang, >3.8 = buruk
    legendLabels: ['Rendah (≤3.0)', 'Sedang (3.0–3.8)', 'Tinggi (>3.8)'],
    unit: '',
  },
  {
    key: 'leavePct',  // dihitung dinamis
    label: 'Cuti Terpakai (%)',
    higher: true,
    decimals: 0,
    thresholds: [60, 30],  // ≥60% = baik, ≥30% = sedang, <30% = buruk
    legendLabels: ['Baik (≥60%)', 'Sedang (30–60%)', 'Rendah (<30%)'],
    unit: '%',
  },
];

// Metrik aktif saat ini (default: Wellbeing Score)
let activeMetricIdx = 0;

// Cache leavePct per divisi-bulan (dihitung sekali per render call)
let leavePctCache = {};

// Tooltip element (shared)
let tooltipEl = null;

// Referensi data terakhir (untuk re-render saat metrik berubah)
let lastDivMonthData = null;

// ─── Helper ───────────────────────────────────────────────────────────────────

/**
 * Pastikan tooltip element ada di DOM.
 */
function ensureTooltip() {
  if (!tooltipEl) {
    tooltipEl = document.createElement('div');
    tooltipEl.id = 'heatmapTooltip';
    tooltipEl.className = 'heatmap-tooltip hidden';
    tooltipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltipEl);
  }
  return tooltipEl;
}

/**
 * Hitung kelas warna CSS berdasarkan nilai dan konfigurasi metrik.
 * Mengembalikan 'hm-sehat', 'hm-waspada', atau 'hm-risiko'.
 */
function getColorClass(value, metric) {
  const [t1, t2] = metric.thresholds;
  if (metric.higher) {
    // Lebih tinggi = lebih baik: ≥t1 hijau, ≥t2 kuning, <t2 merah
    if (value >= t1) return 'hm-sehat';
    if (value >= t2) return 'hm-waspada';
    return 'hm-risiko';
  } else {
    // Lebih tinggi = lebih buruk: ≤t1 hijau, ≤t2 kuning, >t2 merah
    if (value <= t1) return 'hm-sehat';
    if (value <= t2) return 'hm-waspada';
    return 'hm-risiko';
  }
}

/**
 * Hitung utilisasi cuti akumulatif (%) untuk divisi pada bulan tertentu.
 * Gunakan cache agar tidak dihitung berulang.
 */
function getLeavePct(divMonthData, division, upToMonth) {
  const cacheKey = `${division}|||${upToMonth}`;
  if (leavePctCache[cacheKey] !== undefined) return leavePctCache[cacheKey];
  const monthNum = parseInt(upToMonth.split('-')[1], 10);
  const cumAvgLeave = divMonthData
    .filter(d => d.division === division && d.month <= upToMonth)
    .reduce((s, d) => s + d.avgLeave, 0);
  const pct = monthNum > 0 ? Math.min(100, (cumAvgLeave / monthNum) * 100) : 0;
  leavePctCache[cacheKey] = pct;
  return pct;
}

/**
 * Ambil nilai metrik dari baris data (menangani 'leavePct' yang dihitung dinamis).
 */
function getMetricValue(d, metric, divMonthData) {
  if (metric.key === 'leavePct') {
    return getLeavePct(divMonthData, d.division, d.month);
  }
  return d[metric.key];
}

// ─── Render utama ─────────────────────────────────────────────────────────────

/**
 * Render heatmap sebagai <table> semantik.
 * @param {Object[]} divMonthData - hasil aggregateByDivisionMonth (sudah difilter)
 */
function render(divMonthData) {
  lastDivMonthData = divMonthData; // simpan untuk re-render saat metrik berubah

  const wrapper = document.getElementById('heatmapGrid');
  if (!wrapper) return;

  if (!divMonthData || divMonthData.length === 0) {
    wrapper.innerHTML = '<p class="empty-row">Tidak ada data untuk filter yang dipilih.</p>';
    return;
  }

  // Reset cache cuti
  leavePctCache = {};
  ensureTooltip();

  const metric = HEATMAP_METRICS[activeMetricIdx];
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  // Urutkan divisi dari skor Wellbeing terburuk → terbaik (bulan terakhir)
  const divs = [...new Set(divMonthData.map(d => d.division))].sort((a, b) => {
    const scoreA = divMonthData.find(x => x.division === a && x.month === lastMonth)?.wellbeing ?? 100;
    const scoreB = divMonthData.find(x => x.division === b && x.month === lastMonth)?.wellbeing ?? 100;
    return scoreA - scoreB;
  });

  // Lookup cepat
  const lookup = {};
  divMonthData.forEach(d => { lookup[`${d.division}|||${d.month}`] = d; });

  // ── Bangun <table> ──────────────────────────────────────────────
  let html = `<table class="heatmap-table" role="grid" aria-label="Heatmap ${metric.label} per divisi per bulan">`;

  // Header row
  html += '<thead><tr>';
  html += `<th scope="col" class="hm-th-corner"></th>`;
  months.forEach(m => {
    html += `<th scope="col" class="hm-th-month">${m.slice(5)}</th>`; // MM saja
  });
  // Kolom rata-rata
  html += `<th scope="col" class="hm-th-avg">Rata-rata</th>`;
  html += '</tr></thead>';

  // Data rows
  html += '<tbody>';
  divs.forEach(div => {
    html += '<tr>';

    // Label kolom pertama (sticky)
    html += `<th scope="row" class="hm-th-div" title="${div}">${div}</th>`;

    let values = [];
    let firstVal = null;
    let lastVal = null;

    months.forEach((month, mi) => {
      const d = lookup[`${div}|||${month}`];
      if (!d) {
        html += `<td class="hm-td hm-empty" aria-label="${div} ${month}: tidak ada data">—</td>`;
        return;
      }

      const val = getMetricValue(d, metric, divMonthData);
      values.push(val);

      // Simpan nilai pertama dan terakhir untuk kolom rata-rata
      if (firstVal === null) firstVal = val;
      lastVal = val;

      const colorClass = getColorClass(val, metric);
      const displayVal = val.toFixed(metric.decimals) + metric.unit;

      // Deteksi penurunan tajam (hanya untuk Wellbeing Score)
      let dropMarker = '';
      let dropInfo = '';
      if (metric.key === 'wellbeing' && mi > 0) {
        const prevMonth = months[mi - 1];
        const prevD = lookup[`${div}|||${prevMonth}`];
        if (prevD) {
          const prevVal = prevD.wellbeing;
          const drop = prevVal - val;
          if (drop >= 10) {
            dropMarker = '<span class="hm-drop" aria-hidden="true">▼</span>';
            dropInfo = `turun ${drop.toFixed(1)} poin`;
          }
        }
      }

      // Data attributes untuk tooltip dan agent
      html += `<td
        class="hm-td hm-data ${colorClass}"
        role="button"
        tabindex="0"
        aria-label="${div} ${month}: ${metric.label} ${displayVal}${dropInfo ? ', ' + dropInfo : ''}, lembur ${d.avgOT.toFixed(1)} jam, stres ${d.avgStress.toFixed(2)}"
        data-div="${div}"
        data-month="${month}"
        data-metric="${metric.key}"
        data-metric-label="${metric.label}"
        data-val="${val.toFixed(metric.decimals)}"
        data-unit="${metric.unit}"
        data-status="${d.status}"
        data-ot="${d.avgOT.toFixed(1)}"
        data-stress="${d.avgStress.toFixed(2)}"
        data-sat="${d.avgSatisfaction.toFixed(2)}"
        data-wb="${d.wellbeing.toFixed(1)}"
        data-drop="${dropInfo}"
      >${displayVal}${dropMarker}</td>`;
    });

    // Kolom rata-rata + tren (A3: slope regresi linear; tidak ada teks "mus." langsung di arrow).
    // Gunakan class hm-arrow-* sendiri agar tidak bentrok dengan trend-up/down dari division cards.
    const avg = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
    let trendArrow = '';
    let trendArrowClass = 'hm-arrow-neutral'; // selalu gunakan class khusus heatmap
    let isSeasonal = false;

    if (values.length >= 2) {
      // Hitung slope regresi linear atas semua nilai dalam periode
      const xs = values.map((_, i) => i + 1);
      const ys = values;
      const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
      const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
      let num = 0, den = 0;
      for (let i = 0; i < xs.length; i++) {
        num += (xs[i] - meanX) * (ys[i] - meanY);
        den += (xs[i] - meanX) ** 2;
      }
      const slope = den === 0 ? 0 : num / den; // poin per bulan

      // Deteksi pola musiman (hanya relevan untuk Wellbeing)
      if (metric.key === 'wellbeing' && window.Analytics) {
        const divDataAll = lastDivMonthData
          ? lastDivMonthData.filter(d => d.division === div)
          : [];
        if (divDataAll.length >= 4 && Analytics.isSeasonal(divDataAll)) {
          isSeasonal = true;
        }
      }

      if (isSeasonal) {
        // Musiman → tampilkan stabil (→), tooltip akan menjelaskan via title
        trendArrow = '→';
        trendArrowClass = 'hm-arrow-neutral';
      } else {
        // Threshold: ±0.5 poin/bulan = stabil
        const SLOPE_THRESHOLD = 0.5;
        const isUp = slope > SLOPE_THRESHOLD;
        const isDown = slope < -SLOPE_THRESHOLD;
        if (isUp) {
          // Naik: baik untuk "higher is better", buruk untuk "lower is better"
          trendArrow = '↑';
          trendArrowClass = metric.higher ? 'hm-arrow-good' : 'hm-arrow-bad';
        } else if (isDown) {
          // Turun: buruk untuk "higher is better", baik untuk "lower is better"
          trendArrow = '↓';
          trendArrowClass = metric.higher ? 'hm-arrow-bad' : 'hm-arrow-good';
        } else {
          trendArrow = '→';
          trendArrowClass = 'hm-arrow-neutral';
        }
      }
    }

    if (avg !== null) {
      const avgColorClass = getColorClass(avg, metric);
      // Atribut title pada span untuk menjelaskan "musiman" tanpa menampilkan teks ekstra
      const arrowTitle = isSeasonal ? ' title="Tren musiman (lonjakan periodik)"' : '';
      html += `<td class="hm-td hm-avg ${avgColorClass}">
        ${avg.toFixed(metric.decimals)}${metric.unit}
        <span class="hm-trend-arrow ${trendArrowClass}" aria-hidden="true"${arrowTitle}>${trendArrow}</span>
      </td>`;
    } else {
      html += `<td class="hm-td hm-avg hm-empty">—</td>`;
    }

    html += '</tr>';
  });

  html += '</tbody></table>';
  wrapper.innerHTML = html;

  // Event listeners — tooltip + click-to-ask
  wrapper.querySelectorAll('.hm-data').forEach(cell => {
    cell.addEventListener('mouseenter', e => showTooltip(e, cell));
    cell.addEventListener('mouseleave', hideTooltip);
    cell.addEventListener('focus', e => showTooltip(e, cell));
    cell.addEventListener('blur', hideTooltip);
    cell.addEventListener('click', () => askAgent(cell));
    cell.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); askAgent(cell); }
    });
  });

  // Perbarui legenda
  updateLegend(metric);
}

// ─── Tooltip ──────────────────────────────────────────────────────────────────

/**
 * Tampilkan tooltip dekat sel.
 */
function showTooltip(e, cell) {
  const tip = ensureTooltip();
  const metricKey = cell.dataset.metric;
  const isWB = metricKey === 'wellbeing';

  // Status badge hanya relevan untuk WB
  const statusBadge = isWB
    ? `<span class="tip-status tip-${cell.dataset.status.toLowerCase()}">${cell.dataset.status}</span>`
    : '';

  const dropHtml = cell.dataset.drop
    ? `<div class="tip-drop">▼ ${cell.dataset.drop}</div>`
    : '';

  tip.innerHTML = `
    <div class="tip-div">${cell.dataset.div} · ${cell.dataset.month}</div>
    <div class="tip-score">${cell.dataset.metricLabel}: <strong>${cell.dataset.val}${cell.dataset.unit}</strong> ${statusBadge}</div>
    ${isWB ? '' : `<div class="tip-detail">Wellbeing: ${cell.dataset.wb}</div>`}
    <div class="tip-detail">Lembur: ${cell.dataset.ot} jam · Stres: ${cell.dataset.stress}/5 · Kepuasan: ${cell.dataset.sat}/5</div>
    ${dropHtml}
    <div class="tip-hint">Klik untuk bertanya ke agent</div>`;
  tip.classList.remove('hidden');
  positionTooltip(e);
}

/**
 * Posisikan tooltip dekat kursor / sel fokus (hindari keluar layar).
 */
function positionTooltip(e) {
  const tip = ensureTooltip();
  // clientX/Y dari mouse event, atau dari rect sel saat focus
  const rect = e.target.getBoundingClientRect();
  const mx = (e.clientX !== undefined && e.clientX > 0) ? e.clientX : rect.left + rect.width / 2;
  const my = (e.clientY !== undefined && e.clientY > 0) ? e.clientY : rect.bottom;
  const margin = 12;
  const tw = tip.offsetWidth || 240;
  const wx = window.innerWidth;
  const left = mx + margin + tw > wx ? mx - tw - margin : mx + margin;
  const top = my + margin + window.scrollY;
  tip.style.left = Math.max(4, left) + 'px';
  tip.style.top = top + 'px';
}

function hideTooltip() {
  ensureTooltip().classList.add('hidden');
}

// ─── Agent ask ────────────────────────────────────────────────────────────────

/**
 * Klik sel → kirim pertanyaan ke agent tentang divisi+bulan+metrik tsb.
 */
function askAgent(cell) {
  const div = cell.dataset.div;
  const month = cell.dataset.month;
  const metricLabel = cell.dataset.metricLabel;
  const val = cell.dataset.val + cell.dataset.unit;
  const q = `Kenapa ${div} di bulan ${month} mendapat nilai ${metricLabel} sebesar ${val}?`;
  if (window.sendMessage) window.sendMessage(q);
  // Scroll ke panel agent
  const agentEl = document.getElementById('agentSidebar');
  if (agentEl) agentEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ─── Legenda ──────────────────────────────────────────────────────────────────

/**
 * Perbarui teks legenda sesuai metrik yang dipilih.
 */
function updateLegend(metric) {
  const legendEl = document.getElementById('heatmapLegend');
  if (!legendEl) return;
  const [greenLabel, yellowLabel, redLabel] = metric.legendLabels;
  legendEl.innerHTML = `
    <span class="legend-item"><span class="legend-dot legend-sehat" aria-hidden="true"></span> ${greenLabel}</span>
    <span class="legend-item"><span class="legend-dot legend-waspada" aria-hidden="true"></span> ${yellowLabel}</span>
    <span class="legend-item"><span class="legend-dot legend-risiko" aria-hidden="true"></span> ${redLabel}</span>`;
}

// ─── Metric selector ─────────────────────────────────────────────────────────

/**
 * Populate dropdown metric selector dan pasang event listener.
 * Dipanggil sekali saat DOMContentLoaded.
 */
function setupMetricSelector() {
  const sel = document.getElementById('heatmapMetric');
  if (!sel) return;

  sel.innerHTML = HEATMAP_METRICS.map((m, i) =>
    `<option value="${i}"${i === activeMetricIdx ? ' selected' : ''}>${m.label}</option>`
  ).join('');

  sel.addEventListener('change', () => {
    activeMetricIdx = parseInt(sel.value, 10);
    if (lastDivMonthData) render(lastDivMonthData);
  });
}

// Setup saat DOM siap
document.addEventListener('DOMContentLoaded', setupMetricSelector);

// Ekspor global
window.Heatmap = { render };
