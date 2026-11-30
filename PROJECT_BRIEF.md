# PROJECT BRIEF — PulseHR

> AI Agent untuk Analisis Wellbeing dan Work-Life Balance Karyawan
> Capstone Project — Hacktiv8 "Data – AI Agent for Data Analysis" (dibangun dengan IBM Bob)

---

## 1. Ringkasan Project

PulseHR adalah dashboard analitik berbasis AI agent yang membantu tim HR dan manajemen memantau kesejahteraan (*wellbeing*) dan keseimbangan kerja-hidup (*work-life balance*) karyawan. Sumber datanya adalah data operasional HR: jam kerja, lembur, kerja di akhir pekan, pemakaian cuti, dan hasil *pulse survey* bulanan.

PulseHR menghitung **Wellbeing Score** per divisi, mendeteksi divisi yang berisiko *burnout*, dan menampilkan tren bulanannya dalam dashboard interaktif. Pengguna juga bisa bertanya langsung ke AI agent dengan bahasa natural (misalnya *"Divisi mana yang work-life balance-nya paling buruk kuartal ini?"*). Agent menjawab dengan angka, penjelasan, dan rekomendasi kebijakan.

Seluruh data ditampilkan secara **agregat per divisi** dan memakai **data sintetis**, sehingga privasi karyawan tetap terjaga.

## 2. Problem Statement

Banyak perusahaan sudah punya data yang bisa menunjukkan kondisi kesejahteraan karyawan, seperti absensi, lembur, cuti, dan survei kepuasan. Masalahnya, data ini biasanya tersebar di beberapa file terpisah dan jarang dianalisis secara terpadu. Akibatnya:

1. **Tanda-tanda burnout terlambat terdeteksi.** HR baru menyadari masalah setelah produktivitas turun, karyawan sering sakit, atau mengajukan resign.
2. **Analisis memakan waktu dan butuh keahlian data.** Tidak semua tim HR punya analis data.
3. **Keputusan kebijakan kurang berbasis data.** Program wellness sering dibuat berdasarkan asumsi, bukan bukti.

## 3. Tujuan

- Menyatukan data beban kerja dan survei karyawan menjadi satu indikator yang mudah dipahami (Wellbeing Score).
- Mendeteksi divisi berisiko burnout lebih awal, lengkap dengan alasan yang bisa dijelaskan.
- Membuat HR bisa menganalisis data **tanpa kemampuan teknis**, cukup dengan bertanya ke AI agent.
- Membantu manajemen mensimulasikan dampak kebijakan sebelum diterapkan.

## 4. Target Users

| User | Kebutuhan utama |
|---|---|
| **HR Manager / HR Business Partner** (utama) | Memantau wellbeing semua divisi, merancang program dan kebijakan |
| **Kepala Divisi / Manajer Lini** | Melihat kondisi timnya, mengatur ulang beban kerja |
| **Manajemen Puncak (C-Level)** | Ringkasan cepat untuk keputusan strategis SDM |

## 5. Ruang Lingkup

**Termasuk (in scope):**
- Dataset sintetis bawaan + upload CSV dengan format yang sama
- KPI ringkasan, Wellbeing Score per divisi, grafik tren dan korelasi
- Deteksi risiko burnout per divisi beserta alasannya
- AI agent chat berbasis aturan (rule-based) yang menganalisis data secara langsung
- Filter divisi dan rentang bulan
- Simulasi kebijakan "What-if"

**Tidak termasuk (pengembangan selanjutnya):**
- Login/akun pengguna dan database server
- Integrasi LLM sungguhan (mis. watsonx.ai) untuk agent yang lebih fleksibel
- Integrasi dengan sistem HR asli (absensi, payroll)
- Tampilan data per individu (**sengaja tidak dibuat** demi privasi)

## 6. Prinsip Etika & Privasi

- Data yang dipakai adalah **data sintetis**, bukan data karyawan asli.
- ID karyawan dianonimkan (`EMP001`, dst.) dan **tidak pernah ditampilkan** di antarmuka.
- Semua hasil ditampilkan **agregat per divisi**. Kelompok dengan < 5 orang tidak ditampilkan rinciannya.
- Tujuan alat ini adalah **mendukung kesejahteraan karyawan**, bukan mengawasi atau menilai individu.

## 7. Teknologi

- **Frontend:** HTML, CSS, dan JavaScript murni (tanpa framework)
- **Grafik:** Chart.js (CDN)
- **AI Agent:** mesin rule-based di JavaScript (deteksi intent → hitung dari data → susun jawaban)
- **Development tool:** IBM Bob (AI coding agent)
- **Publikasi:** GitHub (repo public) + GitHub Pages

## 8. Alur Pengerjaan dengan IBM Bob

1. Setup: login trial IBM Bob, buka folder `pulsehr/` (screenshot sebagai bukti eksplorasi)
2. Prompt 1: generate dataset sintetis
3. Prompt 2: bangun dashboard (prompt 3 layer)
4. Prompt 3: tambahkan panel AI agent
5. Iterasi prompt: perbaikan bug dan penyempurnaan (dicatat untuk laporan)
6. Pengujian agent dengan daftar pertanyaan uji (screenshot playground)
7. Push ke GitHub + aktifkan GitHub Pages

## 9. Deliverables (untuk form submit)

- [ ] Project Overview (judul, ringkasan, problem statement, target users)
- [ ] Prompt Architecture (prompt layering + iterasi prompt)
- [ ] Screenshot prompt di IBM Bob
- [ ] Screenshot playground / hasil pengujian AI agent
- [ ] Link project (GitHub, akses public)
- [ ] Bukti eksplorasi IBM Bob (email login trial + screenshot layar utama)

Lihat **PRODUCT_BRIEF.md** untuk spesifikasi fitur, struktur data, dan rumus perhitungan.
