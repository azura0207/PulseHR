/**
 * app.js — Inisialisasi aplikasi PulseHR, filter, upload CSV, dan render dashboard.
 * Bergantung pada: data.js, analytics.js, charts.js, agent.js
 */

// ─── State global ─────────────────────────────────────────────────────────────
let state = {
  rawRows: [],         // semua baris data yang sudah diparsing
  filteredRows: [],    // baris setelah filter divisi + bulan
  divMonthData: [],    // agregat per divisi-bulan
  burnoutFlags: [],    // hasil calcBurnoutFlags
  earlyWarnings: [],   // hasil calcEarlyWarnings (Iterasi 5)
  divFilter: 'all',
  monthStart: '',
  monthEnd: '',
  chatHistory: [],     // riwayat chat [{role, text}]
  lastInsightKey: '',  // fingerprint insight terakhir agar tidak duplikat
};

// Kolom yang wajib ada di CSV
const REQUIRED_COLUMNS = [
  'employee_id', 'division', 'month', 'tenure_years', 'work_hours',
  'overtime_hours', 'weekend_days', 'leave_taken_days', 'leave_balance_days',
  'stress', 'satisfaction', 'work_life_balance', 'manager_support',
];

// ─── CSV Parser ───────────────────────────────────────────────────────────────

/**
 * Parse string CSV menjadi array objek.
 * Mengembalikan { rows, error }.
 * Satu parser dipakai untuk data bawaan dan upload pengguna.
 */
function parseCSV(csvText) {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return { rows: [], error: 'CSV kosong atau tidak valid.' };

  const headers = lines[0].split(',').map(h => h.trim().replace(/^\uFEFF/, ''));

  // Validasi kolom
  const missing = REQUIRED_COLUMNS.filter(c => !headers.includes(c));
  if (missing.length > 0) {
    return {
      rows: [],
      error: `Kolom berikut tidak ditemukan di CSV: ${missing.join(', ')}. Pastikan format CSV sesuai dengan data contoh.`,
    };
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = line.split(',');
    const row = {};
    headers.forEach((h, idx) => {
      const v = values[idx] !== undefined ? values[idx].trim() : '';
      // Konversi numerik
      row[h] = ['tenure_years','work_hours','overtime_hours','weekend_days',
                 'leave_taken_days','leave_balance_days','stress','satisfaction',
                 'work_life_balance','manager_support'].includes(h)
        ? parseFloat(v) || 0
        : v;
    });
    rows.push(row);
  }
  return { rows, error: null };
}

// ─── Render dashboard ─────────────────────────────────────────────────────────

/**
 * Render 4 KPI cards.
 */
function renderKPICards() {
  const { divMonthData, filteredRows } = state;
  if (!divMonthData.length) return;

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const prevMonth = months[months.length - 2] || null;

  const lastData = divMonthData.filter(d => d.month === lastMonth);
  const prevData = prevMonth ? divMonthData.filter(d => d.month === prevMonth) : [];

  // KPI 1: Rata-rata Wellbeing
  const avgWB = lastData.reduce((s, d) => s + d.wellbeing, 0) / (lastData.length || 1);
  const prevAvgWB = prevData.length ? prevData.reduce((s, d) => s + d.wellbeing, 0) / prevData.length : null;
  const wbDelta = prevAvgWB !== null ? avgWB - prevAvgWB : null;

  // KPI 2: Divisi berisiko
  const riskCount = lastData.filter(d => d.status === 'Risiko').length;

  // KPI 3: Rata-rata lembur
  const avgOT = lastData.reduce((s, d) => s + d.avgOT, 0) / (lastData.length || 1);

  // KPI 4: Persentase cuti tidak terpakai (dari data mentah bulan terakhir)
  const lastRawRows = filteredRows.filter(r => r.month === lastMonth);
  const totalLeaveBalance = lastRawRows.reduce((s, r) => s + r.leave_balance_days, 0);
  const totalLeaveEntitlement = lastRawRows.length * 12; // jatah 12 hari/tahun
  const unusedLeavePct = totalLeaveEntitlement > 0
    ? (totalLeaveBalance / totalLeaveEntitlement) * 100
    : 0;

  const setKPI = (id, value, sub) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.querySelector('.kpi-value').textContent = value;
    if (sub !== undefined) el.querySelector('.kpi-sub').innerHTML = sub;
  };

  const deltaHtml = wbDelta !== null
    ? `<span class="${wbDelta >= 0 ? 'kpi-up' : 'kpi-down'}">${wbDelta >= 0 ? '▲' : '▼'} ${Math.abs(wbDelta).toFixed(1)} vs bulan lalu</span>`
    : '<span class="kpi-neutral">—</span>';

  setKPI('kpi-wb', avgWB.toFixed(1), deltaHtml);
  setKPI('kpi-risk', riskCount, `dari ${lastData.length} divisi`);
  setKPI('kpi-ot', avgOT.toFixed(1) + ' jam', `bulan ${lastMonth}`);
  // A6: subtitle KPI cuti tidak lagi mengulang label — gunakan subtitle yang informatif
  setKPI('kpi-leave', unusedLeavePct.toFixed(0) + '%', 'dari jatah cuti s.d. bulan ini');
}

/**
 * Render kartu divisi (skor + status + tren), diurutkan terburuk → terbaik.
 */
function renderDivisionCards() {
  const { divMonthData } = state;
  const container = document.getElementById('divisionCards');
  if (!container) return;

  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const prevMonth = months[months.length - 2] || null;

  // Urutkan divisi dari skor terburuk → terbaik
  const allLastData = divMonthData.filter(d => d.month === lastMonth);
  const divs = allLastData.sort((a, b) => a.wellbeing - b.wellbeing).map(d => d.division);

  container.innerHTML = divs.map(div => {
    const latest = divMonthData.find(d => d.division === div && d.month === lastMonth);
    const prev = prevMonth ? divMonthData.find(d => d.division === div && d.month === prevMonth) : null;
    if (!latest) return '';

    const delta = prev ? latest.wellbeing - prev.wellbeing : null;
    const trendIcon = delta === null ? '' : delta > 1 ? '↑' : delta < -1 ? '↓' : '→';
    const trendClass = delta === null ? '' : delta > 1 ? 'trend-up' : delta < -1 ? 'trend-down' : 'trend-neutral';

    const statusClass = latest.status === 'Sehat' ? 'status-sehat' : latest.status === 'Waspada' ? 'status-waspada' : 'status-risiko';
    const statusIcon = latest.status === 'Sehat' ? '🟢' : latest.status === 'Waspada' ? '🟡' : '🔴';

    // C3: Badge peringatan dini di kartu divisi
    const warn = state.earlyWarnings.find(w => w.division === div && w.warning);
    const warnBadge = warn
      ? `<div class="div-warning" role="alert" aria-label="Peringatan dini ${div}">⚠ Diperkirakan masuk ${warn.nextThreshold === 70 ? 'Waspada' : 'Risiko'} dalam ±${warn.monthsUntilThreshold} bln</div>`
      : '';

    return `<div class="division-card ${statusClass}">
      <div class="div-name">${latest.division}</div>
      <div class="div-score">${latest.wellbeing.toFixed(1)}</div>
      <div class="div-status">${statusIcon} <span>${latest.status}</span></div>
      <div class="div-trend ${trendClass}">${trendIcon} ${delta !== null ? (delta > 0 ? '+' : '') + delta.toFixed(1) : ''}</div>
      ${warnBadge}
    </div>`;
  }).join('');
}

/**
 * Render tabel risiko burnout + sub-bagian peringatan dini (C3).
 */
function renderBurnoutTable() {
  const { burnoutFlags, earlyWarnings } = state;
  const tbody = document.querySelector('#burnoutTable tbody');
  if (!tbody) return;

  const flagged = burnoutFlags.filter(f => f.flagged);
  const criteriaLabels = { 1: 'Lembur >30 jam', 2: 'Stres ≥3,8', 3: 'Cuti <30%', 4: 'Skor turun ≥10' };

  let html = '';
  if (flagged.length === 0) {
    html += '<tr><td colspan="4" class="empty-row">✅ Tidak ada divisi yang terflag risiko burnout saat ini.</td></tr>';
  } else {
    html += flagged.map(f => {
      const criteriaText = f.criteria.map(c => criteriaLabels[c]).join(', ');
      return `<tr>
        <td><strong>${f.division}</strong></td>
        <td>${f.latestScore?.toFixed(1) ?? '-'}</td>
        <td>${criteriaText}</td>
        <td class="reason-text">${f.reasons.join('<br>')}</td>
      </tr>`;
    }).join('');
  }

  // C3: Sub-bagian Peringatan Dini di bawah tabel burnout
  const activeWarnings = earlyWarnings.filter(w => w.warning);
  html += `<tr class="early-warning-heading">
    <td colspan="4"><strong>⚠ Peringatan Dini</strong> — divisi yang diperkirakan turun status dalam 3 bulan ke depan</td>
  </tr>`;
  if (activeWarnings.length === 0) {
    html += '<tr><td colspan="4" class="empty-row">Tidak ada peringatan dini untuk periode ini.</td></tr>';
  } else {
    html += activeWarnings.map(w => {
      const nextStatus = w.nextThreshold === 70 ? 'Waspada' : 'Risiko';
      return `<tr class="early-warning-row">
        <td><strong>${w.division}</strong></td>
        <td>${w.currentScore.toFixed(1)}</td>
        <td>Tren: ${w.slope.toFixed(2)} poin/bln</td>
        <td class="reason-text">Diperkirakan masuk <strong>${nextStatus}</strong> dalam ±${w.monthsUntilThreshold} bulan</td>
      </tr>`;
    }).join('');
  }

  tbody.innerHTML = html;
}

/**
 * Render panel What-if.
 * Fix A1: tampilkan "Tidak ada perubahan" saat delta ≈ 0, bulatkan 1 desimal.
 */
function renderWhatIf() {
  const otReduction = parseInt(document.getElementById('sliderOT')?.value || 0);
  const weReduction = parseInt(document.getElementById('sliderWE')?.value || 0);
  const targetDiv = document.getElementById('whatifDiv')?.value || '';

  document.getElementById('sliderOTVal').textContent = otReduction + '%';
  document.getElementById('sliderWEVal').textContent = weReduction + '%';

  const results = Analytics.simulateWhatIf(
    state.divMonthData,
    targetDiv || null,
    otReduction,
    weReduction,
  );

  const container = document.getElementById('whatifResults');
  if (!container) return;

  if (results.length === 0) {
    container.innerHTML = '<p class="empty-row">Pilih divisi dan atur slider untuk melihat proyeksi.</p>';
    return;
  }

  container.innerHTML = results.map(r => {
    // A1: Treat |Δ| < 0.05 as zero; show "Tidak ada perubahan" instead of ±0.0
    const absD = Math.abs(r.delta);
    const isZero = absD < 0.05;
    const arrow = isZero ? '→' : r.delta > 0 ? '↑' : '↓';
    const deltaClass = isZero ? 'kpi-neutral' : r.delta > 0 ? 'kpi-up' : 'kpi-down';
    const deltaText = isZero
      ? 'Tidak ada perubahan'
      : (r.delta > 0 ? '+' : '') + r.delta.toFixed(1);
    const statusChanged = r.beforeStatus !== r.afterStatus;

    return `<div class="whatif-row">
      <div class="whatif-div"><strong>${r.division}</strong></div>
      <div class="whatif-before">
        <span class="label">Sebelum</span>
        <span class="score">${r.beforeScore.toFixed(1)}</span>
        <span class="status-badge status-${r.beforeStatus.toLowerCase()}">${r.beforeStatus}</span>
      </div>
      <div class="whatif-arrow ${deltaClass}">${arrow} ${deltaText}</div>
      <div class="whatif-after">
        <span class="label">Sesudah</span>
        <span class="score">${r.afterScore.toFixed(1)}</span>
        <span class="status-badge status-${r.afterStatus.toLowerCase()}">${r.afterStatus}</span>
        ${statusChanged ? '<span class="status-change">🎯 Status berubah!</span>' : ''}
      </div>
    </div>`;
  }).join('');
}

// ─── Filter ───────────────────────────────────────────────────────────────────

/**
 * Terapkan filter dan perbarui semua komponen dashboard.
 */
function applyFilters() {
  const { rawRows, divFilter, monthStart, monthEnd } = state;

  state.filteredRows = rawRows.filter(r => {
    if (divFilter !== 'all' && r.division !== divFilter) return false;
    if (monthStart && r.month < monthStart) return false;
    if (monthEnd && r.month > monthEnd) return false;
    return true;
  });

  if (state.filteredRows.length === 0) {
    // Empty state: tampilkan pesan dan hentikan render
    showEmptyState(true);
    return;
  }
  showEmptyState(false);

  state.divMonthData = Analytics.aggregateByDivisionMonth(state.filteredRows);
  state.burnoutFlags = Analytics.calcBurnoutFlags(state.divMonthData);
  // C1-C2: Hitung peringatan dini setiap kali filter berubah
  state.earlyWarnings = Analytics.calcEarlyWarnings(state.divMonthData);

  renderKPICards();
  renderDivisionCards();
  Charts.renderAllCharts(state.divMonthData);
  renderBurnoutTable();
  renderWhatIf();
  // Auto insights diposting setelah filter berubah (jika data berubah)
  postAutoInsights(false);
  // Trigger fitur C2/C3 jika sudah dimuat
  if (window.Compare) Compare.render(state.divMonthData);
  if (window.Heatmap) Heatmap.render(state.divMonthData);
}

/**
 * Tampilkan atau sembunyikan empty state saat filter tidak ada hasil.
 */
function showEmptyState(show) {
  const el = document.getElementById('emptyState');
  if (el) el.classList.toggle('hidden', !show);
  const main = document.getElementById('dashboardContent');
  if (main) main.classList.toggle('hidden', show);
}

/**
 * Populate dropdown divisi dari data.
 */
function populateDivisionFilters() {
  const divs = [...new Set(state.rawRows.map(r => r.division))].sort();
  const select = document.getElementById('filterDiv');
  if (!select) return;
  select.innerHTML = '<option value="all">Semua Divisi</option>' +
    divs.map(d => `<option value="${d}">${d}</option>`).join('');

  // Juga untuk panel what-if
  const whatifDiv = document.getElementById('whatifDiv');
  if (whatifDiv) {
    whatifDiv.innerHTML = '<option value="">Semua Divisi</option>' +
      divs.map(d => `<option value="${d}">${d}</option>`).join('');
  }
}

/**
 * Populate range bulan dari data.
 */
function populateMonthRange() {
  const months = [...new Set(state.rawRows.map(r => r.month))].sort();
  if (!months.length) return;
  const startEl = document.getElementById('filterMonthStart');
  const endEl = document.getElementById('filterMonthEnd');
  if (startEl) { startEl.min = months[0]; startEl.max = months[months.length - 1]; startEl.value = months[0]; }
  if (endEl) { endEl.min = months[0]; endEl.max = months[months.length - 1]; endEl.value = months[months.length - 1]; }
  state.monthStart = months[0];
  state.monthEnd = months[months.length - 1];
}

// ─── Load data ────────────────────────────────────────────────────────────────

/**
 * Load data dari string CSV (bawaan atau upload).
 */
function loadData(csvText, source) {
  const { rows, error } = parseCSV(csvText);
  const errorEl = document.getElementById('csvError');

  if (error) {
    if (errorEl) errorEl.textContent = error;
    errorEl?.classList.remove('hidden');
    return false;
  }

  if (errorEl) errorEl.classList.add('hidden');
  state.rawRows = rows;
  populateDivisionFilters();
  populateMonthRange();
  applyFilters();
  // Render fitur C2/C3 setelah data tersedia
  if (window.Compare) Compare.render(state.divMonthData);
  if (window.Heatmap) Heatmap.render(state.divMonthData);

  const srcEl = document.getElementById('dataSource');
  if (srcEl) srcEl.textContent = source || 'Dataset bawaan';
  return true;
}

// Ekspor state agar bisa diakses oleh fitur lain (compare.js, heatmap.js, report.js)
window.state = state;

// ─── Auto Insights ────────────────────────────────────────────────────────────

/**
 * Posting insights otomatis ke chat jika datanya berubah.
 * C4: sertakan peringatan dini jika ada.
 * Fix A4: hapus tanda kutip di sekitar kata "bantuan".
 * @param {boolean} isWelcome - true saat pertama load (sertakan sapaan)
 */
function postAutoInsights(isWelcome) {
  if (!state.divMonthData.length) return;
  // Fingerprint berdasarkan filter aktif agar tidak duplikat
  const key = `${state.divFilter}|${state.monthStart}|${state.monthEnd}`;
  if (!isWelcome && key === state.lastInsightKey) return;
  state.lastInsightKey = key;

  // Teruskan earlyWarnings ke calcAutoInsights agar tidak dihitung dua kali
  const insights = Analytics.calcAutoInsights(state.divMonthData, state.burnoutFlags, state.earlyWarnings);
  const months = [...new Set(state.divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  const prefix = isWelcome
    ? `👋 **Halo! Saya PulseHR Agent.**\n\nData sudah dimuat. Berikut insight otomatis untuk periode ${months[0]} – ${lastMonth}:\n\n`
    : `🔄 **Insight diperbarui** untuk filter aktif (${months[0]} – ${lastMonth}):\n\n`;

  const body = insights.map((ins, i) => `${i + 1}. ${ins}`).join('\n\n');
  const footer = `\n\nKetik bantuan untuk melihat semua kemampuan agent, atau klik pertanyaan di bawah.`;

  appendMessage('agent', prefix + body + footer);
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

/**
 * Tambahkan pesan ke riwayat chat dan render.
 */
function appendMessage(role, text) {
  state.chatHistory.push({ role, text });
  renderChat();
  const container = document.getElementById('chatMessages');
  if (container) container.scrollTop = container.scrollHeight;
}

/**
 * Render seluruh riwayat chat.
 */
function renderChat() {
  const container = document.getElementById('chatMessages');
  if (!container) return;
  container.innerHTML = state.chatHistory.map(msg => {
    const html = Agent.markdownToHtml(msg.text);
    return `<div class="chat-message chat-${msg.role}">
      <div class="chat-bubble">${html}</div>
    </div>`;
  }).join('');
  container.scrollTop = container.scrollHeight;
}

/**
 * Kirim pertanyaan ke agent.
 */
function sendMessage(query) {
  const q = (query || document.getElementById('chatInput')?.value || '').trim();
  if (!q) return;

  const inputEl = document.getElementById('chatInput');
  if (inputEl) inputEl.value = '';

  appendMessage('user', q);

  // Tampilkan indikator mengetik
  const container = document.getElementById('chatMessages');
  const typingDiv = document.createElement('div');
  typingDiv.className = 'chat-message chat-agent chat-typing';
  typingDiv.id = 'typingIndicator';
  typingDiv.innerHTML = '<div class="chat-bubble"><span class="typing-dots"><span>.</span><span>.</span><span>.</span></span></div>';
  if (container) container.appendChild(typingDiv);
  container.scrollTop = container.scrollHeight;

  // Simulasikan delay agar terasa natural
  setTimeout(() => {
    const typingEl = document.getElementById('typingIndicator');
    if (typingEl) typingEl.remove();

    const answer = Agent.processQuery(q, state.divMonthData, state.burnoutFlags);
    appendMessage('agent', answer);
  }, 600);
}

// ─── Toggle About / Chat ──────────────────────────────────────────────────────

/**
 * Toggle antara panel "Tentang Agent" dan tampilan Chat.
 * Ketika About terbuka: sembunyikan chip, pesan, dan input.
 * Ketika About ditutup: tampilkan kembali chat dan fokus ke input.
 */
function toggleAboutPanel() {
  const btn = document.getElementById('btnAboutAgent');
  const aboutPanel = document.getElementById('aboutAgentPanel');
  const chipList = document.querySelector('.chip-list');
  const chatMessages = document.getElementById('chatMessages');
  const chatInputRow = document.querySelector('.chat-input-row');

  if (!aboutPanel) return;

  const isOpen = !aboutPanel.classList.contains('hidden');

  if (isOpen) {
    // Tutup About → tampilkan chat
    aboutPanel.classList.add('hidden');
    if (chipList) chipList.classList.remove('hidden');
    if (chatMessages) chatMessages.classList.remove('hidden');
    if (chatInputRow) chatInputRow.classList.remove('hidden');
    if (btn) {
      btn.textContent = 'ℹ️ Tentang';
      btn.setAttribute('aria-expanded', 'false');
    }
    // Kembalikan fokus ke input chat
    document.getElementById('chatInput')?.focus();
  } else {
    // Buka About → sembunyikan chat
    aboutPanel.classList.remove('hidden');
    if (chipList) chipList.classList.add('hidden');
    if (chatMessages) chatMessages.classList.add('hidden');
    if (chatInputRow) chatInputRow.classList.add('hidden');
    if (btn) {
      btn.textContent = '← Kembali ke Chat';
      btn.setAttribute('aria-expanded', 'true');
    }
    // Fokus ke panel About
    aboutPanel.setAttribute('tabindex', '-1');
    aboutPanel.focus();
  }
}

// ─── Event listeners ──────────────────────────────────────────────────────────

function setupEventListeners() {
  // Filter divisi
  document.getElementById('filterDiv')?.addEventListener('change', e => {
    state.divFilter = e.target.value;
    applyFilters();
  });

  // Filter bulan
  document.getElementById('filterMonthStart')?.addEventListener('change', e => {
    state.monthStart = e.target.value;
    applyFilters();
  });
  document.getElementById('filterMonthEnd')?.addEventListener('change', e => {
    state.monthEnd = e.target.value;
    applyFilters();
  });

  // Upload CSV
  document.getElementById('uploadCSV')?.addEventListener('click', () => {
    document.getElementById('fileInput')?.click();
  });
  document.getElementById('fileInput')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => loadData(ev.target.result, `File: ${file.name}`);
    reader.readAsText(file, 'UTF-8');
    e.target.value = ''; // reset agar bisa upload file yang sama lagi
  });

  // Reset ke data contoh
  document.getElementById('resetData')?.addEventListener('click', () => {
    if (window.PULSEHR_DEFAULT_CSV) {
      loadData(window.PULSEHR_DEFAULT_CSV, 'Dataset bawaan');
    }
  });

  // Chat: tombol kirim
  document.getElementById('btnSend')?.addEventListener('click', () => sendMessage());

  // Chat: Enter untuk kirim
  document.getElementById('chatInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  // Chat: contoh pertanyaan (chip)
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => sendMessage(chip.dataset.q));
  });

  // Dark mode toggle
  document.getElementById('darkModeToggle')?.addEventListener('click', () => {
    document.documentElement.classList.toggle('dark');
    const btn = document.getElementById('darkModeToggle');
    btn.textContent = document.documentElement.classList.contains('dark') ? '☀️' : '🌙';
    localStorage.setItem('pulsehr-dark', document.documentElement.classList.contains('dark') ? '1' : '0');
  });

  // What-if sliders
  document.getElementById('sliderOT')?.addEventListener('input', renderWhatIf);
  document.getElementById('sliderWE')?.addEventListener('input', renderWhatIf);
  document.getElementById('whatifDiv')?.addEventListener('change', renderWhatIf);

  // Panel toggle: Metodologi
  document.getElementById('btnMethodology')?.addEventListener('click', () => {
    document.getElementById('methodologyPanel')?.classList.toggle('hidden');
  });

  // Panel toggle: Tentang Agent — toggle antara tampilan About dan Chat
  document.getElementById('btnAboutAgent')?.addEventListener('click', () => {
    toggleAboutPanel();
  });

  // Perbarui insight button
  document.getElementById('btnRefreshInsights')?.addEventListener('click', () => {
    state.lastInsightKey = ''; // force re-post
    postAutoInsights(false);
  });

  // A5: Mobile chat toggle — FAB opens the panel; ✕ closes it
  const agentSidebar = document.getElementById('agentSidebar');
  const chatFab = document.getElementById('chatFab');
  document.getElementById('chatFab')?.addEventListener('click', () => {
    agentSidebar?.classList.add('chat-open');
    chatFab?.setAttribute('aria-expanded', 'true');
    // Fokus ke input chat saat dibuka
    setTimeout(() => document.getElementById('chatInput')?.focus(), 350);
  });
  document.getElementById('chatFabClose')?.addEventListener('click', () => {
    agentSidebar?.classList.remove('chat-open');
    chatFab?.setAttribute('aria-expanded', 'false');
    chatFab?.focus();
  });
}

// ─── Inisialisasi ─────────────────────────────────────────────────────────────

/**
 * Render panel "Tentang Agent" dengan data AGENT_PROFILE.
 */
function renderAgentProfile() {
  const el = document.getElementById('agentProfileContent');
  if (!el || !window.Agent) return;
  const p = Agent.AGENT_PROFILE;
  el.innerHTML = `
    <table class="profile-table">
      <tr><th>Nama</th><td>${p.name}</td></tr>
      <tr><th>Peran</th><td>${p.role}</td></tr>
      <tr><th>Konteks</th><td>${p.context}</td></tr>
      <tr><th>Tugas</th><td>${p.task}</td></tr>
      <tr><th>Format Output</th><td>${p.outputFormat}</td></tr>
      <tr><th>Batasan</th><td>${p.constraints.map(c => `• ${c}`).join('<br>')}</td></tr>
    </table>`;
}

/**
 * Pesan selamat datang dari agent dengan 3 insights otomatis.
 */
function sendWelcomeMessage() {
  setTimeout(() => {
    postAutoInsights(true);
  }, 500);
}

// Jalankan saat DOM siap
document.addEventListener('DOMContentLoaded', () => {
  // Pulihkan preferensi dark mode
  if (localStorage.getItem('pulsehr-dark') === '1') {
    document.documentElement.classList.add('dark');
    const btn = document.getElementById('darkModeToggle');
    if (btn) btn.textContent = '☀️';
  }

  setupEventListeners();
  renderAgentProfile();

  // Load dataset bawaan
  if (window.PULSEHR_DEFAULT_CSV) {
    loadData(window.PULSEHR_DEFAULT_CSV, 'Dataset bawaan (2.400 baris)');
    sendWelcomeMessage();
  } else {
    console.error('PulseHR: window.PULSEHR_DEFAULT_CSV tidak ditemukan. Pastikan data.js dimuat.');
  }
});
