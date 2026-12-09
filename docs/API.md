# API.md

## 1. Mekanisme
- Tidak ada REST. Frontend memanggil fungsi server lewat `google.script.run`, dibungkus `api(nama, ...args)` → Promise.
- **Setiap fungsi top-level tanpa akhiran `_` otomatis bisa dipanggil siapa pun yang punya URL.** Daftar di bawah adalah
  satu-satunya fungsi publik yang boleh ada (+ `doGet`, `onOpen`, `include` (hanya Css/Js), `setupAwal`, `contohData`, `jalankanTes`).

## 2. Bentuk Respons
```js
{ ok: true,  data: <any> }
{ ok: false, kode: 'VALIDASI', pesan: 'Qty harus lebih dari 0' }
```
| kode | Arti | Reaksi frontend |
|---|---|---|
| `SESI_HABIS` | token tidak valid/kedaluwarsa | ke layar login |
| `WAJIB_GANTI_PIN` | harus ganti PIN dulu | ke form ganti PIN |
| `AKSES_DITOLAK` | role tidak cukup | toast |
| `VALIDASI` | input salah | toast / tandai field |
| `STOK_KURANG` | stok tidak cukup (pesan menyebut item) | toast, keranjang tetap |
| `TIDAK_ADA` | data tidak ditemukan | toast |
| `TERKUNCI` | terlalu banyak login gagal | toast |
| `SIBUK` | gagal mendapat kunci 10 dtk | toast "coba lagi" |
| `SHIFT_TUTUP` | wajib buka kasir, tapi shift belum dibuka | pesan + banner "Buka kasir" |
| `KONFLIK` | bill diubah/dibayar/dibatalkan di perangkat lain (versi usang) | pesan + muat ulang daftar bill |
| `IZIN` | izin Google (Drive) belum diberikan pemilik — hanya dari fungsi backup | pesan menuntun: pemilik jalankan POS › Izinkan & tes backup |
| `SERVER` | error tak terduga (detail tidak dikirim) | toast umum |

`kode` adalah **tambahan** dari spek (spek hanya `{ok, pesan}`); tetap kompatibel.

## 3. Aturan Data Lintas Klien–Server
- Tidak boleh ada `Date` di nilai kembalian (google.script.run mengubah hasil menjadi `null`). Kirim `'2026-09-27 14:05'` / ISO string.
- Tanggal masuk dari klien: `'YYYY-MM-DD'`, diparse di server sesuai zona waktu toko.
- Angka dari klien divalidasi `Number.isFinite`; **harga & HPP tidak pernah diterima dari klien.**

## 4. Daftar Fungsi
Role: `P` = publik (tanpa token), `K` = Kasir & Admin, `A` = Admin saja. Fase = kapan dibuat.

| Fungsi | Role | Fase | Input → Output (`data`) |
|---|---|---|---|
| `login(username, pin)` | P | 1 | → `{token, nama, role, wajibGantiPin}`. Admin ber-PIN < 6 digit → `wajibGantiPin: true` (ditandai di sheet) |
| `logout(token)` | K | 1 | → `true` |
| `infoSesi(token)` | K | 1 | → `{username, nama, role, wajibGantiPin}` |
| `gantiPin(token, pinLama, pinBaru)` * | K | 1 | → `true` (satu-satunya fungsi yang lolos saat wajib ganti PIN). PIN baru: Kasir 4–6 digit, Admin 6 digit |
| `muatAwal(token)` * | K | 1 | → `{toko, sesi, items, kategori, jumlahMenipis, shiftAktif}`; items = aktif & bukan Bahan, tiap item membawa `porsiTersedia` (lihat `listItem`); `toko` memuat `fitur` (jenis usaha) & saldo awal; `jumlahMenipis` 0 untuk Kasir; `shiftAktif` = `{id, buka}` atau null |
| `getPengaturan(token)` | K | 1 | → `{nama, alamat, telepon, footer, lebarStruk, mode, fitur:{mode, resep, bill, tipeBoleh[]}, pajakPersen, prefixNota, izinkanStokMinus, wajibBukaKasir, zonaWaktu, saldoAwalTunai, saldoAwalBank, saldoAwalPersediaan, tanggalMulaiKeuangan, versi}`; `mode` = Retail (Toko barang) / F&B (Kafe) / Campuran |
| `simpanPengaturan(token, obj)` | A | 2 | bentuk sama dengan `getPengaturan` (tanpa `versi`) → pengaturan baru; langsung berlaku (cache di-invalidasi). Kunci keuangan `saldoAwalTunai`, `saldoAwalBank`, `saldoAwalPersediaan` (≥ 0), `tanggalMulaiKeuangan` (`YYYY-MM-DD` atau kosong) hanya disimpan bila dikirim |
| `listPengguna(token)` * | A | 2 | → `[{username, nama, role, aktif, gantiPin}]` (tanpa hash/salt) |
| `simpanPengguna(token, user)` * | A | 2 | `{baru, username, nama, role, aktif, resetPin}` → `{pengguna, pinSementara}`; `pinSementara` hanya ada untuk pengguna baru/reset PIN. Tidak bisa menonaktifkan/menurunkan diri sendiri; minimal 1 Admin aktif |
| `listItem(token, filter)` | K | 1 | `{q, tipe, kategori, aktif}` → `[item]` + `menipis` + `porsiTersedia` (hanya Menu dilacak: jumlah porsi utuh dari bahan terlacak paling sedikit, stok negatif = 0; `null` bila tanpa resep/bahan terlacak); Admin juga `hargaBeli`, `margin` (Kasir: hanya item aktif, tanpa harga beli) |
| `simpanItem(token, item)` | A | 1 | `item.golongan` opsional (lihat DATABASE.md); tanpa `ID` = baru → item tersimpan; catat Harga_Log bila harga berubah. Mode Retail: item **baru** bertipe Menu/Bahan ditolak (`VALIDASI`); item lama tetap bisa disimpan |
| `setAktifItem(token, id, aktif)` | A | 1 | → item |
| `ubahHargaMassal(token, {kategori, tipe, mode, nilai, bulat, pratinjau})` * | A | 4 | `mode` persen (−90..500) / nominal; `bulat` 0/100/500/1000 (ke atas); `pratinjau` = tidak menyimpan → `{perubahan:[{id, nama, kategori, lama, baru}], disimpan}`; tercatat di Harga_Log |
| `imporItem(token, {teks, mode, buatBarcode, pratinjau})` * | A | 5 | `teks` = tabel tempel Excel/CSV (tab/`;`/`,`; baris 1 judul, maks 1000 baris; kolom dikenali lewat sinonim, **Nama** wajib; mode Retail: baris Menu/Bahan baru → aksi `Galat`). `mode` `tambah` (nama sudah ada dilewati) / `perbarui` (hanya kolom yang ada di tabel yang ditimpa). → `{disimpan, kolom, baru, diperbarui, dilewati, galat, laporan:[{baris, nama, aksi, pesan}]}`; perubahan harga ke Harga_Log, stok awal ke Stok_Log |
| `ringkasPersediaan(token)` * | A | 5 | → `{nilai, jumlahItem, perKategori:[{kategori, nilai, jumlah}]}` = Σ stok × harga beli (item aktif, dilacak, bukan Menu, stok > 0) |
| `labelItem(token, {ids, buatKode})` * | A | 5 | maks 300 ID → `[{id, nama, harga, satuan, kode, bits}]`; `bits` = 95 modul EAN-13 ("1"=batang) untuk digambar SVG; `buatKode` mengisi kolom Kode yang kosong dengan EAN-13 awalan 200 (di dalam kunci) |
| `unggahFotoItem(token, id, dataUrl)` * | A | 7 | `dataUrl` = JPEG/WebP/PNG base64 ≤ 48.000 karakter (dikecilkan di browser) → `{id, foto:'foto:<versi>'}`; sheet `Foto_Item` dibuat otomatis |
| `hapusFotoItem(token, id)` * | A | 7 | → `{id, foto:''}`; data di `Foto_Item` dikosongkan |
| `ambilFotoItem(token, ids[])` * | K | 7 | maks 24 ID → `{idItem: dataUrl}` hanya untuk item ber-penanda foto; cache server 6 jam per versi |
| `riwayatHarga(token, id)` | A | 2 | → `[{tanggal, hargaBeliLama, hargaBeliBaru, hargaJualLama, hargaJualBaru, user}]` terbaru dulu, maks 100 |
| `getResep(token, idMenu)` | A | 1 | → `{baris:[{idBahan, nama, satuan, qty (sekali masak), qtyPorsi, hargaBeli, biaya}], porsi, hpp (per porsi)}` |
| `simpanResep(token, idMenu, baris[], porsi?)` | A | 1 | `[{idBahan, qty}]` qty untuk sekali masak; `porsi` bulat 1–500 (bawaan 1) → `{baris, porsi, hpp}` |
| `stokMasuk(token, {idItem, qty, hargaBeli?, ref?, ket?})` | A | 2 | → `{idItem, nama, stok, hargaBeli, hppMenuBerubah}`; `hargaBeli` kosong = harga tetap; Menu ditolak |
| `opname(token, [{idItem, stokFisik}], ket)` | A | 2 | → `[{idItem, nama, satuan, stokLama, stokFisik, selisih}]`; selisih 0 tidak dicatat |
| `listStokLog(token, filter)` | A | 2 | `{idItem?, jenis?, dari?, sampai?, limit≤500}` → `{baris:[{tanggal, idItem, nama, jenis, qty, stokSesudah, ref, user, ket}], penuh, rentang}`; default hari ini |
| `listStokMenipis(token)` | A | 2 | → `[item]` aktif, dilacak, bukan Menu, `stok ≤ stokMin`; paling kritis dulu |
| `buatTransaksi(token, trx)` | K | 1 | lihat §5 → nota lengkap. Opsional `idBill` + `versiBill`: bill ditutup (Dibayar + No Nota) dalam kunci yang sama |
| `getNota(token, noNota)` | K | 1 | → nota lengkap (cetak ulang) |
| `listTransaksi(token, filter)` | K | 2 | `{q?, dari?, sampai?, kasir?, status?}` → `{baris:[{noNota, tanggal, kasir, total, metode, status}], ringkas:{jumlah, total, batal}, penuh, rentang}`. Kasir: filter diabaikan, selalu miliknya hari ini |
| `voidTransaksi(token, noNota, alasan)` | A | 2 | alasan wajib → nota berstatus Batal; stok dikembalikan sesuai baris `Jual` di Stok_Log nota itu |
| `laporanRingkas(token, {dari, sampai})` | A | 3 | maks 366 hari → `{kas:{biaya, pendapatanLain, perKategori[]}, labaBersih, jumlah, omzet, penjualanBersih, diskon, pajak, hpp, labaKotor, margin, rataRata, batal:{jumlah,total}, perHari[], perMetode[], perKasir[{kasir,nama,jumlah,total}], perJam[24], terlaris[≤10], perItem[≤200], rentang}`. `terlaris[]` & `perItem[]` = `{idItem, nama, qty, omzet, hpp, laba}`; `perItem` juga `margin` (laba/omzet, `null` bila omzet 0), `tipe`, `kategori`, urut laba terbesar, laba sebelum diskon nota |
| `dashboard(token)` * | A | 3 | → `{tanggal, hariIni, kemarin, perMetodeHariIni, tujuhHari[7], perJam[24], terlaris[≤5] (+`hpp`), menipis:{jumlah,daftar[≤5]}, terakhir[≤5], penyiapan, perhatian[]}`. `perhatian` = `[{jenis, tingkat:'bahaya'\|'peringatan'\|'info', judul, ket, tujuan:'stok'\|'kas'\|'bill'\|'cocokkan'}]` urut paling mendesak (stok habis, shift yang dibuka sebelum hari ini, stok menipis, bill terbuka, penjualan QRIS/Transfer 31 hari terakhir yang belum dicocokkan = `info`); shift hari ini tidak dimunculkan |
| `laporanTerlaris(token, {dari, sampai, limit})` | A | 3 | limit ≤ 100 → `[{idItem, nama, qty, omzet, hpp, laba}]` urut qty |
| `infoShift(token)` * | K | 4 | → `{wajibBukaKasir, kategori:{Masuk[],Keluar[]}, kategoriKas:[{nama, jenis, kelompok}], pecahan[], shift}`; `kategoriKas` = pilihan berkelompok (tanpa Pindah uang); `shift` = rekap berjalan milik sendiri (+ `kas[]`) atau null |
| `bukaShift(token, {modalAwal, catatan})` * | K | 4 | satu shift terbuka per pengguna → rekap shift |
| `catatKas(token, {jenis, kategori, jumlah, keterangan, tanggal?, dompet?})` * | K | 4 | Kasir wajib punya shift terbuka (`SHIFT_TUTUP`), selalu tunai & waktu sekarang; Admin boleh tanpa shift (kas toko), plus `tanggal` `YYYY-MM-DD` (maks hari ini, maks 400 hari ke belakang) & `dompet` `Tunai`/`Bank`. Kategori harus ada di `DAFTAR_KATEGORI_KAS` atau nama lama; "Lainnya" wajib keterangan → `{id, tanggal, jenis, kategori, kelompok, dompet, jumlah, keterangan, user, shift, status}`. Hanya kas Tunai bertanggal sekarang yang ikut rekap laci shift terbuka; kas Bank & tanggal mundur tidak |
| `tutupShift(token, {kasFisik}` atau `{pecahan}`, `catatan, idShift?)` * | K | 4 | `idShift` hanya Admin (menutup shift kasir lain) → rekap + `kasFisik`, `selisih`; angka disimpan sebagai snapshot |
| `getShift(token, id)` * | K | 4 | Kasir hanya shift sendiri → rekap (berjalan bila masih terbuka) |
| `listShift(token, {dari, sampai})` * | A | 4 | → `{baris[], rentang}`; shift terbuka selalu ikut tampil |
| `listKas(token, {dari, sampai, jenis?, sertakanBatal?})` * | A | 4 | → `{baris[≤300], ringkas:{masuk, keluar, biaya, pendapatanLain, perKategori[]}, penuh, rentang}`; baris memuat `kelompok`, `dompet`, `status`, `ref`; entri Batal disembunyikan kecuali `sertakanBatal: true`; `ringkas` tidak menghitung Batal & pindah uang |
| `listBill(token)` * | K | 4 | → bill terbuka `[{id, nama, catatan, items[{idItem, qty, nama, harga, satuan}], jumlahItem, estimasi, dibuat, diperbarui, versi, kasir}]` (harga terbaru, sebelum diskon/pajak) |
| `simpanBill(token, {id?, versi?, nama, items, catatan})` * | K | 4 | tanpa `id` = bill baru; dengan `id` wajib `versi` terbaru (`KONFLIK` bila usang). Stok TIDAK dipotong → bill |
| `batalBill(token, id, versi)` * | K | 4 | status Batal (baris tidak dihapus) → `true` |
| `eksporLaporan(token, {dari, sampai})` * | A | 3 | membuat sheet baru `Lap <dari> sd <sampai>` di Spreadsheet toko → `{nama, url}`. PDF dibuat dari browser (Cetak › Simpan sebagai PDF) |

| `daftarBelanja(token)` | A | 10 | → `{baris:[{id, nama, satuan, stok, stokMin, qty, hargaBeli, biaya}], total, info:{namaToko, tanggal}, teks}` dari item aktif yang menipis (`susunDaftarBelanja_`: target = 2 × stok minimum, qty = target − stok; stok minimum 0 dilewati; satuan utuh dibulatkan ke atas, kg/g/l/ml 1 desimal; biaya = qty × harga beli). `teks` = daftar polos untuk salin/WhatsApp |
| `infoBackup(token)` | A | 10 | → `{aktif, simpan, terakhir, galatTerakhir, folderUrl, daftar:[{nama, waktu, url}≤5], perluIzin}` |
| `aturBackup(token, {aktif, simpan?})` | A | 10 | `simpan` 3–60 (bawaan 14, kosong = tetap). `aktif` benar = pasang trigger harian pukul 23 (zona toko), salah = copot → `infoBackup`. Galat `IZIN` bila izin Drive/trigger belum diberikan |
| `backupSekarang(token)` | A | 10 | salin Spreadsheet ke folder Drive pemilik di dalam kunci, buang backup tertua melebihi `simpan` → `infoBackup`. Galat `IZIN` bila izin belum diberikan |
| `jalankanBackupTerjadwal(e)` | — | 10 | **handler trigger**, bukan API klien: tidak melakukan apa pun kecuali `e.triggerUid` = `BACKUP_TRIGGER_UID` dan `BACKUP_AKTIF` = `Ya`; galat dicatat ke `BACKUP_GALAT_TERAKHIR` |
| `izinkanDanTesBackup()` | — | 10 | menu POS › Izinkan & tes backup (hanya dari Spreadsheet): membuat satu backup agar pemilik menyetujui scope Drive |
| `laporanKeuangan(token, {dari, sampai})` | A | 11 | maks 366 hari → `{periode:{dari, sampai, satuan:'hari'\|'bulan'}, toko, ringkasan:{penjualanBersih, labaKotor, totalBeban, labaBersih, kasMasuk, kasKeluar, saldoKasAkhir, belumCocok}, labaRugi:{penjualanKotor, diskon, penjualanBersih, pajak, hpp, labaKotor, pendapatanLain[{nama,nilai}], totalPendapatanLain, beban[{nama,nilai,persen}], potonganMdr, totalBeban, labaBersih}, arusKas:{kasAwal, kegiatan:[{kode:'OPERASI'\|'INVESTASI'\|'PENDANAAN', nama, baris[{label,nilai}], total}], kenaikan, kasAkhir}, dompet:[{id, nama, awal, masuk, keluar, akhir}], penjualanPerMetode[], rincian:[{kunci, label, penjualan, hpp, beban, labaBersih, kasMasuk, kasKeluar}], pengeluaran[≤500], catatan[]}`. Membaca sheet sekali; data sebelum `TANGGAL_MULAI_KEUANGAN` diabaikan |
| `pindahUang(token, {dari, ke, jumlah, tanggal?, keterangan?})` | A | 11 | `dari`/`ke` = `Tunai`/`Bank` (tidak boleh sama), `jumlah` > 0 → `{ref, dari, ke, jumlah, baris[2]}`; dua baris Kas (Keluar di asal, Masuk di tujuan) kategori sistem "Pindah uang", `Ref` sama. Tidak memengaruhi laba maupun total arus kas |
| `batalKas(token, id, alasan)` | A | 11 | id & alasan (≤150) wajib → `{id, ids[], status:'Batal'}`; baris tidak dihapus (Status `Batal`, alasan ditambahkan ke Keterangan); pasangan pindah uang (Ref sama) ikut batal. `TIDAK_ADA` bila ID tak ada, `VALIDASI` bila sudah batal. Snapshot shift yang sudah ditutup tidak berubah |
| `daftarCocokkan(token, {dari?, sampai?})` | A | 11 | bawaan 31 hari terakhir → `{baris:[{tanggal, metode, jumlahNota, penjualan, diterima, potongan, persen, status:'belum'\|'cocok'\|'berubah'}], belum, totalPotongan, rentang}`; hanya penjualan QRIS/Transfer bukan Batal per hari × metode. `berubah` = penjualan berubah (mis. void) sesudah dicocokkan |
| `simpanCocokkan(token, [{tanggal, metode, diterima}])` | A | 11 | maks 200 baris; `metode` QRIS/Transfer; `0 ≤ diterima ≤ penjualan` hari itu, semua divalidasi dulu (semua atau tidak sama sekali); upsert ke sheet `Cocokkan` → `{tersimpan, baris[{tanggal, metode, penjualan, diterima, potongan}], totalPotongan}` |

| `listKaryawan(token)` | A | 17 | → `{baris:[{id, nama, username, namaAkun, tarifS1, tarifS2, tarifLembur, urutan, aktif}], pengguna:[{username, nama, role}] (akun aktif yang bisa ditautkan), adaAbsen}`. Sheet belum ada = daftar kosong |
| `simpanKaryawan(token, {id?, nama, username?, tarifS1, tarifS2, tarifLembur, urutan?, aktif?})` | A | 17 | tanpa `id` = baru (ID `KRY-001`…); tarif dibulatkan ≥ 0; `nama` wajib & unik (tak peka huruf besar); `username` harus akun Pengguna & hanya tertaut ke satu karyawan → karyawan. Sheet dibuat otomatis |
| `hapusKaryawan(token, id)` | A | 17 | → `{id, dihapus, dinonaktifkan, pesan}`; bila sudah dipakai absen/kas hanya dinonaktifkan (laporan lama tetap benar) |
| `absenHarian(token, tanggal?)` | A | 17 | kosong = hari ini; tidak boleh di masa depan, maks 400 hari mundur → `{tanggal, baris:[{karyawan, nama, aktif, s1, s2, lembur, nominal, keterangan, tersimpan, dariShift:{s1,s2}\|null, tertaut, tarif:{s1,s2,lembur}}], total}` untuk semua karyawan aktif + nonaktif yang punya absen hari itu. `dariShift` = usulan dari Shift kasir (karyawan bertautan akun): dibuka sebelum 14:00 → S1, selain itu S2; shift pagi yang ditutup sesudah 18:00 / lewat tengah malam → S1 + S2 (`usulanAbsenDariShift_`) |
| `simpanAbsen(token, tanggal, [{karyawan, s1, s2, lembur, keterangan?}])` | A | 17 | maks 200 baris; s1/s2 = 0/1, lembur 0–24 jam (2 desimal); semua divalidasi dulu lalu upsert/hapus dalam satu kunci. Baris S1=S2=lembur=0 menghapus absen yang ada. `Nominal` = tarif saat ini hanya bila jam baru/berubah (simpan ulang tanpa perubahan jam mempertahankan nominal) → seperti `absenHarian` + `{tersimpan, dihapus}` |
| `rekapGaji(token, {dari?, sampai?})` | A | 17 | bawaan awal bulan s/d hari ini, maks 366 hari → `{dari, sampai, baris:[{karyawan, nama, aktif, s1, s2, lembur, gaji, sudahDibayar, kasbon, sisaGaji, potongKasbon, dibayarBersih}], total:{…}, adaKaryawan}` (`rekapGaji_`, Logika.js). Rumus: `gaji` = Σ nominal absen periode; `sudahDibayar` = Σ bayar gaji + Σ kasbon kembali cara GAJI **yang dibebankan ke periode** (tanggal kas, atau akhir periode bila lewat `bayarGajiPeriode`); `kasbon` = saldo kasbon s/d `sampai`; `sisaGaji` = gaji − sudahDibayar; `potongKasbon` = max(0, min(kasbon, saldo kasbon saat ini, sisaGaji)); `dibayarBersih` = sisaGaji − potongKasbon (negatif = kelebihan bayar). Nonaktif tampil hanya bila ada angka |
| `bayarGajiPeriode(token, {karyawan, dari, sampai, tanggal?, dompet?})` | A | 17 | menghitung ulang di server di dalam kunci, lalu menulis maks dua baris Kas berpasangan (`Ref` = `<ID pertama>@dari..sampai`): `Bayar gaji karyawan` (`dibayarBersih`, dari `dompet`) dan `Kasbon dikembalikan` cara GAJI (`potongKasbon`, Dompet `Potong gaji`). Keterangan "Gaji <nama> <periode>". Panggilan berikutnya (sisa 0) tidak menulis apa-apa → `{karyawan, nama, dari, sampai, tanggal, gaji, sisaGaji, dibayar, potongKasbon, ditulis, pesan, entri[]}` |
| `bayarGaji(token, {karyawan, jumlah, tanggal?, dompet?, keterangan?})` | A | 17 | bayar gaji manual (mis. uang muka), kelompok GAJI_BAYAR, tanpa periode → `{karyawan, nama, entri, kasbonSaldo}` |
| `kasbon(token, {karyawan, jumlah, tanggal?, dompet?, keterangan?})` | A | 17 | uang keluar kelompok KASBON (bukan biaya); karyawan nonaktif ditolak. Tanggal/dompet seperti `catatKas` Admin → `{karyawan, nama, entri, kasbonSaldo}` |
| `kasbonKembali(token, {karyawan, jumlah, cara?:'TUNAI'\|'GAJI', tanggal?, dompet?, keterangan?})` | A | 17 | kelompok KASBON_KEMBALI; `TUNAI` (bawaan) = uang masuk ke dompet; `GAJI` = dipotong gaji: Dompet `Potong gaji`, tanpa uang bergerak, tidak memengaruhi saldo dompet maupun laci. Tidak boleh melebihi saldo kasbon (`VALIDASI`) |
| `saldoKasbon(token)` | A | 17 | → `{baris:[{karyawan, nama, aktif, diberi, kembali, saldo}], total:{diberi, kembali, saldo}, riwayat:[≤40 {id, tanggal, karyawan, nama, kategori, kelompok, jenis, dompet, jumlah, keterangan, status}]}` |

Kas karyawan (`Bayar gaji karyawan`, `Kasbon karyawan`, `Kasbon dikembalikan`) adalah kategori sistem: **tidak** bisa dipilih lewat `catatKas` (`VALIDASI`), tidak muncul di `infoShift`, tetapi tampil di `listKas` (`kelompok` GAJI_BAYAR / KASBON / KASBON_KEMBALI, `karyawan`) dan bisa dibatalkan dengan `batalKas` (pasangan ber-`Ref` sama ikut batal).
`laporanKeuangan` bertambah: `ringkasan.pajakBelumDisetor` (= saldo akun PAJAK di neraca; berkurang oleh kategori kas Keluar "Setor pajak penjualan", kelompok `PAJAK`), `ringkasan.gajiBelumDibayar`, `ringkasan.kasbonBeredar`, `labaRugi.gajiAbsen`; baris beban "Gaji karyawan (dari absen)" dan baris arus kas operasi "Pembayaran gaji karyawan" / "Kasbon karyawan" / "Pengembalian kasbon". `dashboard.perhatian` bertambah butir `{jenis:'gaji', tingkat:'info', tujuan:'karyawan'}`.

`*` = tambahan dari spek, dibutuhkan untuk fitur yang sudah disebut spek (ganti PIN, kelola pengguna, ekspor, muat awal).

## 5. `buatTransaksi`
Request:
```js
{ items: [{ idItem: 'ITM-0001', qty: 2 }],
  diskon: { jenis: 'nominal' | 'persen', nilai: 5000 },
  metode: 'Tunai' | 'QRIS' | 'Transfer',
  bayar: 50000, referensi: '', catatan: '' }
```
Validasi server: items tidak kosong, idItem ada & aktif & bukan Bahan, qty > 0 (maks 3 desimal), item duplikat digabung,
diskon 0..subtotal (persen 0..100), Tunai: bayar ≥ total; non-Tunai: bayar = total.

Respons `data` (juga dipakai `getNota`):
```js
{ noNota, tanggal: '2026-09-27 14:05', kasir, items: [{nama, qty, harga, subtotal}],
  subtotal, diskon, pajak, total, metode, bayar, kembalian, referensi, catatan, status,
  toko: { nama, alamat, telepon, footer, lebarStruk },
  stokBaru: { 'ITM-0001': 8 },     // untuk memperbarui grid tanpa reload
  teks: ['   Toko Contoh', ...] }     // baris struk polos (32/48 kolom) untuk printer thermal (RawBT)
```

`laporanKeuangan` bertambah (v1.12, jurnal & neraca; field lama tidak berubah, urutan field baru di belakang):
- `neraca:{tanggal (=sampai), aset[{akun,nama,nilai}], totalAset, kewajiban[{akun,nama,nilai}], totalKewajiban, modal[{nama,nilai}] (Modal pemilik, Ambil uang pemilik (negatif), Laba ditahan (sebelum periode ini), Laba periode ini), totalModal, seimbang (|selisih|<1), selisih}`; akun bernilai 0 tidak ada (kas tunai & bank selalu).
- `jurnal:[{tanggal:'yyyy-MM-dd', sumber:'SALDO_AWAL'|'PENJUALAN'|'MDR'|'KAS'|'PINDAH'|'ABSEN', ref, keterangan, baris:[{akun, nama, d, k}]}]` — entri dalam periode, terurut tanggal, maks 1000 (`jurnalPenuh:true` bila terpotong; neraca tetap dari semua entri). Kode akun: `KAS_TUNAI, BANK, PERSEDIAAN, PERALATAN, KASBON, UTANG_GAJI, PAJAK, MODAL, PRIVE, PENJUALAN, HPP, PDPT_LAIN:<kategori>, BEBAN:<kategori>` (+ `PINDAH_TRANSIT` hanya bila pasangan pindah uang tak lengkap).
- `persediaanFisik:{nilai, selisih}` — nilai stok saat ini (stok × harga beli, `hitungPersediaan_`) dan selisihnya terhadap saldo `PERSEDIAAN` pembukuan (fisik − pembukuan).
`getPengaturan`/`simpanPengaturan` bertambah `saldoAwalPersediaan` (kunci sheet `SALDO_AWAL_PERSEDIAAN`, hanya disimpan bila dikirim).
