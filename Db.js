/**
 * Db.js — satu-satunya tempat yang menyentuh sheet dan cache.
 * Kolom dipetakan berdasarkan nama header, bukan nomor kolom.
 */

const VERSI = '1.11.0';

const SHEET = Object.freeze({
  ITEM: 'Item',
  RESEP: 'Resep',
  TRANSAKSI: 'Transaksi',
  DETAIL: 'Detail',
  STOK_LOG: 'Stok_Log',
  HARGA_LOG: 'Harga_Log',
  PENGGUNA: 'Pengguna',
  PENGATURAN: 'Pengaturan',
  KAS: 'Kas',
  SHIFT: 'Shift',
  BILL: 'Bill',
  FOTO: 'Foto_Item',
  COCOKKAN: 'Cocokkan',
  KARYAWAN: 'Karyawan',
  ABSEN: 'Absen',
});

// Sumber kebenaran header. Urutan hanya berlaku untuk sheet baru; kolom baru ditambah di ujung kanan.
const SKEMA = Object.freeze({
  // Golongan: Makanan / Minuman (Menu & Bahan) atau Keduanya (Bahan) — menyaring bahan saat menyusun resep.
  Item: ['ID', 'Kode', 'Nama', 'Tipe', 'Kategori', 'Satuan', 'Harga Beli', 'Harga Jual', 'Stok', 'Stok Min', 'Lacak Stok', 'Aktif', 'Foto', 'Golongan'],
  // Qty = jumlah bahan untuk satu kali masak sebanyak `Porsi` porsi (kosong = 1). Per porsi = Qty / Porsi.
  Resep: ['ID Menu', 'ID Bahan', 'Qty', 'Porsi'],
  Transaksi: ['No Nota', 'Tanggal', 'Kasir', 'Subtotal', 'Diskon', 'Pajak', 'Total', 'Metode', 'Status', 'Referensi', 'Bayar', 'Kembalian', 'Catatan'],
  Detail: ['No Nota', 'ID Item', 'Nama', 'Qty', 'Harga', 'Subtotal', 'HPP Satuan'],
  Stok_Log: ['Tanggal', 'ID Item', 'Nama', 'Jenis', 'Qty', 'Stok Sesudah', 'Ref', 'Kasir/User', 'Keterangan'],
  Harga_Log: ['Tanggal', 'ID Item', 'Harga Beli Lama', 'Harga Beli Baru', 'Harga Jual Lama', 'Harga Jual Baru', 'User'],
  Pengguna: ['Username', 'Nama', 'PIN Hash', 'Salt', 'Role', 'Aktif', 'Ganti PIN'],
  Pengaturan: ['Kunci', 'Nilai'],
  // Dompet: 'Tunai' | 'Bank' (kosong = Tunai) | 'Potong gaji' (kasbon dikembalikan lewat potong gaji: tanpa uang bergerak).
  // Status: '' aktif | 'Batal'. Ref: ID pasangan pada pindah uang antar dompet; pada pembayaran gaji per periode: 'ID@dari..sampai'.
  // Karyawan: ID karyawan untuk kasbon / bayar gaji.
  Kas: ['ID', 'Tanggal', 'Jenis', 'Kategori', 'Jumlah', 'Keterangan', 'User', 'Shift', 'Dompet', 'Status', 'Ref', 'Karyawan'],
  Shift: ['ID', 'Kasir', 'Buka', 'Modal Awal', 'Tutup', 'Jumlah Transaksi', 'Penjualan Tunai', 'Penjualan Non Tunai',
    'Kas Masuk', 'Kas Keluar', 'Kas Seharusnya', 'Kas Fisik', 'Selisih', 'Status', 'Catatan'],
  Bill: ['ID', 'Nama', 'Items', 'Catatan', 'Status', 'Dibuat', 'Diperbarui', 'Kasir', 'No Nota'],
  // Foto produk (data URL JPEG kecil) disimpan di Spreadsheet agar ikut tersalin bersama toko.
  Foto_Item: ['ID Item', 'Data', 'Diperbarui'],
  // Uang QRIS/Transfer yang benar-benar masuk per hari × metode; Potongan = Penjualan − Diterima (MDR/admin). Tanggal = teks.
  Cocokkan: ['Tanggal', 'Metode', 'Penjualan', 'Diterima', 'Potongan', 'User', 'Dicatat'],
  // Username = tautan opsional ke akun Pengguna (untuk mengisi absen dari shift kasir). Aktif: Ya | Tidak.
  Karyawan: ['ID', 'Nama', 'Username', 'Tarif S1', 'Tarif S2', 'Tarif Lembur', 'Urutan', 'Aktif'],
  // Satu baris per (Tanggal, Karyawan). Tanggal = teks yyyy-MM-dd. S1/S2 = 0|1, Lembur = jam. Nominal = gaji hari itu (tersimpan, tak ikut berubah bila tarif naik).
  Absen: ['ID', 'Tanggal', 'Karyawan', 'S1', 'S2', 'Lembur', 'Nominal', 'Keterangan', 'Dibuat', 'Diubah'],
});

// Kolom baru yang boleh belum ada di toko lama (belum Setup Awal ulang); ditambahkan otomatis saat pertama ditulis.
const SKEMA_OPSIONAL = Object.freeze({ Resep: ['Porsi'], Item: ['Golongan'], Kas: ['Dompet', 'Status', 'Ref', 'Karyawan'] });

const CACHE_TTL = 600; // 10 menit
const CACHE_POTONGAN = 50000; // karakter per kunci, aman di bawah batas 100 KB

// ---------- Baca / tulis tabel ----------

function ambilSheet_(nama) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(nama);
  if (!sheet) throw galat_('SERVER', 'Sheet "' + nama + '" belum ada. Jalankan menu POS > Setup Awal.');
  return sheet;
}

/** Susun objek tabel dari baris header + data; memastikan semua kolom SKEMA ada. */
function susunTabel_(nama, sheet, barisHeader, baris) {
  const header = barisHeader.map(function (h) { return String(h).trim(); });
  const kol = {};
  header.forEach(function (h, i) { if (h && !(h in kol)) kol[h] = i; });
  const opsional = SKEMA_OPSIONAL[nama] || [];
  SKEMA[nama].forEach(function (h) {
    if (!(h in kol) && opsional.indexOf(h) === -1) throw galat_('SERVER', 'Kolom "' + h + '" tidak ada di sheet ' + nama + '. Jalankan menu POS > Setup Awal.');
  });
  return { nama: nama, sheet: sheet, header: header, kol: kol, baris: baris, lebar: header.length };
}

/**
 * Baca seluruh sheet sekali. baris[i] berada di baris sheet ke-(i + 2).
 * Baris kosong TIDAK dibuang agar indeks tetap sama dengan nomor baris sheet;
 * pemakai melewati baris yang kolom kuncinya kosong.
 */
function bacaTabel_(nama) {
  const sheet = ambilSheet_(nama);
  const nilai = sheet.getDataRange().getValues();
  return susunTabel_(nama, sheet, nilai[0] || [], nilai.slice(1));
}

/** Seperti bacaTabel_, tetapi null bila sheet belum dibuat (mis. Setup Awal versi baru belum dijalankan). */
function bacaTabelBilaAda_(nama) {
  return SpreadsheetApp.getActive().getSheetByName(nama) ? bacaTabel_(nama) : null;
}

/**
 * Hanya baca header (tanpa data). Untuk sheet append-only yang terus membesar
 * (Transaksi, Detail, Stok_Log, Harga_Log) saat hanya perlu menambah baris.
 */
function bacaHeader_(nama) {
  const sheet = ambilSheet_(nama);
  const lebar = Math.max(sheet.getLastColumn(), 1);
  return susunTabel_(nama, sheet, sheet.getRange(1, 1, 1, lebar).getValues()[0], []);
}

/**
 * Telusuri sheet append-only dari baris terbawah ke atas, dibaca per blok (bukan per baris).
 * fn(row, idx, tabel) mengembalikan false untuk berhenti. idx = indeks data (baris sheet = idx + 2).
 * Dipakai untuk riwayat/transaksi: data kronologis, yang dicari hampir selalu yang terbaru.
 */
function telusuriMundur_(nama, fn, ukuranBlok) {
  const t = bacaHeader_(nama);
  const blok = ukuranBlok || 2000;
  for (let akhir = t.sheet.getLastRow(); akhir >= 2; akhir -= blok) {
    const awal = Math.max(2, akhir - blok + 1);
    const rows = t.sheet.getRange(awal, 1, akhir - awal + 1, t.lebar).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (fn(rows[i], awal + i - 2, t) === false) return t;
    }
  }
  return t;
}

/**
 * Cari baris berdasarkan kolom kunci tanpa membaca seluruh sheet: baca kolom kunci saja (1 panggilan),
 * lalu bila `ambilData`, baca blok baris min..maks yang cocok (1 panggilan). Untuk sheet berisi sel besar (Foto_Item).
 * → { tabel (header saja), idx: {kunci: indeksData}, baris: {kunci: row} }
 */
function cariBarisMenurutKunci_(nama, kolomKunci, daftarKunci, ambilData) {
  const t = bacaHeader_(nama);
  const akhir = t.sheet.getLastRow();
  const hasil = { tabel: t, idx: {}, baris: {} };
  if (akhir < 2 || !daftarKunci.length) return hasil;
  const dicari = {};
  daftarKunci.forEach(function (k) { dicari[String(k)] = true; });
  const kunci = t.sheet.getRange(2, t.kol[kolomKunci] + 1, akhir - 1, 1).getValues();
  let min = Infinity;
  let maks = -1;
  kunci.forEach(function (r, i) {
    const k = String(r[0]).trim();
    if (dicari[k] && !(k in hasil.idx)) {
      hasil.idx[k] = i;
      min = Math.min(min, i);
      maks = Math.max(maks, i);
    }
  });
  if (ambilData && maks >= 0) {
    const rows = t.sheet.getRange(min + 2, 1, maks - min + 1, t.lebar).getValues();
    Object.keys(hasil.idx).forEach(function (k) { hasil.baris[k] = rows[hasil.idx[k] - min]; });
  }
  return hasil;
}

/** Pastikan sheet ada (dibuat dengan header SKEMA bila belum) tanpa harus menjalankan Setup Awal ulang. */
function pastikanSheet_(nama) {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName(nama)) siapkanSheet_(ss, nama);
}

function keObjek_(tabel, row) {
  const o = {};
  tabel.header.forEach(function (h, i) { if (h) o[h] = row[i]; });
  return o;
}

/**
 * Susun array baris sesuai urutan header sheet dari objek {namaKolom: nilai}.
 * Teks lama dari `dasar` dibaca tanpa apostrof, jadi dilindungi ulang dengan amanSel_
 * agar tidak berubah menjadi formula/angka saat ditulis kembali.
 */
function keBaris_(tabel, obj, dasar) {
  const row = dasar
    ? dasar.map(function (v) { return typeof v === 'string' ? amanSel_(v) : v; })
    : new Array(tabel.lebar).fill('');
  Object.keys(obj).forEach(function (k) {
    if (k in tabel.kol) row[tabel.kol[k]] = obj[k];
  });
  return row;
}

function tambahBaris_(tabel, rows) {
  if (!rows.length) return;
  const awal = tabel.sheet.getLastRow() + 1;
  tabel.sheet.getRange(awal, 1, rows.length, tabel.lebar).setValues(rows);
}

/** Tambah baris dari objek {namaKolom: nilai}; aman walau urutan kolom sheet berbeda. */
function tambahObjek_(tabel, objek) {
  tambahBaris_(tabel, objek.map(function (o) { return keBaris_(tabel, o); }));
}

function tulisBaris_(tabel, idx, row) {
  tabel.sheet.getRange(idx + 2, 1, 1, tabel.lebar).setValues([row]);
}

function tulisSel_(tabel, idx, namaKolom, nilai) {
  tabel.sheet.getRange(idx + 2, tabel.kol[namaKolom] + 1).setValue(nilai);
}

/** Tulis ulang satu kolom untuk semua baris data dalam satu panggilan. */
function tulisKolom_(tabel, namaKolom, nilaiPerBaris) {
  if (!nilaiPerBaris.length) return;
  tabel.sheet
    .getRange(2, tabel.kol[namaKolom] + 1, nilaiPerBaris.length, 1)
    .setValues(nilaiPerBaris.map(function (v) { return [v]; }));
}

/**
 * Tulis ulang semua baris data dalam satu setValues. `tabel.baris` harus berisi nilai MENTAH (seperti hasil getValues,
 * tanpa apostrof): semua teks dilindungi amanSel_ tepat sekali di sini.
 */
function tulisSemuaBaris_(tabel) {
  if (!tabel.baris.length) return;
  tabel.sheet.getRange(2, 1, tabel.baris.length, tabel.lebar).setValues(tabel.baris.map(function (r) {
    const row = r.slice(0, tabel.lebar);
    while (row.length < tabel.lebar) row.push('');
    return row.map(function (v) { return typeof v === 'string' ? amanSel_(v) : v; });
  }));
}

/**
 * Tulis ulang seluruh baris data dari `tabel.baris` (nilai MENTAH; teks dilindungi sekali di tulisSemuaBaris_) lalu
 * kosongkan sisa baris bila tabel menyusut dari `jumlahLama` baris. Dipakai tabel kecil yang perlu hapus/ubah baris (Karyawan, Absen).
 */
function tulisUlangTabel_(tabel, jumlahLama) {
  tulisSemuaBaris_(tabel);
  const sisa = jumlahLama - tabel.baris.length;
  if (sisa > 0) tabel.sheet.getRange(2 + tabel.baris.length, 1, sisa, tabel.lebar).clearContent();
}

/** Ganti seluruh isi data (tanpa header). Dipakai untuk tabel kecil seperti Resep. */
function gantiIsiTabel_(tabel, rows) {
  const lama = tabel.baris.length;
  if (rows.length) tabel.sheet.getRange(2, 1, rows.length, tabel.lebar).setValues(rows);
  if (lama > rows.length) {
    tabel.sheet.getRange(2 + rows.length, 1, lama - rows.length, tabel.lebar).clearContent();
  }
}

/**
 * Teks dari pengguna diberi awalan apostrof: Sheets menyimpannya sebagai teks apa adanya.
 * Mencegah formula injection (=IMPORTXML...) dan konversi otomatis (kode "00123" jadi angka 123).
 */
function amanSel_(teks) {
  const s = teks === null || teks === undefined ? '' : String(teks);
  return s === '' ? '' : "'" + s;
}

// ---------- Cache berversi ----------

function props_() {
  return PropertiesService.getScriptProperties();
}

function versiCache_(nama) {
  return props_().getProperty('VER_' + nama) || '1';
}

/** Invalidasi: naikkan versi, kunci lama kedaluwarsa sendiri. */
function naikkanVersi_(nama) {
  props_().setProperty('VER_' + nama, String(Number(versiCache_(nama)) + 1));
}

function cacheAmbilJson_(kunci) {
  const cache = CacheService.getScriptCache();
  const jumlah = cache.get(kunci + ':n');
  if (!jumlah) return null;
  const kunciPotongan = [];
  for (let i = 0; i < Number(jumlah); i++) kunciPotongan.push(kunci + ':' + i);
  const potongan = cache.getAll(kunciPotongan);
  let teks = '';
  for (let i = 0; i < kunciPotongan.length; i++) {
    if (potongan[kunciPotongan[i]] === undefined) return null;
    teks += potongan[kunciPotongan[i]];
  }
  return JSON.parse(teks);
}

function cacheSimpanJson_(kunci, obj) {
  const teks = JSON.stringify(obj);
  const isi = {};
  let n = 0;
  for (let i = 0; i < teks.length; i += CACHE_POTONGAN) {
    isi[kunci + ':' + n] = teks.slice(i, i + CACHE_POTONGAN);
    n++;
  }
  isi[kunci + ':n'] = String(n);
  try {
    CacheService.getScriptCache().putAll(isi, CACHE_TTL);
  } catch (e) {
    // Cache hanya percepatan; gagal simpan tidak boleh menggagalkan permintaan.
    console.warn('Gagal menyimpan cache ' + kunci);
  }
}

/** Ambil dari cache berversi, atau hitung dengan fnMuat lalu simpan. */
function denganCache_(nama, fnMuat) {
  const kunci = nama + ':v' + versiCache_(nama);
  const ada = cacheAmbilJson_(kunci);
  if (ada !== null) return ada;
  const baru = fnMuat();
  cacheSimpanJson_(kunci, baru);
  return baru;
}
