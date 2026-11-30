/**
 * heatmap.js — Heatmap divisi × bulan (Wellbeing Score).
 * Grid CSS murni: warna per status, tooltip hover, klik → agent.
 * Bergantung pada: analytics.js, app.js (sendMessage).
 */

// Tooltip element (shared)
let tooltipEl = null;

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
 * Render grid heatmap divisi × bulan.
 * @param {Object[]} divMonthData - hasil aggregateByDivisionMonth
 */
function render(divMonthData) {
  const container = document.getElementById('heatmapGrid');
  if (!container) return;

  if (!divMonthData || divMonthData.length === 0) {
    container.innerHTML = '<p class="empty-row">Tidak ada data untuk filter yang dipilih.</p>';
    return;
  }

  ensureTooltip();

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const divs = [...new Set(divMonthData.map(d => d.division))].sort((a, b) => {
    // Urutkan divisi dari skor terburuk → terbaik (bulan terakhir)
    const lastMonth = months[months.length - 1];
    const scoreA = divMonthData.find(x => x.division === a && x.month === lastMonth)?.wellbeing ?? 100;
    const scoreB = divMonthData.find(x => x.division === b && x.month === lastMonth)?.wellbeing ?? 100;
    return scoreA - scoreB;
  });

  // Build lookup
  const lookup = {};
  divMonthData.forEach(d => { lookup[`${d.division}|||${d.month}`] = d; });

  // Header: bulan
  const colCount = months.length + 1; // +1 untuk label baris
  container.style.setProperty('--hm-cols', colCount);

  let html = '';
  // Baris header
  html += `<div class="hm-cell hm-header hm-corner" aria-hidden="true"></div>`;
  months.forEach(m => {
    html += `<div class="hm-cell hm-header" aria-label="Bulan ${m}">${m.slice(5)}</div>`; // MM saja
  });

  // Baris data per divisi
  divs.forEach(div => {
    // Label baris divisi
    html += `<div class="hm-cell hm-row-label" aria-label="Divisi ${div}">${div}</div>`;
    months.forEach(month => {
      const d = lookup[`${div}|||${month}`];
      if (!d) {
        html += `<div class="hm-cell hm-empty" aria-label="Data tidak tersedia"></div>`;
        return;
      }
      const statusClass = d.status === 'Sehat' ? 'hm-sehat' : d.status === 'Waspada' ? 'hm-waspada' : 'hm-risiko';
      const score = d.wellbeing.toFixed(1);
      // Encode data ke attrs
      html += `<div
        class="hm-cell hm-data ${statusClass}"
        role="button"
        tabindex="0"
        aria-label="${div} ${month}: skor ${score}, status ${d.status}, lembur ${d.avgOT.toFixed(1)} jam, stres ${d.avgStress.toFixed(2)}"
        data-div="${div}"
        data-month="${month}"
        data-score="${score}"
        data-status="${d.status}"
        data-ot="${d.avgOT.toFixed(1)}"
        data-stress="${d.avgStress.toFixed(2)}"
        data-sat="${d.avgSatisfaction.toFixed(2)}"
      >${score}</div>`;
    });
  });

  container.innerHTML = html;

  // Event listeners: tooltip + click-to-ask
  container.querySelectorAll('.hm-data').forEach(cell => {
    cell.addEventListener('mouseenter', e => showTooltip(e, cell));
    cell.addEventListener('mouseleave', hideTooltip);
    cell.addEventListener('focus', e => showTooltip(e, cell));
    cell.addEventListener('blur', hideTooltip);
    cell.addEventListener('click', () => askAgent(cell));
    cell.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); askAgent(cell); } });
  });
}

/**
 * Tampilkan tooltip dekat sel.
 */
function showTooltip(e, cell) {
  const tip = ensureTooltip();
  tip.innerHTML = `
    <div class="tip-div">${cell.dataset.div} · ${cell.dataset.month}</div>
    <div class="tip-score">Wellbeing: <strong>${cell.dataset.score}</strong> <span class="tip-status tip-${cell.dataset.status.toLowerCase()}">${cell.dataset.status}</span></div>
    <div class="tip-detail">Lembur: ${cell.dataset.ot} jam · Stres: ${cell.dataset.stress}/5</div>
    <div class="tip-detail">Kepuasan: ${cell.dataset.sat}/5</div>
    <div class="tip-hint">Klik untuk bertanya ke agent</div>`;
  tip.classList.remove('hidden');
  positionTooltip(e);
}

/**
 * Posisikan tooltip dekat kursor / fokus.
 */
function positionTooltip(e) {
  const tip = ensureTooltip();
  const x = e.clientX ?? (e.target.getBoundingClientRect().left + window.scrollX + 10);
  const y = e.clientY ?? (e.target.getBoundingClientRect().top + window.scrollY - 10);
  const margin = 12;
  const tw = tip.offsetWidth || 220;
  const th = tip.offsetHeight || 100;
  const wx = window.innerWidth;
  const left = x + margin + tw > wx ? x - tw - margin : x + margin;
  const top = y + margin;
  tip.style.left = left + 'px';
  tip.style.top = (top + window.scrollY) + 'px';
}

function hideTooltip() {
  const tip = ensureTooltip();
  tip.classList.add('hidden');
}

/**
 * Klik sel → kirim pertanyaan ke agent tentang divisi+bulan tsb.
 */
function askAgent(cell) {
  const div = cell.dataset.div;
  const month = cell.dataset.month;
  const q = `Kenapa ${div} di bulan ${month} mendapat skor ${cell.dataset.score}?`;
  if (window.sendMessage) window.sendMessage(q);
  // Scroll ke panel agent
  const agentEl = document.getElementById('agentSidebar') || document.getElementById('sec-agent');
  if (agentEl) agentEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Ekspor global
window.Heatmap = { render };
