# ARCHITECTURE.md

## 1. Gambaran

```
 HP/Tablet Kasir (browser)                     Google (akun pemilik toko)
┌───────────────────────────┐   google.script.run   ┌──────────────────────────────┐
│ Index.html + Css + Js     │ ────────────────────▶ │ Apps Script (execute as owner)│
│ - SPA, navigasi via state │ ◀──────────────────── │  API publik  → jalankan_()    │
│ - token di sessionStorage │   {ok,data}|{ok,pesan}│  Logika murni (Logika.js)     │
└───────────────────────────┘                       │  Db.js  ⇄  Spreadsheet aktif  │
                                                    │  CacheService / LockService   │
                                                    └──────────────────────────────┘
```

- **Satu Spreadsheet = satu toko.** Script ikut ter-copy saat Spreadsheet di-copy.
- Web App: *Execute as: Me (owner)*, *Who has access: Anyone*. Autentikasi oleh aplikasi (PIN), bukan akun Google.
- Konsekuensi: setiap fungsi publik berjalan dengan hak penuh pemilik → semua pemeriksaan keamanan ada di server (lihat `SECURITY.md`).

## 2. Peta File

| File | Isi | Catatan |
|---|---|---|
| `appsscript.json` | Manifest: V8, zona waktu, webapp, oauthScopes | |
| `Code.js` | `doGet`, `include`, `onOpen` (menu POS), `jalankan_` (pembungkus API), `galat_` | |
| `Db.js` | `SKEMA` (nama sheet + header), `bacaTabel_`, `bacaHeader_`, `telusuriMundur_`, `tambahObjek_`, `tulisKolom_`, `amanSel_`, cache helper | **Tambahan** dari spek: memisahkan akses sheet |
| `Logika.js` | Fungsi murni: `hitungTransaksi_`, `hitungKebutuhanStok_`, `cekStok_`, `hitungHppMenu_`, `porsiTersedia_`, `rincianPerItem_`, `susunDaftarBelanja_`, `teksDaftarBelanja_`, `fiturMode_`, kategori kas (`DAFTAR_KATEGORI_KAS`, `kelompokKas_`), `hitungLaporanKeuangan_`, `susunCocokkan_`, `formatNomorNota_`, `bulatUang_`, `bulatQty_` | **Tambahan**: tanpa `SpreadsheetApp`, mudah dites |
| `Tes.js` | `jalankanTes()` + kasus uji fungsi murni | **Tambahan**: dijalankan dari editor |
| `Setup.js` | `setupAwal`, `contohData`, migrasi kolom | |
| `Contoh.js` | `katalogContoh_(mode)` (Retail = Barang saja; F&B = Bahan + Menu + Barang yang dipakai resep; Campuran = semua, ±63 item), `isiContohData_` | Idempoten per nama; barcode EAN-13 awalan 200 stabil per posisi katalog |
| `Auth.js` | `login`, `logout`, `infoSesi`, `gantiPin`, hash PIN, batas percobaan | |
| `Pengaturan.js` | `getPengaturan`, `simpanPengaturan`, `listPengguna`, `simpanPengguna` | Dipisah dari Code.js agar Code.js ramping |
| `Item.js` | `listItem`, `simpanItem` (mode Retail menolak item baru Menu/Bahan: `pastikanTipeBoleh_`), `setAktifItem`, `riwayatHarga`, `muatAwal`, `ubahHargaMassal`, `imporItem`, `ringkasPersediaan`, `labelItem`, `unggahFotoItem`, `hapusFotoItem`, `ambilFotoItem` | |
| `Resep.js` | `getResep`, `simpanResep`, `petaResepCache_`, hitung ulang HPP menu | Resep berubah → naikkan versi cache `item` & `resep` |
| `Stok.js` | `stokMasuk`, `opname`, `listStokLog`, `listStokMenipis`, `daftarBelanja` | Fase 2; daftar belanja hanya membaca cache item |
| `Transaksi.js` | `buatTransaksi`, `getNota`, `listTransaksi`, `voidTransaksi`, nomor nota | Void mengembalikan stok dari baris `Jual` di Stok_Log |
| `Bill.js` | `listBill`, `simpanBill`, `batalBill`; bill dibayar lewat `buatTransaksi(idBill, versiBill)` | Versi = waktu Diperbarui (detik) |
| `Kas.js` | `infoShift`, `bukaShift`, `catatKas`, `tutupShift`, `getShift`, `listShift`, `listKas`, `kumpulkanKas_` | Rekap shift = `rekapShift_` (Logika.js); kas dibaca penuh (tanggal bisa mundur); kolom Dompet/Status/Ref opsional (`tabelKasTulis_`) |
| `Keuangan.js` | `laporanKeuangan`, `pindahUang`, `batalKas`, `daftarCocokkan`, `simpanCocokkan`, `jumlahBelumCocok_` | Khusus Admin; perhitungan murni di Logika.js, sheet dibaca sekali per panggilan |
| `Karyawan.js` | `listKaryawan`, `simpanKaryawan`, `hapusKaryawan`, `absenHarian`, `simpanAbsen`, `rekapGaji`, `bayarGajiPeriode`, `bayarGaji`, `kasbon`, `kasbonKembali`, `saldoKasbon`, `bacaKaryawan_`, `bacaAbsen_`, `gajiBelumDibayarKini_` | Khusus Admin; sheet `Karyawan`/`Absen` dibaca sekali per panggilan, kasbon & gaji ditulis sebagai baris Kas berkelompok di dalam kunci; hitungan murni (`rekapGaji_`, `ringkasanGaji_`, `usulanAbsenDariShift_`) di Logika.js |
| `Backup.js` | `infoBackup`, `aturBackup`, `backupSekarang`, handler trigger `jalankanBackupTerjadwal`, menu `izinkanDanTesBackup` | Butuh scope `drive` + `script.scriptapp` (lihat `SECURITY.md` §9) |
| `Laporan.js` | `dashboard`, `laporanRingkas`, `laporanTerlaris`, `eksporLaporan`, `kumpulkanPenjualan_` | Angka dihitung `ringkasPenjualan_` (Logika.js); ekspor memuat bagian "Laba per item" |
| `Index.html` | Shell: layar login, navigasi, kerangka tiap layar, area struk | |
| `Css.html` | Gaya mobile-first + `@media print` struk | |
| `Js.html` | `api()`, navigasi, state, render per layar, keranjang, struk | Boleh dipecah (`JsKasir.html`, dll.) bila terlalu besar |
| `dev/` | `emulator.js` (tiruan layanan Apps Script), `uji-e2e.js`, `server.js` | Tidak di-push; untuk uji lokal |
| `scripts/` | `update-semua-toko.ps1` | Push + update deployment banyak toko |

Lokal memakai ekstensi `.js`; `clasp` mengubahnya menjadi `.gs` di server. `.claspignore` mengecualikan `docs/`, `*.md`.

## 3. Siklus Request

1. Frontend memanggil `api('namaFungsi', arg...)` → otomatis menyisipkan token.
2. Fungsi publik backend hanya satu baris: `return jalankan_(token, ROLE, function (sesi) {...})`.
3. `jalankan_` : validasi token & role → jalankan isi → bungkus hasil `{ok:true,data}`; tangkap error →
   `{ok:false, kode, pesan}` (error tak terduga → pesan umum, detail ke `console.error` tanpa data sensitif).
4. Frontend: `kode === 'SESI_HABIS'` → kembali ke layar login; selain itu tampilkan `pesan` sebagai toast.

## 4. Alur `buatTransaksi` (inti sistem)

```
validasi token & bentuk input (di luar kunci)
└─ denganKunci_ (LockService.getScriptLock, tunggu maks 10 dtk → kode SIBUK)
   ├─ baca Item, Resep, Pengaturan SEGAR (bukan dari cache)
   ├─ hitungTransaksi_()   → harga dari sheet, subtotal, diskon, pajak, total, kembalian, HPP satuan
   ├─ hitungKebutuhanStok_() → peta {idItem: qty} (Barang langsung + bahan dari resep, DIGABUNG)
   ├─ cekStok_()           → tolak dengan daftar item/bahan yang kurang (kecuali IZINKAN_STOK_MINUS)
   ├─ nomorNota_()         → PREFIX-YYMMDD-NNNN (counter di ScriptProperties, reset per hari)
   ├─ tulis batch: Transaksi (1 baris), Detail (n baris), Stok_Log (m baris), kolom Stok Item (1 setValues)
   └─ SpreadsheetApp.flush()
naikkan versi cache item → kembalikan data nota untuk struk
```

Semua penulisan yang menyentuh sheet `Item` (simpan item, stok masuk, opname, void) **juga** memakai kunci yang sama,
agar kolom Stok yang ditulis ulang tidak menimpa perubahan lain.

## 4a. Alur `laporanKeuangan` (baca sheet sekali)

```
Admin → laporanKeuangan({dari, sampai})   (maks 366 hari)
├─ bacaDari = TANGGAL_MULAI_KEUANGAN (atau 1970 bila kosong), dibatasi ≤ sampai
├─ kumpulkanPenjualan_({bacaDari..sampai}, {detailDari: bacaDari}) → Transaksi mundur sekali; Detail untuk semua nota sejak awal pembukuan (HPP jurnal/neraca)
├─ kumpulkanKas_(luas, tz, sertakanBatal)                        → sheet Kas dibaca penuh sekali
├─ bacaCocokkan_()                                               → sheet Cocokkan kecil, dibaca penuh (kosong bila belum ada)
└─ hitungLaporanKeuangan_()  (murni): saldo awal + mutasi sebelum `dari` = saldo awal periode;
   laba rugi, arus kas (operasi/investasi/pendanaan), saldo per dompet, rincian per hari (≤ 62 hari) atau bulan, catatan,
   lalu jurnalKeuangan_() → hitungNeraca_() (neraca per `sampai`, jurnal periode maks 1000 entri) + persediaanFisik (hitungPersediaan_ stok saat ini)
```

Jurnal & neraca dihitung ulang tiap laporan, tidak disimpan. `jurnalKeuangan_` mengubah penjualan (digabung per hari × metode), Cocokkan (MDR), Kas (tiap kelompok, pindah uang berpasangan), Absen (digabung per hari) dan saldo awal (tunai, bank, persediaan) menjadi entri seimbang dengan akun tetap; `hitungNeraca_` menjumlahkan saldo akun dan memisahkan laba ditahan (sebelum `dari`) dari laba periode ini. Layar: `bagianNeraca`/`bagianJurnal` di Js.html (jurnal dilipat, dibuat saat dibuka).

Aturan hitung: penjualan Tunai → dompet Tunai; QRIS/Transfer → dompet Bank (bruto), potongan MDR dari Cocokkan mengurangi Bank & menjadi beban; penjualan bersih tanpa pajak; belanja stok tidak mengurangi laba; pindah uang tidak masuk total arus kas (lihat `spek.md` §14). Cocokkan yang `belum`/`berubah` dianggap potongan Rp 0.

## 4b. Membaca Sheet yang Terus Membesar

Transaksi, Detail, Stok_Log, Harga_Log hanya ditambah di bawah (kronologis). Riwayat & pencarian nota memakai
`telusuriMundur_`: dibaca per blok 2.000 baris dari bawah, berhenti saat tanggal sudah lebih lama dari rentang
atau data ditemukan. Menambah baris cukup membaca header (`bacaHeader_`).

## 5. Strategi Cache (`CacheService.getScriptCache()`)

| Kunci | Isi | TTL | Invalidasi |
|---|---|---|---|
| `fotoitem:<id>:<versi>` | data URL foto item | 6 jam | versi baru saat foto diganti |
| `gagal:<username>` | jumlah login gagal | 10 menit | login sukses |
| `item:v<N>:<i>` | daftar item dipecah per ~50 KB | 10 menit | naikkan `VER_item` (ScriptProperties) |
| `resep:v<N>:<i>` | peta resep `{idMenu: [{idBahan, qty}]}` (qty per porsi) untuk `porsiTersedia`; hanya tampilan | 10 menit | naikkan `VER_resep` (simpan resep, contoh data, Setup Awal) |
| `atur:v<N>` | Pengaturan | 10 menit | naikkan `VER_atur` |
| `user:v<N>` | Pengguna (tanpa hash/salt) | 10 menit | naikkan `VER_user` |

**Sesi login tidak di cache** (cache boleh dibuang Google kapan saja): `ScriptProperties` `SESI_<token>` → `{u, r, exp}`,
berlaku 12 jam tanpa aktivitas, diperpanjang bila sisa < separuh; sesi kedaluwarsa dibersihkan saat login.
Foto unggahan juga disimpan di `localStorage` browser (`pos_foto:<id>` → `{v, d}`), jadi tiap foto diunduh sekali per perangkat.

Invalidasi dengan **menaikkan nomor versi** (bukan menghapus banyak kunci) → kunci lama kedaluwarsa sendiri.
Operasi transaksi & stok **tidak pernah** memakai cache untuk validasi.

**Trigger waktu** (satu-satunya): `jalankanBackupTerjadwal` harian pukul 23 zona toko, dipasang `aturBackup`; berjalan sebagai pemilik, mengambil kunci `denganKunci_` saat menyalin Spreadsheet.

## 6. Frontend

- **Kerangka**: ≥ 900px sidebar (rel ikon 84px; ≥ 1280px sidebar penuh 236px berlabel); < 900px topbar + navigasi bawah.
  Menu dibangun JS dari konstanta `MENU` sesuai role, berkelompok (Menu utama / Inventori / Transaksi / Laporan & sistem).
  HP: maks 4 menu + "Lainnya" (Admin: Beranda, Kasir, Stok, Nota; Kasir: Kasir, Nota, Kas). Nota tampil sebagai tabel di ≥ 900px.
- **Tema "Slate & Emerald"**: dasar rekomendasi terverifikasi skill ui-ux-pro-max ("Inventory & Stock Management":
  industrial slate + stock green). Netral slate, emerald untuk merek/aksi, kuning & merah HANYA untuk status.
  Token di `:root`, mode gelap otomatis dengan langkah warnanya sendiri; semua pasangan teks/latar lulus WCAG ≥ 4.5:1.
  Warna seri grafik divalidasi (validator dataviz): terang `#047857`, gelap `#1fa87c`.
- **Font**: Plus Jakarta Sans (judul/angka) + Inter (teks) dari Google Fonts; jatuh ke font sistem bila gagal dimuat.
- **Grafik**: SVG dibuat lewat DOM (`sv()`, `grafikBatang`), satu seri, tooltip saat hover/fokus/ketuk, tabel data tersedia.
- **Cetak**: kelas `body.cetak-struk` / `cetak-laporan` / `cetak-keuangan` / `cetak-label` / `cetak-belanja` memilih apa yang dicetak (`cetak-belanja` = daftar belanja, `cetak-keuangan` = tab Laporan di layar Keuangan); `#gaya-kertas` mengatur @page.
  Per perangkat (localStorage `pos_cetak`): dialog cetak browser, atau **RawBT** — server menyertakan `nota.teks`/`rekap.teks`
  (baris 32/48 kolom, `strukTeks_`/`rekapTeks_`), klien membungkusnya ESC/POS (init + teks + potong) → `intent:base64,…` ke `_top`.
- **Scan barcode**: scanner USB/Bluetooth (ketik + Enter) atau kamera via `BarcodeDetector`; kamera langsung sering diblokir di
  iframe Apps Script → cadangan `<input type=file capture>` (foto) lalu dibaca `BarcodeDetector.detect()`. Semua lewat `masukkanKode()`.
- **Pintasan**: F2 / `/` cari produk, F9 bayar & proses, Enter di kolom uang = proses, Enter di layar sukses = transaksi baru, Esc tutup.

- **Porsi tersedia**: `muatAwal`/`listItem` menghitung `porsiTersedia` per menu dari stok `item` (cache) × resep (cache `resep`); kartu menu di kasir menampilkan sisa porsi.
- **Jenis usaha**: `infoToko_` mengirim `toko.fitur` (`fiturMode_`); frontend menyembunyikan Resep/Bill/tipe Bahan-Menu untuk Retail. Admin memilih lewat kartu Toko barang / Kafe / Campuran.
- **Layar Keuangan** (Admin, grup Laporan & sistem): tab Laporan (harian/bulanan/tahunan/rentang, cetak), Catat (kas & pindah uang, batal), Cocokkan uang masuk, Saldo awal. Beranda "Perlu tindakan" menautkan butir cocokkan ke tab Cocokkan.
- SPA satu halaman; layar = `<section data-layar="kasir|item|form-item|nota|…">`, dipilih lewat `pindahLayar()`.
  **Tidak** memakai `location.hash`: Web App berjalan di iframe, tautan `#` berisiko memuat ulang halaman induk.
- `muatAwal(token)` sekali saat login: pengaturan publik + item aktif + kategori (hemat round-trip, ±1 dtk per panggilan).
  Setelah transaksi sukses, `muatAwal` dipanggil lagi di latar agar harga/stok selalu segar.
- Grid & pencarian item difilter di klien. Setelah transaksi sukses, stok item diperbarui dari respons.
- Keranjang disimpan di `sessionStorage` agar aman dari refresh tak sengaja.
- Tombol aksi dinonaktifkan selama request berjalan (cegah transaksi ganda karena tap dua kali).
- Viewport mobile wajib lewat `HtmlOutput.addMetaTag('viewport', ...)` (tag meta di HTML diabaikan HtmlService).
- Struk: `<div id="struk">` dirender lalu `window.print()`; lebar dari `LEBAR_STRUK` via variabel CSS.

## 7. Deploy & Pembaruan Banyak Toko

- Toko baru: copy Spreadsheet → POS > Setup Awal → Deploy > New deployment (Web app) → bagikan URL ke kasir.
- Update kode: tiap salinan punya `scriptId` sendiri; README menyediakan skrip loop `clasp push` + `clasp deploy -i <deploymentId>`
  per toko (daftar di `toko.local.json`, tidak di-commit). Setelah push, jalankan Setup Awal ulang = migrasi kolom baru.
- Gunakan **deployment ID yang sama** (`clasp deploy -i`) agar URL kasir tidak berubah.
