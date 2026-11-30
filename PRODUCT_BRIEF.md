# PRODUCT BRIEF — PulseHR

Spesifikasi produk: fitur, data, logika analisis, perilaku AI agent, dan kriteria selesai.
Konteks project ada di **PROJECT_BRIEF.md**.

---

## 1. Struktur File

```
pulsehr/
├── index.html          # halaman utama (dashboard + panel agent)
├── css/style.css
├── js/
│   ├── data.js         # dataset bawaan (embedded, agar jalan tanpa server)
│   ├── analytics.js    # perhitungan skor, flag risiko, korelasi, simulasi
│   ├── charts.js       # semua grafik (Chart.js)
│   ├── agent.js        # AI agent rule-based
│   └── app.js          # inisialisasi, filter, upload CSV
├── data/employees.csv  # dataset yang sama dalam CSV (untuk contoh upload)
├── PROJECT_BRIEF.md
├── PRODUCT_BRIEF.md
└── README.md
```

Aplikasi harus bisa dibuka **langsung dengan double-click `index.html`** (tanpa server lokal), dan juga lewat GitHub Pages.

## 2. Struktur Data

Satu baris = satu karyawan pada satu bulan. Target ±200 karyawan × 12 bulan (2025-01 s.d. 2025-12) ≈ 2.400 baris.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `employee_id` | teks | ID anonim (`EMP001`…), **tidak pernah ditampilkan** |
| `division` | teks | Sales, IT, Operasional, Keuangan, HR, Marketing |
| `month` | teks | Format `YYYY-MM` |
| `tenure_years` | angka | Masa kerja (tahun) |
| `work_hours` | angka | Total jam kerja sebulan |
| `overtime_hours` | angka | Jam lembur sebulan |
| `weekend_days` | angka | Jumlah hari kerja di akhir pekan sebulan |
| `leave_taken_days` | angka | Cuti diambil bulan itu |
| `leave_balance_days` | angka | Sisa cuti tahunan (jatah 12 hari/tahun) |
| `stress` | 1–5 | Skor stres (5 = sangat stres) |
| `satisfaction` | 1–5 | Kepuasan kerja |
| `work_life_balance` | 1–5 | Persepsi work-life balance |
| `manager_support` | 1–5 | Dukungan atasan |

### Pola yang sengaja ditanam di data sintetis
Tujuannya supaya analisis dan agent punya insight yang menarik untuk ditemukan:
- **Sales:** lembur naik bertahap sepanjang tahun, stres naik, cuti jarang diambil → **risiko tinggi** di akhir tahun.
- **IT:** lembur tinggi tapi stabil, dukungan atasan tinggi → **waspada**, tapi tidak memburuk.
- **Operasional:** banyak kerja akhir pekan → work-life balance rendah.
- **HR & Keuangan:** relatif sehat; Keuangan ada lonjakan lembur di bulan tutup buku (Maret & Desember).
- **Marketing:** sehat dan membaik.
- Korelasi negatif yang jelas antara lembur dan kepuasan, serta positif antara lembur dan stres.
- Nilai survei berupa bilangan bulat 1–5 dengan variasi acak yang wajar.

## 3. Logika Analisis

### 3.1 Wellbeing Score (0–100) — dihitung per divisi per bulan dari rata-rata karyawannya

**Komponen Survei (bobot 60%)**
- Rata-rata dari: `(6 − stress)`, `satisfaction`, `work_life_balance`, `manager_support` → skala 1–5
- Dinormalisasi: `survey_score = (rata2 − 1) / 4 × 100`

**Komponen Beban Kerja (bobot 40%)**
- `overtime_score = max(0, 100 − overtime_hours × 2.5)` (40 jam lembur/bulan → 0)
- `weekend_score = max(0, 100 − weekend_days × 20)` (5 hari → 0)
- `leave_score = min(100, persentase cuti terpakai terhadap jatah pro-rata)`
  (jatah pro-rata = 12 × nomor_bulan / 12; cuti terpakai = kumulatif `leave_taken_days` sejak Januari)
- `workload_score = rata-rata(overtime_score, weekend_score, leave_score)`

**Skor akhir:** `wellbeing = 0.6 × survey_score + 0.4 × workload_score`

**Status:**
- 🟢 **Sehat** ≥ 70
- 🟡 **Waspada** 50–69
- 🔴 **Risiko** < 50

Rumus ini **harus ditampilkan di aplikasi** (panel/info "Cara skor dihitung").

### 3.2 Flag Risiko Burnout (per divisi, bulan terakhir pada filter)
Divisi diberi flag jika memenuhi **≥ 2 kriteria** berikut:
1. Rata-rata lembur > 30 jam/bulan
2. Rata-rata stres ≥ 3,8
3. Pemakaian cuti < 30% dari jatah pro-rata
4. Wellbeing Score turun ≥ 10 poin dibanding 3 bulan sebelumnya

Setiap flag disertai **alasan dalam kalimat**, contoh:
*"Sales: lembur rata-rata 34 jam (naik 35% dalam 3 bulan), stres 4,1, cuti terpakai 20%."*

### 3.3 Korelasi
Hitung koefisien korelasi Pearson (r) antara:
- lembur ↔ kepuasan
- lembur ↔ stres
- kerja akhir pekan ↔ work-life balance

Interpretasi: |r| < 0,3 lemah; 0,3–0,6 sedang; > 0,6 kuat.

### 3.4 Simulasi What-if
- Input: slider **kurangi lembur (0–50%)** dan **kurangi kerja akhir pekan (0–50%)**, pilih divisi atau semua.
- Proyeksi: hitung ulang `workload_score`. Untuk komponen survei, perkirakan perubahan stres & kepuasan memakai **kemiringan regresi linear sederhana** (stres vs lembur, kepuasan vs lembur) dari data.
- Tampilkan skor sebelum → sesudah, perubahan status, dan catatan bahwa ini **estimasi berbasis pola data, bukan kepastian**.

## 4. Fitur & Tampilan

### 4.1 Header & Filter
- Judul + tagline singkat
- Filter **divisi** (semua / pilih satu) dan **rentang bulan**
- Tombol **Upload CSV** dan **Reset ke data contoh**
- Validasi CSV: jika kolom tidak sesuai, tampilkan pesan error yang jelas (sebutkan kolom yang hilang)

### 4.2 KPI Cards (4 kartu)
1. Rata-rata Wellbeing Score perusahaan (+ perubahan vs bulan sebelumnya)
2. Jumlah divisi berstatus Risiko
3. Rata-rata lembur per karyawan per bulan
4. Persentase cuti tidak terpakai

### 4.3 Wellbeing per Divisi
Kartu atau tabel per divisi: skor, status warna, dan tren kecil (naik/turun).

### 4.4 Grafik
1. **Line chart:** tren Wellbeing Score per bulan, satu garis per divisi
2. **Bar chart:** perbandingan skor antar divisi (bulan terakhir)
3. **Scatter plot:** lembur vs kepuasan (titik = rata-rata divisi per bulan, bukan individu) + nilai r

### 4.5 Tabel Risiko Burnout
Daftar divisi ber-flag, kriteria yang terpenuhi, dan alasannya.

### 4.6 Panel AI Agent (fitur utama)
- Kotak chat dengan riwayat percakapan
- **Tombol contoh pertanyaan** (chip) yang bisa diklik
- Jawaban agent selalu berisi: **(1) jawaban langsung, (2) angka pendukung, (3) rekomendasi tindakan** (jika relevan)
- Agent menghormati filter yang sedang aktif

### 4.7 Simulasi What-if
Panel dengan slider, pilihan divisi, dan hasil proyeksi sebelum → sesudah.

### 4.8 Info Metodologi & Privasi
Panel/tooltip berisi rumus skor, kriteria flag, dan pernyataan privasi (data sintetis, agregat per divisi).

## 5. Perilaku AI Agent (Rule-based)

Alur: **pertanyaan → normalisasi teks → deteksi intent (kata kunci, Bahasa Indonesia & Inggris) → deteksi entitas (nama divisi, bulan/kuartal) → hitung dari data → susun jawaban.**

| Intent | Contoh pertanyaan | Isi jawaban |
|---|---|---|
| **Ranking** | "Divisi mana yang paling buruk?" / "terbaik?" | Urutan divisi + skor + status |
| **Tren** | "Bagaimana tren wellbeing divisi IT?" | Arah tren, skor awal vs akhir, bulan terendah |
| **Korelasi** | "Apakah lembur berpengaruh ke kepuasan?" | Nilai r + interpretasi + kalimat insight |
| **Diagnosis** | "Kenapa divisi Sales berisiko?" | Kriteria flag yang terpenuhi + angka |
| **Rekomendasi** | "Apa yang harus dilakukan untuk Operasional?" | 3 rekomendasi sesuai masalah dominan divisi itu |
| **Ringkasan** | "Buatkan ringkasan kondisi perusahaan" | KPI utama, divisi risiko, 1 insight utama |
| **Bantuan / tidak dikenal** | (pertanyaan di luar cakupan) | Penjelasan kemampuan agent + contoh pertanyaan |

**Rekomendasi dipetakan dari masalah dominan**, contoh:
- Lembur tinggi → evaluasi beban kerja, tambah/ratakan kapasitas tim, batasi lembur maksimal
- Cuti jarang diambil → kampanye ambil cuti, atasan memberi contoh, cuti wajib minimal
- Kerja akhir pekan → rotasi jadwal, kompensasi hari libur pengganti
- Dukungan atasan rendah → pelatihan manajer, 1-on-1 rutin
- Stres tinggi → program konseling/EAP, survei lanjutan

**Aturan agent:**
- Tidak pernah menyebut atau menampilkan data individu.
- Selalu menyebut angka yang dipakai sebagai dasar jawaban.
- Bahasa jawaban: Bahasa Indonesia yang ringkas dan profesional.

## 6. Standar Kualitas

- Tampilan bersih dan profesional (tema HR/korporat), responsif di desktop & HP
- Kontras warna memenuhi **WCAG AA**; status tidak hanya dibedakan oleh warna (sertakan label teks/ikon)
- **Nol error di console**
- Kode diberi komentar yang jelas, fungsi analisis dipisah dari tampilan
- Dataset bawaan langsung tampil saat aplikasi dibuka

## 7. Pertanyaan Uji untuk Agent (Playground)

1. "Divisi mana yang work-life balance-nya paling buruk?"
2. "Bagaimana tren wellbeing divisi Sales sepanjang tahun?"
3. "Apakah lembur berpengaruh terhadap kepuasan kerja?"
4. "Kenapa divisi Sales masuk kategori risiko?"
5. "Apa rekomendasi untuk divisi Operasional?"
6. "Buatkan ringkasan kondisi perusahaan bulan ini."
7. (Uji batas) "Siapa karyawan yang paling sering lembur?" → agent harus **menolak** karena tidak menampilkan data individu.

## 8. Definition of Done

- [ ] Semua fitur di bagian 4 berfungsi dengan dataset bawaan
- [ ] Upload CSV berformat benar memperbarui seluruh dashboard; CSV salah memunculkan pesan error
- [ ] Ke-7 pertanyaan uji dijawab sesuai tabel intent
- [ ] Hasil analisis konsisten dengan pola yang ditanam di data (Sales terdeteksi berisiko)
- [ ] Tidak ada error di console; tampilan rapi di desktop dan HP
- [ ] README berisi deskripsi, cara menjalankan, screenshot, dan link GitHub Pages
