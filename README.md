# PulseHR — Dashboard Wellbeing & Work-Life Balance Karyawan

> AI Agent dashboard untuk analisis wellbeing karyawan per divisi.  
> Capstone Project — Hacktiv8 × IBM "Data – AI Agent for Data Analysis"

---

## Deskripsi

**PulseHR** adalah dashboard analitik berbasis AI agent yang membantu tim HR dan manajemen memantau kesejahteraan (*wellbeing*) dan keseimbangan kerja-hidup (*work-life balance*) karyawan secara agregat per divisi.

Aplikasi menghitung Wellbeing Score tiap divisi, mendeteksi divisi berisiko burnout, menampilkan tren dan korelasi data secara visual, serta memungkinkan pengguna bertanya langsung dalam bahasa natural kepada AI agent.

---

## Fitur Utama

| Fitur | Keterangan |
| :---- | :---- |
| 📊 KPI Cards | Rata-rata Wellbeing, divisi berisiko, lembur rata-rata, cuti tidak terpakai |
| 🏢 Division Cards | Skor \+ status (Sehat/Waspada/Risiko) \+ ikon \+ tren, diurutkan terburuk → terbaik |
| 🗓️ Heatmap | Grid divisi × bulan dengan warna per status; hover tooltip \+ klik → agent |
| 📈 Line Chart | Tren Wellbeing Score bulanan per divisi |
| 📊 Bar Chart | Perbandingan skor antar divisi bulan terakhir |
| 🔗 Scatter Plot | Korelasi lembur vs kepuasan (rata-rata divisi-bulan) \+ nilai r |
| ⚖️ Perbandingan | Dua divisi side-by-side: tabel 8 metrik \+ radar chart \+ kalimat kesimpulan |
| 🔴 Tabel Burnout | Divisi terflag \+ kriteria \+ alasan dalam kalimat |
| 🤖 AI Agent Chat | Menjawab pertanyaan HR dalam bahasa natural (ID/EN); insight otomatis saat load |
| 🎛️ Simulasi What-if | Proyeksikan dampak pengurangan lembur & kerja akhir pekan |
| 📄 Ekspor Laporan | Laporan PDF via window.print \+ CSV ringkasan agregat tanpa data individu |
| 📐 Metodologi | Panel rumus skor, kriteria burnout, pernyataan privasi |
| 🌙 Dark Mode | Toggle light/dark theme |
| 🗺️ Tur Panduan | Onboarding 4 langkah (KPI → Heatmap → Risiko → Agent) |
| 📂 Upload CSV | Load dataset kustom dengan validasi kolom |

---

---

## Struktur Folder

```
pulsehr/
├── index.html          # Halaman utama (dashboard + panel agent)
├── css/
│   └── style.css       # Tema korporat HR, dark mode, responsif, dua kolom
├── js/
│   ├── data.js         # Dataset bawaan (embedded CSV, 2.401 baris)
│   ├── analytics.js    # Wellbeing Score, burnout, korelasi, simulasi, auto insights
│   ├── charts.js       # Grafik Chart.js (line, bar, scatter)
│   ├── agent.js        # AI Agent rule-based (intent pipeline + normalisasi lengkap)
│   ├── app.js          # Init, filter, upload CSV, render, chat
│   ├── report.js       # Ekspor PDF + CSV ringkasan
│   ├── compare.js      # Perbandingan dua divisi + radar chart
│   ├── heatmap.js      # Heatmap divisi × bulan
│   └── tour.js         # Onboarding tour 4 langkah
├── data/
│   └── employees.csv   # Dataset contoh untuk upload manual
├── PROJECT_BRIEF.md    # Konteks dan tujuan project
├── PRODUCT_BRIEF.md    # Spesifikasi produk (source of truth)
└── README.md           # Dokumentasi ini
```

---

## Dataset

- **2.401 baris** × 13 kolom: 200 karyawan × 12 bulan (Jan–Des 2025\)  
- 6 divisi: Sales, IT, Operasional, Keuangan, HR, Marketing  
- Data **sintetis** (bukan data karyawan asli) — untuk tujuan edukasi

### Kolom CSV

| Kolom | Tipe | Keterangan |
| :---- | :---- | :---- |
| `employee_id` | teks | ID anonim (`EMP001`…) |
| `division` | teks | Nama divisi |
| `month` | teks | Format `YYYY-MM` |
| `tenure_years` | angka | Masa kerja (tahun) |
| `work_hours` | angka | Total jam kerja sebulan |
| `overtime_hours` | angka | Jam lembur sebulan |
| `weekend_days` | angka | Hari kerja akhir pekan |
| `leave_taken_days` | angka | Cuti diambil bulan itu |
| `leave_balance_days` | angka | Sisa cuti tahunan |
| `stress` | 1–5 | Skor stres (5=sangat stres) |
| `satisfaction` | 1–5 | Kepuasan kerja |
| `work_life_balance` | 1–5 | Persepsi WLB |
| `manager_support` | 1–5 | Dukungan atasan |

---

## Rumus Wellbeing Score

```
Komponen Survei (60%):
  avg = (6−stress + satisfaction + wlb + manager_support) / 4
  survey_score = (avg − 1) / 4 × 100

Komponen Beban Kerja (40%):
  overtime_score  = max(0, 100 − overtime_hours × 2.5)
  weekend_score   = max(0, 100 − weekend_days × 20)
  leave_score     = min(100, kumulatif_cuti / jatah_prorata × 100)
  workload_score  = (overtime_score + weekend_score + leave_score) / 3

Skor Akhir = 0.6 × survey_score + 0.4 × workload_score
```

**Status:** 🟢 Sehat ≥70 · 🟡 Waspada 50–69 · 🔴 Risiko \<50

---

## Screenshot

> *Screenshot akan ditambahkan setelah deployment ke GitHub Pages.*

| Dashboard (Desktop) | AI Agent Chat |
| :---- | :---- |
| *(screenshot desktop)* | *(screenshot chat)* |
| Heatmap | Perbandingan Divisi |
| *(screenshot heatmap)* | *(screenshot compare)* |

---

## Riwayat Iterasi

### Iterasi 1 (basis)

- Dashboard dengan 4 KPI cards, division cards, 3 grafik (line, bar, scatter)  
- Analytics: Wellbeing Score, burnout flags, korelasi Pearson, simulasi what-if  
- AI Agent rule-based dengan 8 intent (ranking, tren, korelasi, diagnosis, rekomendasi, ringkasan, privasi, bantuan)  
- Tabel risiko burnout, panel metodologi, upload CSV dengan validasi, dark mode

### Iterasi 2 (fitur & UX upgrade)

- **A** Bug fix: normalisasi input agent (hapus semua tanda kutip & tanda baca)  
- **B** Agent proaktif: 3 insight otomatis saat load \+ tombol Perbarui Insight  
- **C1** Ekspor laporan PDF (via window.print) \+ CSV ringkasan agregat tanpa data individu  
- **C2** Perbandingan dua divisi: tabel 8 metrik \+ radar chart \+ kesimpulan otomatis  
- **C3** Heatmap divisi × bulan: warna per status, tooltip, klik → tanya agent  
- **D1** Layout dua kolom (dashboard 65% \+ agent sidebar 35% sticky); mobile: floating chat button  
- **D2** Division cards diurutkan terburuk → terbaik; navigasi seksi sticky  
- **D3** Glossary tooltip ⓘ, empty state dengan reset filter, reduced-motion support  
- **D4** Onboarding tour 4 langkah dengan status localStorage; tombol Tur di header

### Iterasi 3 (bug fixes & UI cleanup)

- **Fix 1** Konten laporan tidak lagi bocor ke layar: container diberi class `.print-only` (`display:none` via `@media screen`), isi CSS print diisolasi (`body > *:not(#printReportContainer)`), bersihkan via `afterprint` \+ fallback `setTimeout(60s)`, cegah duplikasi dengan hapus container lama sebelum membuat baru.  
- **Fix 2** Section navigation bar dihapus sepenuhnya (HTML nav, CSS `.sec-nav`, JS event listener), offset sticky agent sidebar dikoreksi.  
- **Fix 3** Tombol "Tentang" sekarang toggle eksklusif: membuka About menyembunyikan chip/pesan/input; menutupnya mengembalikan chat \+ menggeser fokus ke chatInput; label tombol berubah menjadi "← Kembali ke Chat" saat terbuka.  
- **Fix 4** Division cards menggunakan grid seimbang: 6 kolom (desktop) → 3×2 (≤1024px) → 2 kolom (≤640px).

### Iterasi 4 (heatmap rewrite — table + multi-metrik)

- **Fix A** Penyebab misalignment ditemukan dan diperbaiki: `heatmap.js` beralih dari layout CSS grid div ke `<table>` semantik (`<thead>/<tbody>/<th scope>/<td>`). Alignment selalu tepat secara struktural tanpa perlu menghitung jumlah kolom secara manual.
- **Fitur B1** Dropdown pemilih metrik: **Wellbeing Score / Lembur / Stres / Cuti Terpakai** — setiap metrik memiliki ambang warna dan label legenda sendiri. Legenda diperbarui otomatis saat metrik berubah (`updateLegend()`).
- **Fitur B2** Penanda penurunan tajam `▼` (superscript merah) muncul di sel Wellbeing Score yang turun ≥10 poin dari bulan sebelumnya, disertai info detail di tooltip ("turun X.X poin").
- **Fitur B3** Kolom **Rata-rata** di ujung kanan: rata-rata periode per divisi dengan kelas warna sesuai metrik, plus tanda panah tren `↑ → ↓` (threshold ±3 poin) yang disesuaikan berdasarkan apakah metrik bersifat *higher-is-better* atau *lower-is-better*.
- **CSS** Semua rule `.heatmap-grid` (CSS grid) diganti dengan `.heatmap-table`, `.hm-th-corner`, `.hm-th-month`, `.hm-th-div`, `.hm-th-avg`, `.hm-td`, `.hm-avg`, `.hm-drop`, `.hm-trend-arrow`, beserta `.heatmap-controls` untuk baris dropdown.
- **HTML** Dropdown `<select id="heatmapMetric">` ditambahkan di atas tabel; legenda diberi `id="heatmapLegend"` agar dapat diperbarui oleh JS.

### Iterasi 5 (bug fixes, agent lebih cerdas, peringatan dini)

**A. Bug Fixes**
- **A1** What-if 0%: Sesudah = Sebelum secara eksak (baseline tidak dimodifikasi oleh regresi); |Δ| < 0,05 ditampilkan sebagai "Tidak ada perubahan".
- **A2** Diagnosis Keuangan: agent mengenali pola musiman dan memberikan penjelasan + rekomendasi spesifik (tutup buku Maret/Desember) alih-alih hanya menyebutkan "risiko".
- **A3** Heatmap trend arrow: diganti dari first-vs-last menjadi slope regresi linear; threshold ±0,5 poin/bulan = stabil; Keuangan menampilkan → (musiman).
- **A4** Fallback agent: tanda kutip dihapus dari kata "bantuan" di semua pesan agent.
- **A5** Mobile: panel agent tertutup by default; FAB hanya membuka (bukan toggle); tombol ✕ menutup; tour menutup panel sebelum menyorot bagian lain.
- **A6** Compare 1 desimal; kesimpulan plain language tanpa "selisih ternormalisasi"; KPI cuti pakai subtitle "dari jatah cuti s.d. bulan ini".

**B. Agent Lebih Cerdas**
- **B1** Greeting: "halo", "hai", "terima kasih" → balasan ramah + 3 pertanyaan contoh.
- **B2** Metrik tunggal: "Berapa lembur Sales di bulan Juni?" → nilai + vs rata-rata perusahaan + vs bulan lalu.
- **B3** Bandingkan via chat: "Bandingkan Sales dan HR" → 3 perbedaan terbesar + hint ke panel Compare.
- **B4** What-if via chat: "Kalau lembur Sales dikurangi 20%, skornya jadi berapa?" → before/after + disclaimer.
- **B5** 2 chip baru: "Lembur Sales Juni" dan "Bandingkan Sales & HR".

**C. Peringatan Dini**
- **C1** `calcEarlyWarnings()` di analytics.js: regresi linear 6 bulan terakhir, proyeksi 3 bulan ke depan.
- **C2** Divisi mendapat peringatan jika Sehat/Waspada + proyeksi melewati threshold + tren bukan musiman.
- **C3** Badge `⚠ Diperkirakan masuk Waspada/Risiko dalam ±N bulan` di kartu divisi; baris "Peringatan Dini" di tabel burnout.
- **C4** Agent menjawab "Divisi mana yang perlu diwaspadai?" dan insight otomatis menyertakan peringatan jika ada.
- **C5** Jika tidak ada peringatan: "Tidak ada peringatan dini untuk periode ini".

**D. Threshold Bands di Grafik Tren**
- Plugin Chart.js inline `thresholdBandsPlugin` menggambar garis putus-putus merah (Risiko=50) dan hijau (Sehat=70) di line chart dengan label kecil di kanan; membaca warna dari CSS custom properties (mendukung dark mode).

---

## Teknologi

- **Frontend:** HTML5, CSS3, JavaScript (Vanilla — tanpa framework)  
- **Grafik:** [Chart.js 4.4](https://www.chartjs.org/) via CDN  
- **AI Agent:** Rule-based engine (JavaScript native)  
- **Development:** IBM Bob (AI coding agent)  
- **Hosting:** GitHub Pages

---

## Privasi

- Dataset yang digunakan adalah **data sintetis**, bukan data karyawan asli.  
- **Tidak ada data individu** yang ditampilkan di antarmuka.  
- Semua hasil ditampilkan **agregat per divisi**.

---

## GitHub Pages

🔗 https\://\<username\>.github.io/\<repo-name\>/pulsehr/  
*(perbarui URL setelah mengaktifkan GitHub Pages di Settings → Pages)*

---

*Capstone Project · Hacktiv8 × IBM · 2025*