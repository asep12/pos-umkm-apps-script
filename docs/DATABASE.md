# DATABASE.md

## 1. Stack
- Google Sheets, Spreadsheet aktif (`SpreadsheetApp.getActive()`), **tanpa** ID yang ditulis di kode.
- Satu sheet = satu tabel. Baris 1 = header (tebal, dibekukan). Kode memetakan kolom **berdasarkan nama header**.
- Definisi sheet & header ada di satu tempat: konstanta `SKEMA` di `Db.js` (dipakai Setup dan seluruh akses data).

## 2. Tipe Nilai
| Jenis | Disimpan sebagai | Aturan |
|---|---|---|
| Uang | Number bulat Rupiah | `bulatUang_()` = `Math.round`; format hanya di tampilan |
| Qty/Stok | Number, boleh desimal | `bulatQty_()` = bulat 3 desimal (hindari 0.30000000004) |
| Tanggal | `Date` | Zona waktu dari `ZONA_WAKTU` → fallback `Session.getScriptTimeZone()` |
| Ya/Tidak | Teks `Ya` / `Tidak` | Dengan validasi dropdown |
| Teks pengguna | Teks | Melalui `amanSel_()`: awalan `= + - @` diberi `'` (cegah formula injection) |

## 3. Tabel

**Item** (mutable) — `ID, Kode, Nama, Tipe, Kategori, Satuan, Harga Beli, Harga Jual, Stok, Stok Min, Lacak Stok, Aktif, Foto, Golongan`
- `Golongan` (opsional, migrasi otomatis): Menu = `Makanan`/`Minuman`; Bahan = `Makanan`/`Minuman`/`Keduanya`; Barang kosong.
  Kosong → ditebak dari Kategori (`golonganItem_`: "Bahan Minuman" → Minuman). Menyaring bahan saat menyusun resep menu.
- `ID` `ITM-0001` = maks+1, dibuat di dalam kunci. `Kode` unik bila diisi. Item tidak pernah dihapus, hanya `Aktif = Tidak`.
- `Harga Beli` untuk `Menu` = HPP otomatis dari resep (bila ada resep).
- `Foto` = kosong, URL `https://…`, atau penanda `foto:<versi>` (foto unggahan; datanya di sheet `Foto_Item`).
  Penanda hanya ditulis server (`unggahFotoItem`/`hapusFotoItem`); `simpanItem` mengabaikan penanda karangan klien.

**Foto_Item** (mutable, satu baris per item) — `ID Item, Data, Diperbarui`
- `Data` = data URL JPEG yang sudah dikecilkan di browser (sisi terpanjang ≤ 360 px, ≤ 48.000 karakter karena batas sel
  Sheets 50.000). Disimpan di Spreadsheet (bukan Drive) supaya foto ikut tersalin saat toko menyalin Spreadsheet dan tidak
  butuh izin Drive. Sheet dibuat otomatis saat foto pertama diunggah (tidak perlu Setup Awal).
- Dibaca per kunci (`cariBarisMenurutKunci_`: kolom ID saja, lalu blok baris yang cocok) — jangan `bacaTabel_` sheet ini.

**Resep** (mutable, ganti-semua per menu) — `ID Menu, ID Bahan, Qty, Porsi`
- `Qty` = jumlah bahan untuk **satu kali masak** yang menghasilkan `Porsi` porsi (kosong/kolom belum ada = 1).
  Semua perhitungan (HPP, potong stok) memakai qty per porsi = `Qty / Porsi` (`bacaResep_`). Kolom `Porsi` opsional
  (`SKEMA_OPSIONAL`): toko lama tetap jalan, kolom ditambahkan otomatis saat resep pertama disimpan.
- `ID Menu` → Item bertipe Menu. `ID Bahan` → Item bertipe Bahan/Barang. Satu bahan maksimal satu baris per menu.

**Transaksi** (append-only, hanya `Status` yang boleh berubah) —
`No Nota, Tanggal, Kasir, Subtotal, Diskon, Pajak*, Total, Metode, Status, Referensi, Bayar, Kembalian, Catatan`
- `Total = Subtotal − Diskon + Pajak`. `Kasir` = username dari sesi server.
- Void: `Status` → `Batal`, alasan ditambahkan ke `Catatan` (`BATAL oleh <user>: <alasan>`). Baris tidak dihapus.

**Detail** (append-only) — `No Nota, ID Item, Nama, Qty, Harga, Subtotal, HPP Satuan`
- `Nama`, `Harga`, `HPP Satuan` adalah **salinan** saat transaksi (laporan tetap benar walau item berubah).

**Stok_Log** (append-only) — `Tanggal, ID Item, Nama, Jenis, Qty, Stok Sesudah, Ref, Kasir/User, Keterangan`
- `Jenis`: `Masuk/Keluar/Opname/Jual/Void/Koreksi`. `Qty` bertanda (+ tambah, − kurang).
- `Ref`: no. nota (Jual/Void) atau no. faktur supplier (Masuk). Opname: `Keterangan` memuat stok sistem sebelum opname.

**Harga_Log** (append-only) — `Tanggal, ID Item, Harga Beli Lama, Harga Beli Baru, Harga Jual Lama, Harga Jual Baru, User`

**Pengguna** (mutable) — `Username, Nama, PIN Hash, Salt, Role, Aktif, Ganti PIN*`
- `Username` unik, huruf kecil. `Ganti PIN = Ya` memaksa ganti PIN saat login berikutnya.

**Pengaturan** (mutable, `Kunci | Nilai`) — kunci spek + `IZINKAN_STOK_MINUS*` (default `Tidak`) + `WAJIB_BUKA_KASIR*` (default `Tidak`) + kunci keuangan `SALDO_AWAL_TUNAI*`, `SALDO_AWAL_BANK*` & `SALDO_AWAL_PERSEDIAAN*` (Rupiah ≥ 0, default 0) + `TANGGAL_MULAI_KEUANGAN*` (`YYYY-MM-DD`, kosong = semua data dihitung).
- `MODE_USAHA`: `Retail` = **Toko barang**, `F&B` = Kafe, `Campuran`. Retail hanya membatasi pembuatan item **baru** (tipe Barang saja); data lama tidak disentuh.
- Saldo awal = uang yang sudah ada di dompet pada `TANGGAL_MULAI_KEUANGAN`; transaksi & kas sebelum tanggal itu tidak dihitung di laporan keuangan.

**Kas*** (append-only, kecuali `Status`/`Keterangan` saat batal) — `ID, Tanggal, Jenis, Kategori, Jumlah, Keterangan, User, Shift, Dompet, Status, Ref, Karyawan`
- `ID` `KAS-YYMMDD-NNNN`. `Jenis` Masuk/Keluar. `Jumlah` selalu positif. `Shift` kosong = kas toko (dicatat Admin tanpa shift, atau kas Bank/bertanggal mundur).
- `Dompet`, `Status`, `Ref`, `Karyawan` opsional (`SKEMA_OPSIONAL`, migrasi otomatis saat pertama ditulis): `Dompet` `Tunai`/`Bank` (kosong = Tunai) atau `Potong gaji` (kasbon dikembalikan lewat potong gaji: tanpa uang bergerak, tidak menggeser dompet/laci); `Karyawan` = ID karyawan untuk kasbon & bayar gaji; `Status` kosong = aktif, `Batal` = dibatalkan (baris tidak dihapus, alasan ditambahkan ke Keterangan); `Ref` = ID baris pasangan pada pindah uang (kedua baris berbagi `Ref` = ID baris Keluar); pada pembayaran gaji per periode `Ref` = `<ID baris pertama>@dari..sampai` (dua baris pasangan; periode dipakai `rekapGaji_` agar pembayaran dibebankan ke periodenya walau uangnya keluar sesudah periode berakhir).
- `Tanggal` boleh mundur (hanya Admin, maks 400 hari) → urutan baris tidak lagi kronologis; Kas dibaca penuh, bukan `telusuriMundur_`.
- Kategori dikelompokkan (`DAFTAR_KATEGORI_KAS`, Logika.js); pengguna memilih kategori, pembukuan memakai `kelompok`:

| Kategori | Jenis | Kelompok | Efek |
|---|---|---|---|
| Belanja stok & bahan | Keluar | STOK | kurangi kas, bukan laba (sudah di HPP) |
| Sewa tempat, Listrik air & internet, Gaji & fee karyawan, Makan karyawan, Operasional, Biaya admin bank & MDR, Lainnya | Keluar | BEBAN | kurangi laba & kas |
| Perlengkapan & peralatan | Keluar | ASET | kegiatan investasi (bukan laba) |
| Setor pajak penjualan | Keluar | PAJAK | arus kas operasi, **bukan biaya**; mengurangi utang pajak (akun `PAJAK`) |
| Ambil uang pemilik | Keluar | PRIVE | pendanaan (bukan laba) |
| Tambahan modal | Masuk | MODAL | pendanaan |
| Pendapatan lain, Lainnya | Masuk | PENDAPATAN | tambah laba & kas |
| Pindah uang (kategori sistem, hanya lewat `pindahUang`) | Masuk+Keluar | PINDAH | geser saldo antar dompet |
| Bayar gaji karyawan (sistem, `KATEGORI_KAS_KARYAWAN`, lewat `bayarGaji`/`bayarGajiPeriode`) | Keluar | GAJI_BAYAR | arus kas operasi, **bukan biaya** (biaya sudah dari absen) |
| Kasbon karyawan (sistem, `kasbon`) | Keluar | KASBON | arus kas operasi, bukan biaya; piutang karyawan |
| Kasbon dikembalikan (sistem, `kasbonKembali`/`bayarGajiPeriode`) | Masuk | KASBON_KEMBALI | arus kas operasi, bukan pendapatan; Dompet `Potong gaji` = tanpa kas |

- Nama lama tetap terbaca & diterima (`KATEGORI_KAS_LAMA`): `Belanja stok` → STOK, `Gaji` → BEBAN, `Setoran ke pemilik` → PRIVE. Nama tak dikenal: Keluar = BEBAN, Masuk = PENDAPATAN. `Operasional` dan `Lainnya` tidak berubah.
- Biaya usaha (`ringkas.biaya`, mengurangi laba bersih) = Keluar kelompok BEBAN. Entri Batal & PINDAH tidak pernah dihitung di ringkasan.
- Rekap laci shift hanya menghitung kas dompet Tunai, bukan Batal, dan `Shift` = ID shift itu (kas & pindah dompet Bank tidak ikut).

**Karyawan*** (mutable, dibuat Setup Awal / saat pertama ditulis) — `ID, Nama, Username, Tarif S1, Tarif S2, Tarif Lembur, Urutan, Aktif`
- `ID` `KRY-001`… (maks+1, tidak dipakai ulang selama ada yang lebih besar). `Username` opsional = tautan ke akun Pengguna (satu akun hanya untuk satu karyawan) untuk mengisi absen dari shift kasir. Tarif bulat ≥ 0 (S1, S2 = per sesi, Lembur = per jam). `Aktif` Ya/Tidak. Nama unik (tak peka huruf besar). Karyawan yang sudah punya absen/kas tidak dihapus, hanya dinonaktifkan.

**Absen*** (mutable, dibuat Setup Awal / saat pertama ditulis) — `ID, Tanggal, Karyawan, S1, S2, Lembur, Nominal, Keterangan, Dibuat, Diubah`
- Satu baris per (`Tanggal`, `Karyawan`); `ID` = `ABS-yyyymmdd-<ID karyawan>`. `Tanggal` teks `YYYY-MM-DD` (`amanSel_`). `S1`/`S2` 0/1, `Lembur` jam 0–24 (2 desimal). `Nominal` = S1×tarif S1 + S2×tarif S2 + lembur×tarif lembur, dihitung server saat disimpan dan **disimpan** (tarif berubah tidak mengubah absen lama; simpan ulang tanpa perubahan jam mempertahankan nominal). Baris dengan semua nol dihapus (sheet ditulis ulang & dipadatkan di dalam kunci).
- Pembukuan: absen = **biaya gaji pada tanggal kerjanya** (akrual, tidak memengaruhi kas). Pembayaran gaji (Kas GAJI_BAYAR) hanya kas keluar. Utang gaji = Σ nominal absen − Σ (bayar gaji + kasbon kembali lewat potong gaji); piutang kasbon = Σ KASBON − Σ KASBON_KEMBALI (semua cara). Keduanya dihitung `ringkasanGaji_` (Logika.js) dan tampil di `laporanKeuangan.ringkasan` (bahan neraca).

**Cocokkan*** (mutable, upsert per `Tanggal`+`Metode`) — `Tanggal, Metode, Penjualan, Diterima, Potongan, User, Dicatat`
- Uang QRIS/Transfer yang benar-benar masuk per hari × metode. `Tanggal` teks `YYYY-MM-DD` (disimpan lewat `amanSel_`), `Metode` QRIS/Transfer, `Penjualan` = total nota non-Batal saat dicocokkan, `Potongan` = Penjualan − Diterima (MDR/biaya admin). Sheet dibuat Setup Awal (toko lama: tanpa sheet = belum ada yang dicocokkan).
- Bila penjualan hari itu berubah sesudah dicocokkan (mis. void), status jadi `berubah` dan potongan dihitung ulang dari penjualan terbaru.

**Bill*** (mutable selama Terbuka) — `ID, Nama, Items, Catatan, Status, Dibuat, Diperbarui, Kasir, No Nota`
- `ID` `BILL-YYMMDD-NNNN`. `Items` = JSON `[{idItem, qty}]` (disimpan sebagai teks). `Status` Terbuka/Dibayar/Batal.
- Bill = keranjang tersimpan: stok dipotong & harga dihitung saat dibayar. Versi = `Diperbarui` (resolusi detik) untuk deteksi konflik.

**Shift*** (mutable: baris diperbarui sekali saat tutup) — `ID, Kasir, Buka, Modal Awal, Tutup, Jumlah Transaksi, Penjualan Tunai,
Penjualan Non Tunai, Kas Masuk, Kas Keluar, Kas Seharusnya, Kas Fisik, Selisih, Status, Catatan`
- `ID` `SFT-YYMMDD-NNNN`; maksimal satu `Status = Buka` per kasir.
- Penjualan shift dihitung dari `Transaksi` (Kasir = pemilik shift, Tanggal di antara Buka–Tutup): Transaksi tidak perlu kolom baru.
- Angka saat tutup disimpan sebagai snapshot (void sesudahnya tidak mengubah rekap). `Kas Seharusnya = Modal + Tunai + Masuk − Keluar`.

`*` = tambahan terhadap spek, **disetujui** (lihat `PLAN.md` §1).

## 3b. ScriptProperties (bukan sheet)
| Kunci | Isi |
|---|---|
| `SESI_<token>` | `{u, r, exp}` sesi login (12 jam tanpa aktivitas) |
| `VER_<nama>` | nomor versi cache (`item`, `resep`, `atur`, `user`); naik = cache lama tak terpakai |
| `NOTA_URUT`, `KAS_URUT`, `BILL_URUT`, `SHIFT_URUT` | penghitung nomor per hari (dalam kunci) |
| `BACKUP_AKTIF` | `Ya`/`Tidak` |
| `BACKUP_SIMPAN` | jumlah backup disimpan (3–60, bawaan 14) |
| `BACKUP_FOLDER_ID` | ID folder Drive backup (milik pemilik; dibuat otomatis) |
| `BACKUP_TRIGGER_UID` | ID trigger harian yang sah (dicocokkan dengan `e.triggerUid`) |
| `BACKUP_TERAKHIR` | waktu backup berhasil terakhir (teks) |
| `BACKUP_GALAT_TERAKHIR` | waktu + pesan galat backup terakhir (maks 300 karakter), dihapus saat backup berhasil |

## 4. Relasi
```
Item 1 ─── n Resep (sebagai menu)      Transaksi 1 ─── n Detail (No Nota)     Shift 1 ─── n Kas (Shift = ID)
Kas pindah uang: 2 baris ber-Ref sama     Cocokkan (Tanggal+Metode) ←→ Transaksi non-Tunai per hari
Karyawan 1 ─── n Absen (Karyawan = ID)     Karyawan 1 ─── n Kas (Karyawan = ID: kasbon, bayar gaji)     Karyawan.Username ─── Pengguna.Username / Shift.Kasir
Item 1 ─── n Resep (sebagai bahan)     Item 1 ─── n Detail / Stok_Log / Harga_Log (ID Item)
Pengguna.Username ─── Transaksi.Kasir, Stok_Log.Kasir/User, Harga_Log.User
```
Sheets tidak punya foreign key: integritas dijaga di server (validasi ID & tipe saat simpan).

## 5. Aturan Tulis
- Baca sekali (`getDataRange().getValues()`), olah di memori, tulis dengan `setValues` blok.
- Tambah baris: `tambahBaris_(sheet, rows)` → satu `setValues` di `lastRow+1` (bukan `appendRow` dalam loop).
- Update stok: tulis ulang **seluruh kolom Stok** dengan satu `setValues` (di dalam kunci).
- Update satu sel (mis. Status void) boleh `getRange().setValue()` sekali, bukan dalam loop.
- Tidak pernah menghapus baris di sheet append-only. Pembatalan = baris log baru.

## 6. Migrasi
- Setup Awal **idempotent**: membuat sheet yang belum ada, menambah header yang hilang **di ujung kanan**, menambah kunci Pengaturan yang belum ada, menulis `VERSI`.
- Karena pemetaan berbasis nama header, menambah kolom tidak merusak data lama. **Jangan** mengganti nama/menghapus kolom tanpa langkah migrasi tertulis.
- Update ke banyak toko: `clasp push` lalu jalankan Setup Awal di tiap toko. Sejak v1.10 pemilik juga menjalankan POS › Izinkan & tes backup **sebelum** memperbarui deployment (lihat `SECURITY.md` §9).
- Kolom opsional (`Resep.Porsi`, `Item.Golongan`, `Kas.Dompet/Status/Ref/Karyawan`) ditambahkan otomatis saat pertama ditulis walau Setup Awal belum dijalankan; sheet `Cocokkan`, `Karyawan`, `Absen` dibuat Setup Awal / saat pertama ditulis (`pastikanSheet_`); pembacaan tanpa sheet = data kosong.

## 7. Kapasitas & Keamanan Data
- Batas Spreadsheet 10 juta sel. Perkiraan: 100 transaksi/hari × 3 item → Detail ±110 rb baris/tahun (±770 rb sel) — aman beberapa tahun.
- `Stok_Log` tumbuh paling cepat; `listStokLog` membaca dari bawah dengan batas. Arsip per tahun direncanakan di Fase 4.
- Edit manual kolom `Stok` di sheet melewati log → gunakan Opname di aplikasi.
- Spreadsheet **tidak dibagikan** ke kasir (lihat `SECURITY.md`). Backup: otomatis harian ke Google Drive pemilik (`Backup.js`, folder "Backup POS – <nama toko>") atau manual File > Version history / salin berkala.
- Jurnal & neraca **tidak disimpan**: dihitung saat `laporanKeuangan` dari Transaksi/Detail (sejak awal pembukuan), Kas, Cocokkan, Absen & saldo awal (`jurnalKeuangan_`, `hitungNeraca_` di Logika.js; aturan di spek.md §14.5). Tidak ada sheet baru.
