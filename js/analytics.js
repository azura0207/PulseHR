/**
 * analytics.js — Semua fungsi analitik PulseHR (murni, tanpa DOM).
 * Semua fungsi menerima array baris data (objek) yang sudah difilter.
 */

// ─── Konstanta ───────────────────────────────────────────────────────────────
const DIVISIONS = ['Sales', 'IT', 'Operasional', 'Keuangan', 'HR', 'Marketing'];
const STATUS = { SEHAT: 'Sehat', WASPADA: 'Waspada', RISIKO: 'Risiko' };

// ─── 3.1 Wellbeing Score ─────────────────────────────────────────────────────

/**
 * Hitung survey_score dari satu baris (skala 1–5 → 0–100).
 * survey_score = rata-rata(6-stress, satisfaction, wlb, manager_support) normalisasi ke 0-100
 */
function calcSurveyScore(row) {
  const avg = ((6 - row.stress) + row.satisfaction + row.work_life_balance + row.manager_support) / 4;
  return (avg - 1) / 4 * 100;
}

/**
 * Hitung workload_score dari satu baris.
 * Membutuhkan cumulativeLeaveTaken (kumulatif cuti dari Jan s.d. bulan ini).
 */
function calcWorkloadScore(row, cumulativeLeaveTaken) {
  const monthNum = parseInt(row.month.split('-')[1], 10); // 1–12
  const overtimeScore = Math.max(0, 100 - row.overtime_hours * 2.5);
  const weekendScore = Math.max(0, 100 - row.weekend_days * 20);
  // Jatah pro-rata = 12 × (monthNum/12) = monthNum hari
  const prorata = monthNum;
  const leaveScore = prorata > 0 ? Math.min(100, (cumulativeLeaveTaken / prorata) * 100) : 0;
  return (overtimeScore + weekendScore + leaveScore) / 3;
}

/**
 * Hitung Wellbeing Score akhir (0–100).
 */
function calcWellbeingScore(surveyScore, workloadScore) {
  return 0.6 * surveyScore + 0.4 * workloadScore;
}

/**
 * Tentukan status dari skor.
 */
function getStatus(score) {
  if (score >= 70) return STATUS.SEHAT;
  if (score >= 50) return STATUS.WASPADA;
  return STATUS.RISIKO;
}

/**
 * Agregasi baris per divisi-bulan → objek { division, month, avgOT, avgWE,
 * avgStress, avgSatisfaction, avgWLB, avgManagerSupport, surveyScore,
 * workloadScore, wellbeing, status, employeeCount }.
 *
 * Catatan: leave_score dihitung per karyawan berdasarkan kumulatif per karyawan.
 * Karena data bisa diacak, kita perlu membangun kumulatif per karyawan.
 */
function aggregateByDivisionMonth(rows) {
  // Bangun kumulatif leave per karyawan (urutkan dulu per employee+month)
  const empMonthly = {}; // key: employee_id → sorted months
  rows.forEach(r => {
    if (!empMonthly[r.employee_id]) empMonthly[r.employee_id] = [];
    empMonthly[r.employee_id].push(r);
  });
  // Hitung cumulative leave per row
  const cumulativeMap = {}; // key: `${emp}-${month}` → cumulative leave
  Object.values(empMonthly).forEach(empRows => {
    empRows.sort((a, b) => a.month.localeCompare(b.month));
    let cumLeave = 0;
    empRows.forEach(r => {
      cumLeave += r.leave_taken_days;
      cumulativeMap[`${r.employee_id}-${r.month}`] = cumLeave;
    });
  });

  // Grup per divisi-bulan
  const groups = {};
  rows.forEach(r => {
    const key = `${r.division}|||${r.month}`;
    if (!groups[key]) groups[key] = { division: r.division, month: r.month, rows: [] };
    groups[key].rows.push(r);
  });

  const result = [];
  Object.values(groups).forEach(g => {
    const n = g.rows.length;
    if (n === 0) return;

    let sumSurvey = 0, sumOT = 0, sumWE = 0, sumStress = 0, sumSat = 0, sumWLB = 0, sumMS = 0;
    let sumWorkload = 0, sumLeave = 0;

    g.rows.forEach(r => {
      const cumLeave = cumulativeMap[`${r.employee_id}-${r.month}`] || 0;
      sumSurvey += calcSurveyScore(r);
      sumWorkload += calcWorkloadScore(r, cumLeave);
      sumOT += r.overtime_hours;
      sumWE += r.weekend_days;
      sumStress += r.stress;
      sumSat += r.satisfaction;
      sumWLB += r.work_life_balance;
      sumMS += r.manager_support;
      sumLeave += r.leave_taken_days;
    });

    const surveyScore = sumSurvey / n;
    const workloadScore = sumWorkload / n;
    const wellbeing = calcWellbeingScore(surveyScore, workloadScore);

    result.push({
      division: g.division,
      month: g.month,
      employeeCount: n,
      avgOT: sumOT / n,
      avgWE: sumWE / n,
      avgStress: sumStress / n,
      avgSatisfaction: sumSat / n,
      avgWLB: sumWLB / n,
      avgManagerSupport: sumMS / n,
      avgLeave: sumLeave / n,
      surveyScore,
      workloadScore,
      wellbeing,
      status: getStatus(wellbeing),
    });
  });

  // Urutkan: division asc, month asc
  result.sort((a, b) => {
    if (a.division !== b.division) return a.division.localeCompare(b.division);
    return a.month.localeCompare(b.month);
  });
  return result;
}

// ─── 3.2 Flag Risiko Burnout ──────────────────────────────────────────────────

/**
 * Hitung flag burnout untuk setiap divisi pada bulan terakhir di filter.
 * Mengembalikan array { division, flagged, reasons, criteria, latestScore }.
 */
function calcBurnoutFlags(divMonthData) {
  const divs = [...new Set(divMonthData.map(d => d.division))];
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  return divs.map(div => {
    const divData = divMonthData.filter(d => d.division === div).sort((a, b) => a.month.localeCompare(b.month));
    const latest = divData.find(d => d.month === lastMonth);
    if (!latest) return { division: div, flagged: false, reasons: [], criteria: [], latestScore: null };

    const criteria = [];
    const reasons = [];

    // Kriteria 1: lembur > 30 jam
    if (latest.avgOT > 30) {
      criteria.push(1);
      reasons.push(`Lembur rata-rata ${latest.avgOT.toFixed(1)} jam/bulan (> 30 jam)`);
    }

    // Kriteria 2: stres ≥ 3.8
    if (latest.avgStress >= 3.8) {
      criteria.push(2);
      reasons.push(`Rata-rata stres ${latest.avgStress.toFixed(2)} (≥ 3,8)`);
    }

    // Kriteria 3: pemakaian cuti < 30% dari jatah pro-rata
    const monthNum = parseInt(lastMonth.split('-')[1], 10);
    const prorata = monthNum; // jatah akumulatif = monthNum hari
    // Gunakan avgLeave sebagai rata-rata cuti bulan ini; bandingkan dengan cumulative
    // Kita hitung total cuti rata-rata dari semua bulan hingga lastMonth
    const cumAvgLeave = divData
      .filter(d => d.month <= lastMonth)
      .reduce((sum, d) => sum + d.avgLeave, 0);
    const leaveUsePct = prorata > 0 ? (cumAvgLeave / prorata) * 100 : 0;
    if (leaveUsePct < 30) {
      criteria.push(3);
      reasons.push(`Cuti terpakai hanya ${leaveUsePct.toFixed(0)}% dari jatah pro-rata (< 30%)`);
    }

    // Kriteria 4: skor turun ≥ 10 poin dari 3 bulan sebelumnya
    const idx = divData.findIndex(d => d.month === lastMonth);
    if (idx >= 3) {
      const score3MonthsAgo = divData[idx - 3].wellbeing;
      if (latest.wellbeing <= score3MonthsAgo - 10) {
        criteria.push(4);
        reasons.push(`Skor turun ${(score3MonthsAgo - latest.wellbeing).toFixed(1)} poin dalam 3 bulan terakhir`);
      }
    }

    const flagged = criteria.length >= 2;
    return { division: div, flagged, reasons, criteria, latestScore: latest.wellbeing };
  });
}

// ─── 3.3 Korelasi Pearson ────────────────────────────────────────────────────

/**
 * Hitung koefisien korelasi Pearson antara dua array angka.
 */
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dX = 0, dY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    dX += dx * dx;
    dY += dy * dy;
  }
  const denom = Math.sqrt(dX * dY);
  return denom === 0 ? 0 : num / denom;
}

/**
 * Hitung semua korelasi yang relevan dari divMonthData.
 * Mengembalikan { otSat, otStress, weSat, weWLB }.
 */
function calcCorrelations(divMonthData) {
  const ots = divMonthData.map(d => d.avgOT);
  const sats = divMonthData.map(d => d.avgSatisfaction);
  const stress = divMonthData.map(d => d.avgStress);
  const wes = divMonthData.map(d => d.avgWE);
  const wlbs = divMonthData.map(d => d.avgWLB);
  return {
    otSat: pearson(ots, sats),         // lembur ↔ kepuasan
    otStress: pearson(ots, stress),    // lembur ↔ stres
    weWLB: pearson(wes, wlbs),         // kerja akhir pekan ↔ WLB
  };
}

/**
 * Interpretasi nilai r menjadi kalimat Indonesia.
 */
function interpretR(r, label) {
  const abs = Math.abs(r);
  const arah = r < 0 ? 'negatif' : 'positif';
  let kekuatan = abs < 0.3 ? 'lemah' : abs < 0.6 ? 'sedang' : 'kuat';
  return `${label}: r = ${r.toFixed(2)} (${arah}, ${kekuatan})`;
}

// ─── 3.4 Simulasi What-if ────────────────────────────────────────────────────

/**
 * Hitung kemiringan regresi linear sederhana y = a + b*x, kembalikan b.
 */
function linearSlope(xs, ys) {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

/**
 * Simulasi dampak pengurangan lembur dan kerja akhir pekan.
 * @param {Object[]} divMonthData - data agregat
 * @param {string|null} targetDiv - divisi yang dipilih, null = semua
 * @param {number} otReduction - 0–50 (persen pengurangan lembur)
 * @param {number} weReduction - 0–50 (persen pengurangan kerja akhir pekan)
 */
function simulateWhatIf(divMonthData, targetDiv, otReduction, weReduction) {
  // Ambil bulan terakhir
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];

  let subset = divMonthData.filter(d => d.month === lastMonth);
  if (targetDiv) subset = subset.filter(d => d.division === targetDiv);

  // Hitung slope regresi stres~lembur dan kepuasan~lembur dari seluruh data
  const ots = divMonthData.map(d => d.avgOT);
  const stresses = divMonthData.map(d => d.avgStress);
  const sats = divMonthData.map(d => d.avgSatisfaction);
  const slopeStressOT = linearSlope(ots, stresses);  // stres per jam lembur
  const slopeSatOT = linearSlope(ots, sats);          // kepuasan per jam lembur

  return subset.map(d => {
    // Nilai sebelum
    const beforeScore = d.wellbeing;
    const beforeStatus = getStatus(beforeScore);

    // Hitung nilai setelah
    const newOT = d.avgOT * (1 - otReduction / 100);
    const newWE = d.avgWE * (1 - weReduction / 100);
    const deltaOT = d.avgOT - newOT;

    // Proyeksi perubahan stres & kepuasan
    const newStress = Math.max(1, Math.min(5, d.avgStress - slopeStressOT * deltaOT));
    const newSat = Math.max(1, Math.min(5, d.avgSatisfaction - slopeSatOT * deltaOT));

    // Survey score baru (WLB dan manager_support diasumsikan tetap)
    const newSurveyAvg = ((6 - newStress) + newSat + d.avgWLB + d.avgManagerSupport) / 4;
    const newSurveyScore = (newSurveyAvg - 1) / 4 * 100;

    // Workload score baru
    const newOTScore = Math.max(0, 100 - newOT * 2.5);
    const newWEScore = Math.max(0, 100 - newWE * 20);
    const monthNum = parseInt(lastMonth.split('-')[1], 10);
    // leave_score sama karena tidak diubah
    const cumAvgLeave = divMonthData
      .filter(dd => dd.division === d.division && dd.month <= lastMonth)
      .reduce((s, dd) => s + dd.avgLeave, 0);
    const leaveScore = monthNum > 0 ? Math.min(100, (cumAvgLeave / monthNum) * 100) : 0;
    const newWorkloadScore = (newOTScore + newWEScore + leaveScore) / 3;

    const afterScore = calcWellbeingScore(newSurveyScore, newWorkloadScore);
    const afterStatus = getStatus(afterScore);

    return {
      division: d.division,
      beforeScore,
      beforeStatus,
      afterScore,
      afterStatus,
      delta: afterScore - beforeScore,
    };
  });
}

// ─── Auto Insights ────────────────────────────────────────────────────────────

/**
 * Hitung top-3 insights otomatis dari divMonthData.
 * Mengembalikan array string (teks markdown).
 * Insight 1: divisi dengan penurunan skor terbesar sepanjang periode.
 * Insight 2: divisi berisiko — bedakan kronik vs musiman.
 * Insight 3: korelasi terkuat yang ditemukan.
 */
function calcAutoInsights(divMonthData, burnoutFlags) {
  const months = [...new Set(divMonthData.map(d => d.month))].sort();
  const lastMonth = months[months.length - 1];
  const firstMonth = months[0];
  const insights = [];

  // ── Insight 1: Divisi dengan penurunan terbesar ──────────────────────────
  const declines = [];
  const divs = [...new Set(divMonthData.map(d => d.division))];
  divs.forEach(div => {
    const divData = divMonthData.filter(d => d.division === div).sort((a, b) => a.month.localeCompare(b.month));
    if (divData.length < 2) return;
    const first = divData[0];
    const last = divData[divData.length - 1];
    declines.push({ div, delta: last.wellbeing - first.wellbeing, firstScore: first.wellbeing, lastScore: last.wellbeing, firstMonth: first.month, lastMonth: last.month });
  });
  declines.sort((a, b) => a.delta - b.delta); // ascending = worst decline first
  if (declines.length > 0) {
    const worst = declines[0];
    if (worst.delta < 0) {
      insights.push(`📉 **Penurunan terbesar:** Divisi **${worst.div}** turun **${Math.abs(worst.delta).toFixed(1)} poin** dari ${worst.firstMonth} (${worst.firstScore.toFixed(1)}) hingga ${worst.lastMonth} (${worst.lastScore.toFixed(1)}).`);
    } else {
      insights.push(`📈 **Tren terbaik:** Divisi **${worst.div === declines[declines.length-1].div ? declines[declines.length-1].div : declines[declines.length-1].div}** naik ${declines[declines.length-1].delta.toFixed(1)} poin sepanjang periode ini.`);
    }
  }

  // ── Insight 2: Divisi berisiko — kronik vs musiman ───────────────────────
  const flags = burnoutFlags || calcBurnoutFlags(divMonthData);
  const flagged = flags.filter(f => f.flagged);
  if (flagged.length > 0) {
    const lines = flagged.map(f => {
      const divData = divMonthData.filter(d => d.division === f.division).sort((a, b) => a.month.localeCompare(b.month));
      const scores = divData.map(d => d.wellbeing);
      // Kronik: 3+ bulan berturut-turut turun di akhir periode
      const isChronicDecline = scores.length >= 4 && scores.slice(-3).every((s, i, arr) => i === 0 || s < arr[i - 1]);
      // Musiman: skor di bawah rata-rata hanya di bulan tertentu (Maret atau Desember)
      const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
      const hasSeasonalSpike = divData.some(d => {
        const m = parseInt(d.month.split('-')[1]);
        return (m === 3 || m === 12) && d.wellbeing < avgScore - 5;
      });
      const type = isChronicDecline ? '(kronik — penurunan bertahap)' : hasSeasonalSpike ? '(musiman — lonjakan periodik)' : '(aktif)';
      return `**${f.division}** ${type}: skor ${f.latestScore?.toFixed(1) ?? '-'}`;
    }).join(', ');
    insights.push(`🔴 **Divisi berisiko burnout:** ${lines}.`);
  } else {
    insights.push(`✅ **Tidak ada divisi berisiko burnout** saat ini pada periode yang dipilih.`);
  }

  // ── Insight 3: Korelasi terkuat ──────────────────────────────────────────
  const corr = calcCorrelations(divMonthData);
  const pairs = [
    { label: 'lembur ↔ kepuasan', r: corr.otSat },
    { label: 'lembur ↔ stres', r: corr.otStress },
    { label: 'kerja akhir pekan ↔ WLB', r: corr.weWLB },
  ];
  const strongest = pairs.reduce((m, p) => Math.abs(p.r) > Math.abs(m.r) ? p : m, pairs[0]);
  const arah = strongest.r < 0 ? 'negatif' : 'positif';
  const kekuatan = Math.abs(strongest.r) > 0.6 ? 'sangat kuat' : Math.abs(strongest.r) > 0.3 ? 'sedang' : 'lemah';
  insights.push(`🔗 **Korelasi terkuat:** ${strongest.label} dengan r = **${strongest.r.toFixed(2)}** (${arah}, ${kekuatan}) — setiap penambahan ${strongest.r < 0 ? strongest.label.split(' ↔ ')[0] : ''} cenderung menurunkan ${strongest.r < 0 ? strongest.label.split(' ↔ ')[1] : ''}.`);

  return insights;
}

// ─── Ekspor global ────────────────────────────────────────────────────────────
window.Analytics = {
  DIVISIONS,
  STATUS,
  getStatus,
  aggregateByDivisionMonth,
  calcBurnoutFlags,
  pearson,
  calcCorrelations,
  interpretR,
  simulateWhatIf,
  linearSlope,
  calcAutoInsights,
};
