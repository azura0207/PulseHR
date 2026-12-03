/**
 * charts.js — Semua logika grafik menggunakan Chart.js.
 * Bergantung pada analytics.js (window.Analytics).
 */

// Warna per divisi — konsisten di semua grafik
const DIVISION_COLORS = {
  Sales:       '#ef4444',
  IT:          '#3b82f6',
  Operasional: '#f97316',
  Keuangan:    '#a855f7',
  HR:          '#10b981',
  Marketing:   '#06b6d4',
};

// Referensi instance Chart.js agar bisa di-destroy saat update
let lineChartInstance = null;
let barChartInstance = null;
let scatterChartInstance = null;

/**
 * Hancurkan chart sebelum render ulang agar tidak tumpang tindih.
 */
function destroyChart(instance) {
  if (instance) instance.destroy();
  return null;
}

/**
 * Plugin Chart.js inline untuk menggambar garis threshold horizontal (D).
 * Menggambar band Risiko (<50) merah dan Sehat (≥70) hijau sebagai garis putus-putus + label.
 */
const thresholdBandsPlugin = {
  id: 'thresholdBands',
  afterDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    if (!chartArea || !scales.y) return;
    const yScale = scales.y;

    // Ambil warna dari CSS custom properties jika tersedia
    const style = getComputedStyle(document.documentElement);
    const colorRisiko  = style.getPropertyValue('--risiko').trim()  || '#dc2626';
    const colorSehat   = style.getPropertyValue('--sehat').trim()   || '#059669';
    const colorWaspada = style.getPropertyValue('--waspada').trim() || '#d97706';

    const thresholds = [
      { value: 50, color: colorRisiko,  label: 'Risiko' },
      { value: 70, color: colorSehat,   label: 'Sehat' },
    ];

    ctx.save();
    thresholds.forEach(({ value, color, label }) => {
      const y = yScale.getPixelForValue(value);
      // Garis putus-putus
      ctx.beginPath();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.65;
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      // Label kecil di kanan
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${label} (${value})`, chartArea.right + 4, y + 1);
    });
    ctx.restore();
  },
};

/**
 * 1. Line Chart: tren Wellbeing Score per divisi per bulan (D: threshold bands).
 * @param {Object[]} divMonthData - hasil aggregateByDivisionMonth
 */
function renderLineChart(divMonthData) {
  const ctx = document.getElementById('lineChart').getContext('2d');
  lineChartInstance = destroyChart(lineChartInstance);

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const divisions = [...new Set(divMonthData.map(d => d.division))].sort();

  const datasets = divisions.map(div => {
    const data = months.map(m => {
      const entry = divMonthData.find(d => d.division === div && d.month === m);
      return entry ? parseFloat(entry.wellbeing.toFixed(1)) : null;
    });
    return {
      label: div,
      data,
      borderColor: DIVISION_COLORS[div] || '#888',
      backgroundColor: (DIVISION_COLORS[div] || '#888') + '22',
      tension: 0.3,
      pointRadius: 4,
      pointHoverRadius: 6,
      fill: false,
      spanGaps: true,
    };
  });

  lineChartInstance = new Chart(ctx, {
    type: 'line',
    data: { labels: months, datasets },
    plugins: [thresholdBandsPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: { right: 60 }, // ruang untuk label threshold di kanan
      },
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 12 } } },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y?.toFixed(1) ?? '-'}`,
          },
        },
      },
      scales: {
        y: {
          min: 0, max: 100,
          title: { display: true, text: 'Wellbeing Score' },
          ticks: { stepSize: 10 },
        },
        x: { title: { display: true, text: 'Bulan' } },
      },
    },
  });
}

/**
 * 2. Bar Chart: perbandingan skor per divisi pada bulan terakhir.
 * @param {Object[]} divMonthData
 */
function renderBarChart(divMonthData) {
  const ctx = document.getElementById('barChart').getContext('2d');
  barChartInstance = destroyChart(barChartInstance);

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const lastMonthData = divMonthData
    .filter(d => d.month === lastMonth)
    .sort((a, b) => b.wellbeing - a.wellbeing);

  const labels = lastMonthData.map(d => d.division);
  const data = lastMonthData.map(d => parseFloat(d.wellbeing.toFixed(1)));
  const colors = lastMonthData.map(d => DIVISION_COLORS[d.division] || '#888');
  const statusColors = lastMonthData.map(d => {
    if (d.wellbeing >= 70) return '#10b981';
    if (d.wellbeing >= 50) return '#f59e0b';
    return '#ef4444';
  });

  barChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: `Wellbeing Score (${lastMonth})`,
        data,
        backgroundColor: statusColors,
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.label}: ${ctx.parsed.y.toFixed(1)} — ${Analytics.getStatus(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        y: {
          min: 0, max: 100,
          title: { display: true, text: 'Wellbeing Score' },
          ticks: { stepSize: 10 },
        },
        x: { title: { display: true, text: 'Divisi' } },
      },
    },
  });
}

/**
 * 3. Scatter Plot: lembur vs kepuasan (rata-rata divisi-bulan).
 * Setiap titik = satu kombinasi divisi-bulan.
 * @param {Object[]} divMonthData
 */
function renderScatterChart(divMonthData) {
  const ctx = document.getElementById('scatterChart').getContext('2d');
  scatterChartInstance = destroyChart(scatterChartInstance);

  const divisions = [...new Set(divMonthData.map(d => d.division))].sort();
  const corr = Analytics.calcCorrelations(divMonthData);

  const datasets = divisions.map(div => {
    const divData = divMonthData.filter(d => d.division === div);
    return {
      label: div,
      data: divData.map(d => ({ x: parseFloat(d.avgOT.toFixed(2)), y: parseFloat(d.avgSatisfaction.toFixed(2)) })),
      backgroundColor: (DIVISION_COLORS[div] || '#888') + 'bb',
      borderColor: DIVISION_COLORS[div] || '#888',
      pointRadius: 5,
      pointHoverRadius: 7,
    };
  });

  scatterChartInstance = new Chart(ctx, {
    type: 'scatter',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 12 } } },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label} — Lembur: ${ctx.parsed.x.toFixed(1)} jam, Kepuasan: ${ctx.parsed.y.toFixed(2)}`,
          },
        },
        title: {
          display: true,
          text: `r(lembur, kepuasan) = ${corr.otSat.toFixed(3)}`,
          font: { size: 13 },
        },
      },
      scales: {
        x: { title: { display: true, text: 'Rata-rata Lembur (jam/bulan)' } },
        y: {
          min: 1, max: 5,
          title: { display: true, text: 'Rata-rata Kepuasan (1–5)' },
        },
      },
    },
  });

  // Tampilkan nilai r di elemen dedicated
  const rEl = document.getElementById('scatterR');
  if (rEl) {
    rEl.textContent = `r(lembur, kepuasan) = ${corr.otSat.toFixed(3)} · ${Analytics.interpretR(corr.otSat, '')}`;
  }
}

/**
 * Render semua chart sekaligus.
 */
function renderAllCharts(divMonthData) {
  renderLineChart(divMonthData);
  renderBarChart(divMonthData);
  renderScatterChart(divMonthData);
}

// Ekspor global
window.Charts = { renderAllCharts, renderLineChart, renderBarChart, renderScatterChart, DIVISION_COLORS };
