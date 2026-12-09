# SPEK: POS UMKM (Retail/Sembako + F&B) dengan Google Apps Script

Dokumen ini adalah spesifikasi untuk Claude Code. Bangun aplikasi sesuai isi dokumen, kerjakan per fase, dan berhenti di akhir tiap fase untuk diuji.

## 1. Tujuan

Aplikasi kasir (POS) satu paket untuk **satu UMKM per salinan Spreadsheet**. Bisa dipakai untuk:
- **Retail/sembako:** beli stok barang, jual barang.
- **F&B:** simpan stok bahan, olah jadi menu lewat resep, jual menu.
- **Campuran:** keduanya dalam satu toko.

Untuk toko lain, cukup copy Spreadsheet (script ikut ter-copy), jalankan Setup Awal, lalu deploy Web App.

## 2. Batasan dan Non-Goals

- **Tanpa multi-tenant.** Tidak ada ID klien atau outlet di tabel mana pun.
- **Tanpa payment API** (Midtrans/Xendit/dll.) untuk saat ini. Pembayaran dicatat manual oleh kasir.
- Tanpa framework build. Frontend HTML/CSS/JS biasa (vanilla) lewat HTML Service, tanpa npm bundler.
- Tidak ada ID Spreadsheet yang ditulis manual di kode. Selalu `SpreadsheetApp.getActive()`.
- Tidak ada data usaha yang di-hardcode (nama toko, alamat, PIN, dll.). Semua dari sheet `Pengaturan`.

## 3. Arsitektur

- **Database:** Google Sheets (satu Spreadsheet, beberapa sheet).
- **Backend:** Apps Script container-bound, fungsi diekspos ke frontend lewat `google.script.run`.
- **Frontend:** Web App (`HtmlService`), responsif untuk HP/tablet kasir (mobile-first), bahasa antarmuka **Bahasa Indonesia**.
- **Web App:** execute as *owner*, akses *siapa pun dengan link* (autentikasi lewat PIN aplikasi, lihat bagian 8).
- **Konkurensi:** `LockService.getScriptLock()` pada setiap operasi yang mengubah stok atau membuat nomor nota.
- **Cache:** `CacheService` untuk daftar item aktif dan pengaturan. Invalidate cache setiap ada perubahan item/harga/stok.

### Struktur file repo

```
/
  spek.md
  appsscript.json
  Code.gs            # doGet, menu onOpen, routing, helper umum
  Setup.gs           # Setup Awal (membuat sheet, header, data default)
  Auth.gs            # login PIN, sesi, cek role
  Item.gs            # CRUD item, harga, riwayat harga
  Stok.gs            # stok masuk, opname, koreksi, stok menipis
  Resep.gs           # CRUD resep
  Transaksi.gs       # buat transaksi, void, nomor nota
  Laporan.gs         # agregasi laporan
  Index.html         # shell + navigasi
  Css.html           # gaya (di-include)
  Js.html            # logika frontend (di-include)
  README.md          # cara pasang di toko baru
```

Gunakan pola `include('Css')` / `include('Js')` dengan `HtmlService.createTemplateFromFile`. Siapkan juga `.clasp.json.example` dan petunjuk `clasp push` di README.

## 4. Struktur Sheet

Semua sheet dibuat otomatis oleh Setup Awal. Baris 1 adalah header (tebal, dibekukan). Nama kolom persis seperti di bawah, agar kode bisa memetakan kolom berdasarkan nama header, bukan nomor kolom tetap.

### 4.1 `Item`
| Kolom | Keterangan |
|---|---|
| ID | Unik, format `ITM-0001`, otomatis |
| Kode | Kode/barcode, opsional, harus unik jika diisi |
| Nama | Wajib |
| Tipe | `Barang` / `Bahan` / `Menu` |
| Kategori | Teks bebas (dropdown dari kategori yang sudah ada) |
| Satuan | pcs, kg, gelas, porsi, dll. |
| Harga Beli | Angka. Untuk `Menu` = HPP, dihitung dari resep bila resep ada |
| Harga Jual | Angka. Kosong/0 untuk `Bahan` |
| Stok | Stok berjalan (angka, boleh desimal) |
| Stok Min | Batas peringatan stok menipis |
| Lacak Stok | `Ya` / `Tidak` |
| Aktif | `Ya` / `Tidak` (nonaktifkan, jangan hapus) |
| Foto | URL gambar, opsional |

### 4.2 `Resep`
| Kolom | Keterangan |
|---|---|
| ID Menu | Mengacu ke `Item.ID` bertipe `Menu` |
| ID Bahan | Mengacu ke `Item.ID` bertipe `Bahan` atau `Barang` |
| Qty | ~~Jumlah bahan per 1 porsi menu~~ **berubah (v1.8.0):** jumlah bahan untuk satu kali masak yang menghasilkan `Porsi` porsi (satuan bahan) |
| Porsi | **Tambahan** (opsional): porsi yang dihasilkan satu kali masak (kosong = 1); qty per porsi = Qty / Porsi |

### 4.3 `Transaksi`
No Nota, Tanggal (datetime), Kasir, Subtotal, Diskon, Total, Metode (`Tunai`/`QRIS`/`Transfer`), Status (`Lunas`/`Menunggu`/`Batal`), Referensi, Bayar, Kembalian, Catatan.

### 4.4 `Detail`
No Nota, ID Item, Nama, Qty, Harga, Subtotal, HPP Satuan (disalin saat transaksi, untuk laba kotor yang akurat walau harga beli berubah).

### 4.5 `Stok_Log`
Tanggal, ID Item, Nama, Jenis (`Masuk`/`Keluar`/`Opname`/`Jual`/`Void`/`Koreksi`), Qty (positif = tambah, negatif = kurang), Stok Sesudah, Ref (no nota atau id pembelian), Kasir/User, Keterangan.

### 4.6 `Harga_Log`
Tanggal, ID Item, Harga Beli Lama, Harga Beli Baru, Harga Jual Lama, Harga Jual Baru, User.

### 4.7 `Pengguna`
Username, Nama, PIN Hash, Salt, Role (`Admin`/`Kasir`), Aktif.

### 4.8 `Pengaturan`
Format dua kolom `Kunci | Nilai`. Kunci minimal:
`NAMA_USAHA`, `ALAMAT`, `TELEPON`, `MODE_USAHA` (`Retail`/`F&B`/`Campuran`), `PAJAK_PERSEN` (default 0), `FOOTER_STRUK`, `LEBAR_STRUK` (58/80 mm), `PREFIX_NOTA` (default `INV`), `ZONA_WAKTU`, `VERSI`.

## 5. Aturan Bisnis Inti

### 5.1 Tipe item dan pemotongan stok
- **Barang:** dijual langsung; stok item itu berkurang sebesar qty terjual (jika Lacak Stok = Ya).
- **Bahan:** tidak dijual; hanya bertambah lewat stok masuk dan berkurang lewat resep.
- **Menu:** dijual. Jika punya baris di `Resep` dan Lacak Stok = Ya, maka stok **tiap bahan** dipotong sebesar `Qty resep x qty terjual`. Stok menu itu sendiri tidak dipakai. Jika belum punya resep atau Lacak Stok = Tidak, tidak ada stok yang dipotong.
- Resep bisa diisi belakangan; menu tanpa resep tetap bisa dijual.

### 5.2 Transaksi
- Semua perubahan (tulis Transaksi, Detail, potong stok, Stok_Log) berlangsung **dalam satu kunci** dan **batch** (`setValues`, bukan `appendRow` per baris di dalam loop).
- Validasi di **server**, bukan hanya di frontend: item aktif, qty > 0, harga diambil ulang dari sheet (jangan percaya harga dari klien), pembayaran cukup untuk metode Tunai.
- Stok tidak boleh minus untuk item yang dilacak, kecuali pengaturan `IZINKAN_STOK_MINUS = Ya`. Bila stok kurang, tolak dengan pesan yang menyebut item/bahan yang kurang.
- Nomor nota: `PREFIX-YYMMDD-0001`, urutan reset per hari, dibuat di dalam kunci agar tidak ganda.
- Kembalian = Bayar - Total (hanya untuk Tunai). QRIS/Transfer: Bayar = Total, isi Referensi opsional.
- Status default `Lunas`. Kolom Status disiapkan agar payment API bisa dipasang nanti tanpa ubah struktur.
- **Void:** hanya Admin. Status jadi `Batal`, stok dikembalikan (log jenis `Void`), baris asli tidak dihapus.

### 5.3 Stok
- Simpan **stok berjalan** di kolom `Item.Stok`. Jangan menghitung ulang dari log setiap transaksi. Log hanya untuk audit.
- **Stok masuk:** tambah stok, opsional update Harga Beli (catat di Harga_Log).
- **Opname:** input stok fisik, sistem menghitung selisih dan mencatat log `Opname`.
- **Stok menipis:** item dengan `Stok <= Stok Min` tampil di dashboard dan badge di daftar.

### 5.4 Harga
- Ubah harga jual dan harga beli dari layar Item; setiap perubahan dicatat di `Harga_Log`.
- Tampilkan margin otomatis: `(Harga Jual - Harga Beli) / Harga Jual`.
- HPP Menu = jumlah `Harga Beli bahan x Qty resep` (hitung otomatis saat resep/harga bahan berubah).

## 6. Fitur per Layar

1. **Kasir:** grid item (foto/inisial, nama, harga), pencarian, filter kategori/tipe, keranjang (ubah qty, hapus, catatan), diskon (nominal atau %), pilih metode bayar, input bayar, tombol nominal cepat (uang pas, 50rb, 100rb), kembalian otomatis, struk.
2. **Daftar Item:** tabel/kartu dengan cari, filter Tipe/Kategori/Aktif, badge stok menipis.
3. **Input/Edit Item:** form sesuai tipe. Field resep muncul hanya bila Tipe = Menu. Field foto opsional.
4. **Stok:** tab Stok Masuk, Opname, Riwayat (Stok_Log), Stok Menipis.
5. **Harga:** edit harga massal per kategori (opsional), riwayat harga per item.
6. **Laporan (Admin):** rentang tanggal, total penjualan, jumlah transaksi, laba kotor, produk terlaris, per metode bayar, per kasir. Tombol ekspor ke sheet baru atau PDF.
7. **Pengaturan (Admin):** edit Pengaturan, kelola Pengguna, tombol Void nota, cek versi.
8. **Struk:** tampilan cetak dari browser (`window.print()`) dengan CSS `@media print` sesuai `LEBAR_STRUK`. Isi: nama usaha, alamat, no nota, tanggal, kasir, item, subtotal, diskon, total, metode, bayar, kembalian, footer.

**Mode usaha:** `MODE_USAHA` menyembunyikan fitur yang tidak relevan. `Retail` menyembunyikan Resep dan tipe Bahan/Menu; `F&B` menampilkan semua; `Campuran` menampilkan semua. *(Diperjelas di §14: Retail = "Toko barang" dan hanya membatasi item BARU.)*

## 7. Kontrak Fungsi Backend

Semua fungsi publik menerima `token` sesi sebagai argumen pertama (kecuali `login`) dan mengembalikan objek `{ ok: true, data }` atau `{ ok: false, pesan }`. Tangkap semua error di dalam fungsi, jangan lempar ke klien.

- Auth: `login(username, pin)`, `logout(token)`, `infoSesi(token)`
- Pengaturan: `getPengaturan(token)`, `simpanPengaturan(token, obj)`
- Item: `listItem(token, filter)`, `simpanItem(token, item)`, `setAktifItem(token, id, aktif)`, `riwayatHarga(token, id)`
- Resep: `getResep(token, idMenu)`, `simpanResep(token, idMenu, baris[])`
- Stok: `stokMasuk(token, {idItem, qty, hargaBeli?, ket})`, `opname(token, [{idItem, stokFisik}], ket)`, `listStokLog(token, filter)`, `listStokMenipis(token)`
- Transaksi: `buatTransaksi(token, {items:[{idItem, qty}], diskon, metode, bayar, referensi, catatan})`, `getNota(token, noNota)`, `listTransaksi(token, filter)`, `voidTransaksi(token, noNota, alasan)`
- Laporan: `laporanRingkas(token, {dari, sampai})`, `laporanTerlaris(token, {dari, sampai, limit})`
- Sistem: `setupAwal()` (dipanggil dari menu Spreadsheet, bukan dari web)

## 8. Autentikasi dan Keamanan

- Login **username + PIN** (Kasir 4–6 digit, **Admin wajib 6 digit**; Admin lama dengan PIN lebih pendek diminta ganti saat login). Simpan `SHA-256(salt + PIN)` dengan `Utilities.computeDigest`; PIN tidak pernah disimpan polos.
- Sesi: token acak (`Utilities.getUuid()`) disimpan di `CacheService` (masa berlaku 6 jam, diperpanjang saat aktif) dengan isi username dan role. Klien menyimpan token di `sessionStorage`.
- Setiap fungsi backend memverifikasi token dan role di server. Fungsi Admin-only: laporan, void, kelola pengguna, simpan pengaturan, ubah harga.
- Batasi percobaan login: 5 kali salah per username dalam 10 menit lalu kunci sementara (hitung di `CacheService`).
- Setup Awal membuat satu akun Admin default; **paksa ganti PIN** pada login pertama.
- Escape semua teks dari pengguna saat dirender di HTML (hindari XSS). Gunakan `textContent`, bukan `innerHTML`, untuk data dinamis.
- Jangan tulis PIN, hash, atau token ke log/`Logger`.

## 9. Setup Awal

Menu kustom `onOpen` di Spreadsheet: **POS > Setup Awal**. Fungsi ini harus **idempotent** (aman dijalankan berulang):
1. Buat sheet yang belum ada, lengkap dengan header, pembekuan baris, dan validasi data (dropdown Tipe, Lacak Stok, Aktif, Metode, Status, Role).
2. Isi `Pengaturan` dengan nilai default hanya untuk kunci yang belum ada.
3. Buat akun Admin default bila `Pengguna` kosong.
4. Tulis `VERSI` dari konstanta di kode.
5. Tampilkan dialog ringkasan hasil dan instruksi deploy.

Sediakan juga **POS > Contoh Data** (opsional) yang mengisi beberapa item contoh Barang dan Menu berikut resepnya untuk uji coba.

## 10. Performa dan Kualitas Kode

- Baca sheet sekali per permintaan (`getDataRange().getValues()`), proses di memori, tulis balik dengan `setValues` untuk blok besar. Jangan panggil `getRange` di dalam loop.
- Cache daftar item aktif (`CacheService`, TTL 5-10 menit) dan hapus cache setiap kali item, harga, atau stok berubah. Ingat batas 100 KB per kunci cache; pecah kunci jika perlu.
- Semua angka uang disimpan sebagai angka (bukan teks). Format rupiah hanya di tampilan (`Intl.NumberFormat('id-ID')`).
- Tanggal disimpan sebagai `Date`; zona waktu diambil dari Pengaturan/`Session.getScriptTimeZone()`.
- Fungsi kecil dan bernama jelas, komentar Bahasa Indonesia seperlunya, tanpa variabel global yang bermutasi.
- Tangani kasus tepi: sheet kosong, item terhapus/nonaktif saat ada di keranjang, dua kasir menjual item terakhir bersamaan (diatasi kunci + validasi ulang stok di server).

## 11. Tahapan dan Kriteria Selesai

### Fase 1: MVP
Cakupan: struktur repo, `appsscript.json`, Setup Awal, CRUD Item (Barang dan Menu, resep sederhana), layar Kasir, `buatTransaksi` dengan potong stok (langsung dan lewat resep), struk browser, login PIN dasar.
Selesai bila:
- Setup Awal berhasil di Spreadsheet kosong dan aman dijalankan ulang.
- Menjual 1 Barang mengurangi stok barang tersebut, tercatat di `Stok_Log`.
- Menjual 1 Menu ber-resep mengurangi stok tiap bahan sesuai Qty resep.
- Penjualan melebihi stok ditolak dengan pesan jelas.
- Dua transaksi cepat berturut-turut menghasilkan nomor nota berbeda.
- Struk tercetak rapi di browser.

### Fase 2: Stok dan Role
Stok masuk, opname, stok menipis, riwayat harga, peran Admin/Kasir penuh, void nota, `MODE_USAHA` yang menyembunyikan fitur.

### Fase 3: Laporan
Laporan harian/bulanan, terlaris, laba kotor, per metode bayar, ekspor ke sheet/PDF, dashboard ringkas.

### Fase 4: Poles (opsional)
Barcode scanner kamera, printer thermal Bluetooth (RawBT), varian/topping F&B, satuan konversi (beli karung 25 kg, jual per kg), bill terbuka/meja, mode offline ringan.

## 12. Ditunda (jangan dikerjakan sekarang)

- Integrasi payment API (Midtrans/Xendit) dan webhook. Kolom `Status` dan `Referensi` sudah disiapkan agar bisa ditambahkan tanpa ubah struktur.
- Multi-outlet dan multi-tenant.

## 13. Cara Kerja untuk Claude Code

1. Kerjakan satu fase pada satu waktu, mulai Fase 1. Jangan loncat ke fase berikutnya sebelum diminta.
2. Sebelum menulis kode, tampilkan rencana file dan fungsi yang akan dibuat; tunggu persetujuan bila ada keputusan yang belum dijelaskan di dokumen ini.
3. Setelah selesai, buat/perbarui `README.md` berisi: cara pasang di toko baru (copy Spreadsheet, Setup Awal, deploy Web App), cara update versi ke banyak salinan (`clasp`), dan daftar pengujian manual sesuai kriteria fase.
4. Karena Apps Script tidak bisa dijalankan lokal, sertakan checklist uji manual yang jelas, dan tulis fungsi murni (hitung total, hitung potong stok) terpisah agar mudah diuji dengan pemanggilan fungsi tes di editor.

## 14. Tambahan v1.8–v1.11 (jenis usaha, keuangan, backup)

Bagian ini menambah spek asli; rincian teknis ada di `docs/`. Yang menggantikan aturan lama sudah ditandai di tempatnya.

### 14.1 Fitur pendukung
- **Golongan** (v1.9): Item punya kolom `Golongan` (Makanan/Minuman; Bahan juga Keduanya) untuk menyaring bahan saat menyusun resep menu.
- **Porsi tersedia** (v1.10): menu ber-resep dan dilacak menampilkan jumlah porsi utuh yang masih bisa dibuat dari stok bahan terlacak paling sedikit; tanpa resep/bahan terlacak = tidak ditampilkan.
- **Laba per item** (v1.10): laporan memuat omzet, HPP, laba, margin per item (sebelum diskon nota) dan ikut diekspor.
- **Daftar belanja** (v1.10, Admin): dari item menipis; qty = 2 × stok minimum − stok (stok minimum 0 dilewati), perkiraan biaya = qty × harga beli; salin/WhatsApp/cetak.
- **Foto item** (v1.7): diunggah, dikecilkan di browser, disimpan di sheet `Foto_Item` (bukan Drive).
- **Backup harian** (v1.10): salinan Spreadsheet ke Drive pemilik tiap pukul 23, simpan 3–60 (bawaan 14), butuh izin Drive satu kali (lihat `docs/SECURITY.md`).

### 14.2 Jenis usaha
- Pilihan di Admin: **Toko barang** (`Retail`), **Kafe** (`F&B`), **Campuran**. Mode tak dikenal dianggap Campuran.
- Toko barang: item **baru** hanya bertipe Barang (simpan item & impor menolak Menu/Bahan baru), tanpa Resep dan Bill meja. Item lama bertipe Menu/Bahan **tidak dihapus** dan tetap bisa dijual/disimpan; mengganti jenis usaha tidak mengubah data.
- Contoh Data mengikuti jenis usaha: Toko barang = barang (termasuk pakaian & aksesori); Kafe = bahan + menu + resep (+ barang yang dipakai resep); Campuran = semuanya.

### 14.3 Laporan keuangan (Admin)
- **Dompet:** `Tunai` (laci & brankas) dan `Bank` (rekening & QRIS). Penjualan Tunai masuk dompet Tunai; QRIS/Transfer masuk dompet Bank. Kas dicatat per dompet; kasir selalu tunai.
- **Saldo awal** (`SALDO_AWAL_TUNAI`, `SALDO_AWAL_BANK`) berlaku pada `TANGGAL_MULAI_KEUANGAN`; data sebelum tanggal itu tidak dihitung.
- **Pajak bukan pendapatan:** penjualan bersih = subtotal − diskon (tanpa pajak). Pajak yang dipungut ditampilkan terpisah; uang masuk (kas) tetap memuatnya.
- **Belanja stok tidak mengurangi laba:** biayanya sudah masuk HPP saat barang terjual; tetap mengurangi kas.
- **Potongan MDR/biaya admin:** dihitung dari menu Cocokkan uang masuk (penjualan QRIS/Transfer per hari × metode − uang yang benar-benar diterima). Potongan menjadi beban dan mengurangi dompet Bank. Selama belum dicocokkan, potongan dianggap Rp 0 dan Beranda memberi pengingat.
- **Pindah uang** antar dompet hanya menggeser saldo: dua entri kas (kategori sistem "Pindah uang"), tidak memengaruhi laba dan tidak masuk total arus kas.
- **Kategori kas berkelompok:** BEBAN (kurangi laba), STOK, ASET (investasi), PAJAK (setor pajak penjualan: kas keluar operasi, mengurangi utang pajak, bukan biaya), PRIVE & MODAL (pendanaan), PENDAPATAN (pendapatan lain), PINDAH. Pengguna memilih kategori sehari-hari, bukan debit/kredit. Daftar & nama lama: `docs/DATABASE.md`. *Menggantikan* kategori kas awal (Operasional, Belanja stok, Gaji, Setoran ke pemilik, Lainnya / Tambahan modal, Pendapatan lain, Lainnya); nama lama tetap terbaca.
- **Batal kas** menandai entri `Batal` (tidak dihapus); pasangan pindah uang ikut batal. Entri Batal & pindah uang tidak dihitung di ringkasan kas.
- **Rekap laci shift** hanya menghitung kas dompet Tunai bertanggal sekarang; kas & pindah dompet Bank tidak ikut.
- Arus kas dipecah Operasional / Investasi / Pendanaan; laporan mendukung harian, bulanan, tahunan, rentang (maks 366 hari) dan bisa dicetak.

### 14.4 Karyawan, absen & gaji (Admin, v1.12)
- **Data karyawan:** nama (unik), akun kasir tertaut (opsional), tarif per sesi **S1**, **S2** dan per jam **lembur**, aktif/nonaktif. Karyawan yang sudah punya absen atau catatan kasbon/gaji tidak dihapus, hanya dinonaktifkan.
- **Absen harian:** satu catatan per karyawan per hari: kotak S1, S2 dan jam lembur (0–24). Gaji hari itu dihitung server dari tarif saat disimpan dan disimpan; tarif yang berubah kemudian tidak mengubah absen lama. "Isi dari shift kasir" mengusulkan S1 bila shift dibuka sebelum jam 14.00, S2 bila sesudahnya, dan S1 + S2 bila shift pagi ditutup sesudah jam 18.00; hanya untuk karyawan yang tertaut ke akun. Usulan tidak tersimpan sebelum tombol Simpan absen.
- **Gaji = biaya pada hari kerja (akrual):** laporan keuangan memasukkan gaji dari absen ke biaya pada tanggal kerjanya ("Gaji karyawan (dari absen)"), tanpa memengaruhi kas. **Membayar gaji bukan biaya lagi**: hanya kas keluar (arus kas operasi "Pembayaran gaji karyawan"). Kategori lama "Gaji & fee karyawan" tetap ada untuk toko yang tidak memakai absen; bila toko punya data absen, form Catat memperingatkan agar gaji dibayar lewat menu Karyawan supaya tidak terhitung dua kali.
- **Rekap gaji & bayar:** per periode: gaji, sudah dibayar, kasbon, potong kasbon, dibayar bersih. Tombol Bayar memperlihatkan rincian lalu menulis pembayaran bersih (dari Tunai atau Bank) dan potong kasbon sekaligus; server menghitung ulang sehingga tidak ada pembayaran ganda. Pembayaran dibebankan ke periodenya walau uangnya keluar sesudah periode berakhir.
- **Kasbon:** pinjaman ke karyawan = uang keluar yang **bukan biaya** (piutang karyawan, arus kas operasi "Kasbon karyawan"). Dikembalikan **tunai** = uang masuk yang bukan pendapatan ("Pengembalian kasbon"); dikembalikan **potong gaji** = tanpa uang bergerak (tidak memengaruhi saldo dompet maupun laci). Pengembalian tidak boleh melebihi saldo kasbon. Semua catatan bisa dibatalkan lewat batal kas.
- **Ringkasan laporan:** `gajiBelumDibayar` (utang gaji) dan `kasbonBeredar` (piutang karyawan) tampil di laporan keuangan; Beranda "Perlu tindakan" mengingatkan gaji belum dibayar.
- **Rekap laci shift:** kasbon/bayar gaji dari dompet **Tunai** bertanggal sekarang yang dicatat Admin saat shift-nya sendiri terbuka ikut keluar dari laci (aturan kas biasa); dompet Bank, potong gaji, dan tanggal mundur tidak ikut.

### 14.5 Jurnal otomatis & Neraca (Admin, v1.12)
- **Pengguna tidak pernah memilih debit/kredit.** Jurnal dibuat otomatis, **tidak disimpan**, dihitung saat laporan dibuka. Istilah debit/kredit hanya ada di bagian "Jurnal umum (untuk akuntan)", yang dilipat secara bawaan.
- **Akun tetap:** Aset: Kas tunai, Rekening bank & QRIS, Persediaan barang & bahan, Perlengkapan & peralatan, Kasbon karyawan. Kewajiban: Gaji belum dibayar, Pajak penjualan belum disetor. Modal: Modal pemilik (termasuk saldo awal), Ambil uang pemilik, laba ditahan (dihitung). Pendapatan/beban: Penjualan (bersih diskon), Pendapatan lain per kategori, Harga pokok penjualan, Biaya per kategori, Gaji karyawan (dari absen), Biaya admin bank & MDR.
- **Aturan jurnal:** penjualan Lunas: kas/bank (total) ← Penjualan (subtotal − diskon) + Pajak, dan HPP ← Persediaan (Σ qty × HPP satuan); MDR: biaya MDR ← Bank; kas BEBAN: biaya ← dompet; STOK: Persediaan ← dompet; ASET: Peralatan ← dompet; PAJAK: Pajak penjualan belum disetor ← dompet; PRIVE: Ambil uang pemilik ← dompet; MODAL: dompet ← Modal; PENDAPATAN: dompet ← Pendapatan lain; pindah uang: dompet tujuan ← dompet asal (satu entri per pasangan); absen: biaya gaji ← Gaji belum dibayar; bayar gaji: Gaji belum dibayar ← dompet; kasbon: Kasbon ← dompet; kasbon kembali tunai/bank: dompet ← Kasbon, potong gaji: Gaji belum dibayar ← Kasbon; saldo awal: kas tunai/bank/persediaan ← Modal pemilik (pada tanggal mulai pembukuan, atau tanggal kejadian paling awal). Kas Batal & nota Batal diabaikan. Penjualan digabung per hari × metode bayar, absen per hari. Setiap entri seimbang.
- **Persediaan:** pengaturan opsional `SALDO_AWAL_PERSEDIAAN` (tab Saldo awal). Saldo Persediaan = saldo awal + belanja stok − HPP terjual. Karena belanja stok dicatat lewat Kas (bukan Stok Masuk), laporan juga menampilkan nilai stok menurut data stok saat ini dan selisihnya sebagai catatan penjelas (bukan akun); neraca tidak dipaksa menyesuaikan.
- **Neraca** per tanggal akhir periode: Aset | Kewajiban + Modal, lencana "Seimbang" atau "Tidak seimbang (selisih Rp…)". Modal memuat Modal pemilik, Ambil uang pemilik (negatif), Laba ditahan (laba sebelum periode) dan Laba periode ini. Akun bernilai 0 disembunyikan (kas tunai & bank selalu tampil).
- **Konsistensi (diuji):** laba dari jurnal = laba bersih laporan; saldo Kas tunai & Bank = saldo dompet akhir; Gaji belum dibayar = `gajiBelumDibayar`; Kasbon = `kasbonBeredar`.
- **Keterbatasan:** setoran pajak dicatat lewat kategori "Setor pajak penjualan" (jumlah setoran melebihi pajak dipungut membuat saldo Pajak negatif); jurnal di layar maks 1000 entri pertama dalam periode; neraca memakai data sejak awal pembukuan sehingga toko tanpa tanggal mulai membaca seluruh riwayat.

