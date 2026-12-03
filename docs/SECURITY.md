# SECURITY.md

## 1. Model Ancaman
- Web App dapat diakses **siapa pun yang punya URL** dan berjalan **sebagai pemilik**. Bug otorisasi = penyerang
  bertindak dengan hak pemilik atas Spreadsheet.
- `google.script.run` dapat memanggil **setiap fungsi top-level tanpa akhiran `_`**, bukan hanya yang dipakai UI.
- Kasir adalah pengguna tepercaya-sebagian: bisa berjualan, tidak boleh mengubah harga, laporan, atau menghapus jejak.

## 2. Permukaan API
- Fungsi internal **wajib** berakhiran `_`. Fungsi publik hanya yang terdaftar di `API.md` §4.
- `setupAwal`, `contohData`: publik karena dipanggil menu, tetapi diawali `pastikanDariSpreadsheet_()`
  (memanggil `SpreadsheetApp.getUi()`; gagal di konteks Web App → tolak).
- `jalankanTes`: hanya fungsi murni, tidak menulis sheet.
- `izinkanDanTesBackup`: menu Spreadsheet, diawali `pastikanDariSpreadsheet_()`.
- `jalankanBackupTerjadwal(e)`: handler trigger yang namanya publik (perlu agar bisa dipasang sebagai trigger) sehingga terlihat oleh `google.script.run`. Dijaga: keluar tanpa efek kecuali `e.triggerUid` sama dengan `BACKUP_TRIGGER_UID` dan `BACKUP_AKTIF = Ya`. Pemanggil luar tidak punya `triggerUid` → tidak melakukan apa-apa.

## 3. Autentikasi
- Username + PIN: Kasir 4–6 digit, **Admin wajib 6 digit** (`panjangPinMinimal_`); Admin dengan PIN lebih pendek
  ditandai `Ganti PIN = Ya` saat login berhasil sehingga wajib menggantinya. Simpan `SHA-256(salt + PIN)` (`Utilities.computeDigest`), salt acak per pengguna (`Utilities.getUuid()`).
- PIN pendek mudah di-brute-force **jika hash bocor** → Spreadsheet tidak boleh dibagikan ke kasir; kasir hanya diberi URL Web App.
- Batas percobaan: 5 gagal per username / 10 menit → `TERKUNCI`. Pesan gagal login sama untuk username salah maupun PIN salah.
  Cek batas, verifikasi, dan pencatatan gagal berjalan **di dalam `denganKunci_`** (login & ganti PIN): tanpa kunci,
  permintaan paralel membaca hitungan yang sama sehingga batas 5 bisa dilampaui berkali-kali lipat.
- Username Admin bawaan `admin` mudah ditebak dan URL Web App bisa diakses siapa saja yang memegangnya, jadi kekuatan
  PIN Admin adalah pertahanan utama: dengan 5 tebakan/10 menit, PIN 4 digit (10.000 kemungkinan) jauh lebih lemah
  daripada 6 digit (1.000.000). Setup Awal membuat PIN Admin acak 6 digit.
- Admin default dibuat Setup Awal: username `admin`, PIN **acak 6 digit** ditampilkan sekali di dialog Setup, `Ganti PIN = Ya`.
- PIN baru tidak boleh sama dengan PIN lama dan tidak boleh pola lemah (`000000`, `123456`, semua digit sama).

## 4. Sesi
- Token `Utilities.getUuid()`, disimpan di **ScriptProperties** `SESI_<token>` → `{u, r, exp}` (bukan CacheService: cache bisa
  dibuang Google kapan saja sehingga kasir tiba-tiba ter-logout). Berlaku 12 jam tanpa aktivitas; logout menghapus; sesi
  kedaluwarsa dibersihkan saat login. Role & status aktif tetap dibaca dari data pengguna terbaru setiap permintaan.
- Foto unggahan: hanya `data:image/(jpeg|webp|png);base64,…` ≤ 48.000 karakter yang diterima (`validasiDataFoto_`), dirender
  lewat `img.src` (bukan HTML), jadi tidak bisa menyisipkan skrip.
- Klien menyimpan token di `sessionStorage` (hilang saat tab ditutup).
- Setiap panggilan memeriksa ulang bahwa pengguna **masih Aktif** dan role terbaru (dari cache Pengguna berversi) — penonaktifan kasir langsung berlaku.
- Role & username **selalu** dari sesi server, tidak pernah dari argumen klien.

## 5. Otorisasi (ringkas, detail di `API.md`)
| Kemampuan | Kasir | Admin |
|---|---|---|
| Jual, cetak/cetak ulang struk, lihat daftar item (termasuk angka stok) | ✔ | ✔ |
| Buka/tutup shift sendiri, catat kas selama shift sendiri | ✔ | ✔ |
| Simpan/ubah/bayar/batalkan bill terbuka | ✔ | ✔ |
| Ubah harga massal | ✘ | ✔ |
| Catat kas toko tanpa shift, tutup shift kasir lain, riwayat shift & arus kas | ✘ | ✔ |
| Stok masuk, riwayat & stok menipis, daftar belanja | ✘ | ✔ |
| Tambah/ubah item, harga, resep, opname | ✘ | ✔ |
| Void, laporan, pengaturan, pengguna | ✘ | ✔ |
| Laporan keuangan, pindah uang, batal kas, cocokkan uang masuk, saldo awal | ✘ | ✔ |
| Backup otomatis (info, atur, backup sekarang) | ✘ | ✔ |
| Catat kas bertanggal mundur / dompet Bank | ✘ (selalu tunai & sekarang) | ✔ |

## 6. Validasi Input
- Semua validasi diulang di server (frontend hanya kenyamanan). Tolak field tak dikenal, tipe salah, angka non-finite/negatif.
- Harga, HPP, stok, nomor nota, tanggal transaksi, nama kasir **dihitung server**.
- Batas panjang teks (nama 100, catatan 200 karakter). Teks yang ditulis ke sheet melalui `amanSel_()` (cegah formula injection `=IMPORTXML(...)`).

## 7. Frontend
- Data dinamis dirender dengan `textContent` / `createElement`. **Dilarang** `innerHTML`, `insertAdjacentHTML`, atau template string HTML untuk data.
- URL foto hanya `https://`; dipasang via `img.src`, bukan HTML.
- Templating server: `<?!= include() ?>` hanya untuk file statis; satu-satunya data yang dicetak ke template adalah nama toko lewat `<?= ?>` (otomatis di-escape).
- Grafik SVG dibuat lewat `createElementNS` + `textContent`, sama aturannya dengan elemen HTML.
- Sumber eksternal hanya Google Fonts (CSS/font). Tidak ada skrip pihak ketiga (scan barcode memakai BarcodeDetector bawaan browser).
- RawBT: struk dikirim ke aplikasi lokal lewat tautan `intent:` dari ketukan pengguna; tidak ada server pihak ketiga.
- Kamera: hanya aktif selama modal scan terbuka dan dimatikan saat modal ditutup; foto barcode tidak diunggah ke mana pun.

## 8. Log & Error
- Jangan pernah menulis PIN, hash, salt, atau token ke `Logger`/`console`.
- Error tak terduga: klien hanya menerima `kode: 'SERVER'` + pesan umum; detail (tanpa data sensitif) ke `console.error`.
- Jejak audit bisnis ada di `Stok_Log`, `Harga_Log`, status `Transaksi`, `Kas` (pembatalan = `Status Batal` + alasan, tidak dihapus) — append-only.
- `BACKUP_GALAT_TERAKHIR` hanya memuat pesan galat (≤ 300 karakter), tidak pernah data pengguna.

## 9. Rahasia & Scope
- Proyek ini tidak memerlukan API key. Bila nanti perlu (payment API), simpan di `PropertiesService`, **bukan** di kode atau sheet.
- `oauthScopes` eksplisit di manifest: `spreadsheets.currentonly`, `script.container.ui`, `drive`, `script.scriptapp` (dua terakhir sejak v1.10.0 untuk backup harian). Ekspor PDF dibuat dari browser sehingga tidak butuh Drive.
- **Kenapa scope `drive` (bukan `drive.file`)**: backup memakai `DriveApp` (`getFileById(...).makeCopy`, `createFolder`, `getFolderById`, `setTrashed`). `DriveApp` tidak mendukung `drive.file` — hanya `drive` penuh yang mengizinkan salinan Spreadsheet toko sendiri. `script.scriptapp` dibutuhkan untuk membuat/menghapus trigger harian.
- **Risiko**: scope `drive` memberi kode akses baca-tulis ke seluruh Drive pemilik. Web App berjalan sebagai pemilik, jadi bug otorisasi di server berarti penyerang bertindak atas Drive pemilik, bukan hanya Spreadsheet. Mitigasi: kode Drive hanya ada di `Backup.js`, hanya dipanggil dari fungsi Admin (`infoBackup`, `aturBackup`, `backupSekarang`), handler trigger yang dijaga `triggerUid`, dan menu Spreadsheet; semua operasi Drive terbatas pada file Spreadsheet toko ini, folder backup yang dibuat sendiri (ID di `BACKUP_FOLDER_ID`), dan file ber-awalan `Backup POS ` di folder itu (hanya yang ini yang dibuang ke sampah saat rotasi). Tidak ada ID/jalur Drive dari klien.
- **Data backup privat**: file backup dibuat di Drive pemilik (tidak dibagikan, tidak pernah diberi tautan publik) dan berisi seluruh data toko termasuk hash PIN. Pemilik tidak boleh membagikan folder tersebut; kasir hanya diberi URL Web App. Nama folder/file memuat nama toko (dibersihkan dari karakter terlarang); `BACKUP_*` di ScriptProperties tidak berisi rahasia.
- **Langkah pemilik saat memperbarui ke versi dengan backup (v1.10.0+)**: buka Spreadsheet toko → menu **POS › Izinkan & tes backup** → setujui izin Google sekali → pastikan dialog "Backup berhasil" muncul → **baru** perbarui deployment Web App (Deploy › Manage deployments › New version). Bila urutan dibalik, deployment dengan scope baru belum disetujui dan Web App bisa gagal dimuat. Setelah itu aktifkan backup harian di Admin › Backup otomatis.
- Kode galat `IZIN`: izin Drive/trigger belum diberikan; pesan menuntun pemilik menjalankan menu di atas.

## 10. Aturan untuk AI Agent
- Jangan menghapus pengecekan token/role agar fitur "jalan".
- Jangan menambah fungsi publik baru tanpa mencantumkannya di `API.md` beserta role-nya.
- Jangan mempercayai nilai dari klien untuk harga, role, username, atau stok.
- Tanyakan bila perubahan bertentangan dengan dokumen ini.
