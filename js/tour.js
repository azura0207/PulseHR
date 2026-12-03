/**
 * tour.js — Tur onboarding 4 langkah untuk PulseHR.
 * Simpan status selesai di localStorage (try/catch agar tidak crash).
 */

const TOUR_STEPS = [
  {
    target: 'sec-kpi',
    title: 'KPI Perusahaan',
    text: 'Kartu ini menampilkan 4 indikator utama: rata-rata Wellbeing Score, jumlah divisi berisiko, rata-rata lembur, dan persentase cuti tidak terpakai. Perubahan vs bulan sebelumnya ditampilkan dengan panah.',
    position: 'bottom',
  },
  {
    target: 'sec-heatmap',
    title: 'Heatmap Divisi × Bulan',
    text: 'Setiap sel menunjukkan Wellbeing Score divisi pada bulan tertentu. Warna: hijau = Sehat, kuning = Waspada, merah = Risiko. Hover untuk detail, klik untuk bertanya ke agent.',
    position: 'bottom',
  },
  {
    target: 'sec-burnout',
    title: 'Tabel Risiko Burnout',
    text: 'Divisi yang memenuhi ≥2 kriteria burnout ditampilkan di sini beserta alasannya. Gunakan ini untuk memprioritaskan intervensi HR.',
    position: 'top',
  },
  {
    target: 'agentSidebar',
    title: 'AI Agent PulseHR',
    text: 'Tanyakan apa saja tentang wellbeing divisi! Agent akan menjawab dengan angka, penjelasan, dan rekomendasi. Klik pertanyaan contoh di atas kotak chat untuk memulai.',
    position: 'left',
  },
];

let tourOverlay = null;
let tourHighlight = null;
let tourPopup = null;
let currentStep = 0;

/**
 * Mulai tur dari langkah pertama.
 */
function startTour() {
  // Jika tur sudah selesai dan ini bukan replay, cek localStorage
  createTourElements();
  currentStep = 0;
  showStep(0);
}

/**
 * Periksa apakah tur belum pernah selesai → auto-start.
 */
function checkAutoTour() {
  try {
    if (!localStorage.getItem('pulsehr-tour-done')) {
      // Delay agar halaman sudah render sempurna
      setTimeout(startTour, 1200);
    }
  } catch (e) { /* localStorage tidak tersedia, skip */ }
}

/**
 * Buat elemen overlay + popup (sekali saja).
 */
function createTourElements() {
  if (tourOverlay) return;

  tourOverlay = document.createElement('div');
  tourOverlay.id = 'tourOverlay';
  tourOverlay.className = 'tour-overlay';
  tourOverlay.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tourOverlay);

  tourHighlight = document.createElement('div');
  tourHighlight.id = 'tourHighlight';
  tourHighlight.className = 'tour-highlight';
  tourHighlight.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tourHighlight);

  tourPopup = document.createElement('div');
  tourPopup.id = 'tourPopup';
  tourPopup.className = 'tour-popup';
  tourPopup.setAttribute('role', 'dialog');
  tourPopup.setAttribute('aria-modal', 'true');
  tourPopup.setAttribute('aria-label', 'Tur panduan PulseHR');
  document.body.appendChild(tourPopup);
}

/**
 * Tampilkan langkah ke-idx.
 * Fix A5: tutup panel agent saat tur menyorot bagian selain agentSidebar.
 */
function showStep(idx) {
  const step = TOUR_STEPS[idx];
  if (!step) { endTour(); return; }

  const targetEl = document.getElementById(step.target);
  if (!targetEl) { showStep(idx + 1); return; } // skip jika elemen tidak ada

  // A5: Jika bukan langkah agent, pastikan sidebar mobile tertutup agar konten terlihat
  if (step.target !== 'agentSidebar') {
    document.getElementById('agentSidebar')?.classList.remove('chat-open');
  }

  // Scroll target ke view
  targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

  setTimeout(() => {
    const rect = targetEl.getBoundingClientRect();
    const scrollY = window.scrollY;

    // Posisi highlight
    tourHighlight.style.top    = (rect.top + scrollY - 6) + 'px';
    tourHighlight.style.left   = (rect.left - 6) + 'px';
    tourHighlight.style.width  = (rect.width + 12) + 'px';
    tourHighlight.style.height = (rect.height + 12) + 'px';
    tourHighlight.classList.remove('hidden');
    tourOverlay.classList.remove('hidden');

    // Konten popup
    const isFirst = idx === 0;
    const isLast  = idx === TOUR_STEPS.length - 1;
    tourPopup.innerHTML = `
      <div class="tour-step-num">Langkah ${idx + 1} dari ${TOUR_STEPS.length}</div>
      <h3 class="tour-title">${step.title}</h3>
      <p class="tour-text">${step.text}</p>
      <div class="tour-actions">
        <button class="btn btn-outline btn-sm" id="tourSkip">Lewati</button>
        ${!isFirst ? `<button class="btn btn-secondary btn-sm" id="tourBack">Kembali</button>` : ''}
        <button class="btn btn-primary btn-sm" id="tourNext">${isLast ? 'Selesai' : 'Lanjut'}</button>
      </div>`;

    // Posisi popup
    const popupWidth = 300;
    let popTop = rect.bottom + scrollY + 16;
    let popLeft = rect.left;
    if (step.position === 'top') popTop = rect.top + scrollY - 160;
    if (step.position === 'left') popLeft = rect.left - popupWidth - 20;
    if (popLeft < 10) popLeft = 10;
    if (popLeft + popupWidth > window.innerWidth - 10) popLeft = window.innerWidth - popupWidth - 10;

    tourPopup.style.top  = Math.max(10, popTop) + 'px';
    tourPopup.style.left = popLeft + 'px';
    tourPopup.classList.remove('hidden');

    // Focus tombol Lanjut untuk aksesibilitas keyboard
    document.getElementById('tourNext')?.focus();

    // Event listeners
    document.getElementById('tourNext')?.addEventListener('click', () => showStep(idx + 1));
    document.getElementById('tourBack')?.addEventListener('click', () => showStep(idx - 1));
    document.getElementById('tourSkip')?.addEventListener('click', endTour);
  }, 300);
}

/**
 * Akhiri tur dan simpan status ke localStorage.
 */
function endTour() {
  tourHighlight?.classList.add('hidden');
  tourOverlay?.classList.add('hidden');
  tourPopup?.classList.add('hidden');
  try { localStorage.setItem('pulsehr-tour-done', '1'); } catch (e) {}
}

// Auto-start saat DOM siap
document.addEventListener('DOMContentLoaded', () => {
  // Tombol replay tur di header
  document.getElementById('btnTour')?.addEventListener('click', () => {
    try { localStorage.removeItem('pulsehr-tour-done'); } catch (e) {}
    startTour();
  });
  checkAutoTour();
});

// Ekspor global
window.Tour = { startTour, endTour };
