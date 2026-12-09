/**
 * Logika.js — fungsi murni. DILARANG memanggil SpreadsheetApp, CacheService, dsb. di file ini
 * agar semuanya bisa dites lewat jalankanTes() (dan Node di lokal).
 * Error bisnis dilempar dengan galat_() dari Code.js.
 */

const TIPE = Object.freeze(['Barang', 'Bahan', 'Menu']);
const METODE = Object.freeze(['Tunai', 'QRIS', 'Transfer']);
const MAKS_BARIS_KERANJANG = 200;
const MAKS_BARIS_RESEP = 50;
const MAKS_PORSI_RESEP = 500;

// ---------- Angka ----------

function bulatUang_(n) {
  return Math.round(Number(n) || 0);
}

/** Qty boleh desimal (kg, liter); dibulatkan 3 desimal untuk menghindari 0.30000000000000004. */
function bulatQty_(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function angka_(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function margin_(hargaJual, hargaBeli) {
  if (!(hargaJual > 0)) return null;
  return Math.round(((hargaJual - hargaBeli) / hargaJual) * 1000) / 1000;
}

// ---------- Validasi umum ----------

function teksBersih_(v, maks, namaField, wajib) {
  const s = v === null || v === undefined ? '' : String(v).trim();
  if (wajib && !s) throw galat_('VALIDASI', namaField + ' wajib diisi.');
  if (s.length > maks) throw galat_('VALIDASI', namaField + ' maksimal ' + maks + ' karakter.');
  return s;
}

function angkaBersih_(v, namaField, opsi) {
  const o = opsi || {};
  const n = v === '' || v === null || v === undefined ? (o.bawaan !== undefined ? o.bawaan : NaN) : Number(v);
  if (!Number.isFinite(n)) throw galat_('VALIDASI', namaField + ' harus berupa angka.');
  if (o.min !== undefined && n < o.min) throw galat_('VALIDASI', namaField + ' minimal ' + o.min + '.');
  if (o.lebihDari !== undefined && !(n > o.lebihDari)) throw galat_('VALIDASI', namaField + ' harus lebih dari ' + o.lebihDari + '.');
  if (o.maks !== undefined && n > o.maks) throw galat_('VALIDASI', namaField + ' maksimal ' + o.maks + '.');
  return n;
}

function validPin_(pin) {
  return typeof pin === 'string' && /^\d{4,6}$/.test(pin);
}

/**
 * Panjang PIN minimal per peran. Admin 6 digit: username bawaan "admin" mudah ditebak dan URL Web App bisa dibuka
 * siapa saja yang memegangnya, jadi PIN Admin adalah pertahanan utama (lihat docs/SECURITY.md).
 */
function panjangPinMinimal_(role) {
  return role === 'Admin' ? 6 : 4;
}

/** PIN lemah: semua digit sama, atau berurutan naik/turun (1234, 654321). */
function pinLemah_(pin) {
  if (/^(\d)\1+$/.test(pin)) return true;
  let naik = true;
  let turun = true;
  for (let i = 1; i < pin.length; i++) {
    const d = Number(pin[i]) - Number(pin[i - 1]);
    if (d !== 1) naik = false;
    if (d !== -1) turun = false;
  }
  return naik || turun;
}

// ---------- Item ----------

/** Nomor ID berikutnya: ITM-0001, ITM-0002, ... (lebih dari 4 digit bila > 9999). */
function idItemBerikut_(daftarId) {
  let maks = 0;
  daftarId.forEach(function (id) {
    const m = /^ITM-(\d+)$/.exec(String(id));
    if (m) maks = Math.max(maks, Number(m[1]));
  });
  return 'ITM-' + String(maks + 1).padStart(4, '0');
}

/**
 * Barcode EAN-13 dari 12 digit pertama (digit ke-13 = checksum GS1).
 * Awalan 200–299 adalah rentang "in-store" GS1: aman untuk kode internal toko, tidak bentrok dengan produk asli.
 */
function ean13_(dua12) {
  const d = String(dua12);
  if (!/^\d{12}$/.test(d)) throw galat_('VALIDASI', 'EAN-13 butuh 12 digit.');
  let jumlah = 0;
  for (let i = 0; i < 12; i++) jumlah += Number(d[i]) * (i % 2 ? 3 : 1);
  return d + ((10 - (jumlah % 10)) % 10);
}

/** Bersihkan input form item. Mengembalikan objek siap simpan atau melempar VALIDASI. */
function normalisasiItem_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data item tidak valid.');
  const tipe = String(input.tipe || '');
  if (TIPE.indexOf(tipe) === -1) throw galat_('VALIDASI', 'Tipe harus Barang, Bahan, atau Menu.');
  const foto = teksBersih_(input.foto, 500, 'Foto');
  // "foto:<versi>" = penanda foto yang diunggah (datanya di sheet Foto_Item); selain itu harus URL https.
  if (foto && !/^https:\/\/\S+$/.test(foto) && !/^foto:\d+$/.test(foto)) throw galat_('VALIDASI', 'URL foto harus diawali https://');
  const item = {
    id: input.id ? String(input.id) : '',
    kode: teksBersih_(input.kode, 50, 'Kode'),
    nama: teksBersih_(input.nama, 100, 'Nama', true),
    tipe: tipe,
    kategori: teksBersih_(input.kategori, 50, 'Kategori'),
    satuan: teksBersih_(input.satuan, 20, 'Satuan') || 'pcs',
    hargaBeli: bulatUang_(angkaBersih_(input.hargaBeli, 'Harga beli', { min: 0, bawaan: 0 })),
    hargaJual: bulatUang_(angkaBersih_(input.hargaJual, 'Harga jual', { min: 0, bawaan: 0 })),
    stokAwal: bulatQty_(angkaBersih_(input.stokAwal, 'Stok awal', { min: 0, bawaan: 0 })),
    stokMin: bulatQty_(angkaBersih_(input.stokMin, 'Stok minimum', { min: 0, bawaan: 0 })),
    lacak: input.lacak === true || input.lacak === 'Ya',
    aktif: input.aktif === undefined ? true : input.aktif === true || input.aktif === 'Ya',
    foto: foto,
  };
  item.golongan = normalisasiGolongan_(tipe, input.golongan);
  if (tipe === 'Bahan') item.hargaJual = 0;
  if (tipe !== 'Bahan' && !(item.hargaJual > 0)) throw galat_('VALIDASI', 'Harga jual wajib diisi untuk ' + tipe + '.');
  // Stok menu tidak dipakai (yang dipotong adalah bahan di resep).
  if (tipe === 'Menu') item.stokAwal = 0;
  return item;
}

// ---------- Golongan (makanan / minuman) ----------

const GOLONGAN_MENU = ['Makanan', 'Minuman'];
const GOLONGAN_BAHAN = ['Makanan', 'Minuman', 'Keduanya'];

/** Golongan hanya berlaku untuk Menu (Makanan/Minuman) dan Bahan (+ Keduanya); Barang selalu kosong. */
function normalisasiGolongan_(tipe, golongan) {
  const g = String(golongan || '').trim();
  if (!g || tipe === 'Barang') return '';
  const boleh = tipe === 'Menu' ? GOLONGAN_MENU : GOLONGAN_BAHAN;
  if (boleh.indexOf(g) === -1) throw galat_('VALIDASI', 'Golongan ' + tipe + ' harus ' + boleh.join(' / ') + '.');
  return g;
}

/**
 * Golongan efektif: kolom Golongan bila diisi; bila kosong ditebak dari kategori ("Bahan Minuman", "Makanan", …)
 * agar data lama langsung tersaring tanpa diisi ulang.
 */
function golonganItem_(tipe, golongan, kategori) {
  if (tipe === 'Barang') return '';
  const g = String(golongan || '').trim();
  if ((tipe === 'Menu' ? GOLONGAN_MENU : GOLONGAN_BAHAN).indexOf(g) !== -1) return g;
  const k = String(kategori || '').toLowerCase();
  const minum = /minum/.test(k);
  const makan = /makan/.test(k);
  if (minum && !makan) return 'Minuman';
  if (makan && !minum) return 'Makanan';
  return '';
}

/** HPP 1 porsi menu = jumlah (harga beli bahan x qty resep). */
function hitungHppMenu_(barisResep, petaItem) {
  let total = 0;
  barisResep.forEach(function (r) {
    const bahan = petaItem[r.idBahan];
    if (bahan) total += bahan.hargaBeli * r.qty;
  });
  return bulatUang_(total);
}

/**
 * Hitung ulang HPP semua menu yang punya resep.
 * Mengembalikan [{id, lama, baru}] hanya untuk menu yang HPP-nya berubah.
 */
function hppMenuBerubah_(petaItem, petaResep) {
  const hasil = [];
  Object.keys(petaResep).forEach(function (idMenu) {
    const menu = petaItem[idMenu];
    if (!menu || menu.tipe !== 'Menu' || !petaResep[idMenu].length) return;
    const baru = hitungHppMenu_(petaResep[idMenu], petaItem);
    if (baru !== menu.hargaBeli) hasil.push({ id: idMenu, lama: menu.hargaBeli, baru: baru });
  });
  return hasil;
}

/** Validasi baris resep dari klien terhadap daftar item. */
function normalisasiResep_(idMenu, baris, petaItem) {
  const menu = petaItem[idMenu];
  if (!menu) throw galat_('TIDAK_ADA', 'Menu tidak ditemukan.');
  if (menu.tipe !== 'Menu') throw galat_('VALIDASI', 'Resep hanya untuk item bertipe Menu.');
  if (!Array.isArray(baris)) throw galat_('VALIDASI', 'Data resep tidak valid.');
  if (baris.length > MAKS_BARIS_RESEP) throw galat_('VALIDASI', 'Resep maksimal ' + MAKS_BARIS_RESEP + ' bahan.');
  const sudah = {};
  return baris.map(function (b) {
    const idBahan = String((b && b.idBahan) || '');
    const bahan = petaItem[idBahan];
    if (!bahan) throw galat_('VALIDASI', 'Bahan ' + idBahan + ' tidak ditemukan.');
    if (bahan.tipe === 'Menu') throw galat_('VALIDASI', bahan.nama + ' bertipe Menu, tidak bisa jadi bahan.');
    if (sudah[idBahan]) throw galat_('VALIDASI', bahan.nama + ' tercantum lebih dari sekali.');
    sudah[idBahan] = true;
    const qty = bulatQty_(angkaBersih_(b.qty, 'Qty ' + bahan.nama, { lebihDari: 0 }));
    if (!(qty > 0)) throw galat_('VALIDASI', 'Qty ' + bahan.nama + ' terlalu kecil.');
    return { idBahan: idBahan, qty: qty };
  });
}

/** Jumlah porsi yang dihasilkan satu resep (bilangan bulat 1–500; kosong = 1). */
function normalisasiPorsi_(porsi) {
  if (porsi === undefined || porsi === null || porsi === '') return 1;
  const n = angkaBersih_(porsi, 'Jumlah porsi', { min: 1, maks: MAKS_PORSI_RESEP });
  if (Math.floor(n) !== n) throw galat_('VALIDASI', 'Jumlah porsi harus bilangan bulat.');
  return n;
}

/** Qty bahan untuk 1 porsi dari qty satu kali masak. Tidak dibulatkan di sini agar HPP & potong stok tetap teliti. */
function qtyPerPorsi_(qtyMasak, porsi) {
  return qtyMasak / (porsi > 0 ? porsi : 1);
}

// ---------- Transaksi ----------

/** Bersihkan input transaksi dari klien (belum menyentuh data item). */
function normalisasiTransaksi_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data transaksi tidak valid.');
  if (!Array.isArray(input.items) || !input.items.length) throw galat_('VALIDASI', 'Keranjang masih kosong.');
  if (input.items.length > MAKS_BARIS_KERANJANG) throw galat_('VALIDASI', 'Keranjang terlalu banyak baris.');
  const metode = String(input.metode || '');
  if (METODE.indexOf(metode) === -1) throw galat_('VALIDASI', 'Metode bayar tidak dikenal.');
  const d = input.diskon || {};
  const jenisDiskon = d.jenis === 'persen' ? 'persen' : 'nominal';
  const nilaiDiskon = angkaBersih_(d.nilai, 'Diskon', { min: 0, bawaan: 0, maks: jenisDiskon === 'persen' ? 100 : undefined });
  return {
    items: gabungQty_(input.items),
    diskon: { jenis: jenisDiskon, nilai: nilaiDiskon },
    metode: metode,
    bayar: metode === 'Tunai' ? angkaBersih_(input.bayar, 'Uang bayar', { min: 0 }) : 0,
    referensi: teksBersih_(input.referensi, 50, 'Referensi'),
    catatan: teksBersih_(input.catatan, 200, 'Catatan'),
  };
}

/** Gabungkan item yang sama dan validasi qty. */
function gabungQty_(items) {
  const urutan = [];
  const qty = {};
  items.forEach(function (b) {
    const id = String((b && b.idItem) || '');
    if (!id) throw galat_('VALIDASI', 'Ada item tanpa ID di keranjang.');
    const q = bulatQty_(angkaBersih_(b.qty, 'Qty', { lebihDari: 0 }));
    if (!(q > 0)) throw galat_('VALIDASI', 'Qty terlalu kecil.');
    if (!(id in qty)) {
      urutan.push(id);
      qty[id] = 0;
    }
    qty[id] = bulatQty_(qty[id] + q);
  });
  return urutan.map(function (id) { return { idItem: id, qty: qty[id] }; });
}

function hitungDiskon_(subtotal, diskon) {
  if (!diskon || !(diskon.nilai > 0)) return 0;
  const nilai = diskon.jenis === 'persen' ? bulatUang_((subtotal * diskon.nilai) / 100) : bulatUang_(diskon.nilai);
  if (nilai > subtotal) throw galat_('VALIDASI', 'Diskon melebihi subtotal.');
  return nilai;
}

/**
 * Hitung seluruh angka transaksi. Harga & HPP diambil dari petaItem (sheet), bukan dari klien.
 * trx = hasil normalisasiTransaksi_. pajakPersen dari Pengaturan.
 */
function hitungTransaksi_(trx, petaItem, pajakPersen) {
  const baris = trx.items.map(function (b) {
    const it = petaItem[b.idItem];
    if (!it) throw galat_('TIDAK_ADA', 'Item ' + b.idItem + ' tidak ditemukan. Muat ulang daftar item.');
    if (!it.aktif) throw galat_('VALIDASI', it.nama + ' sudah tidak aktif. Hapus dari keranjang.');
    if (it.tipe === 'Bahan') throw galat_('VALIDASI', it.nama + ' adalah bahan dan tidak dijual.');
    return {
      idItem: it.id,
      nama: it.nama,
      qty: b.qty,
      harga: it.hargaJual,
      subtotal: bulatUang_(it.hargaJual * b.qty),
      hppSatuan: it.hargaBeli,
    };
  });
  const subtotal = baris.reduce(function (s, b) { return s + b.subtotal; }, 0);
  const diskon = hitungDiskon_(subtotal, trx.diskon);
  const dpp = subtotal - diskon;
  const pajak = bulatUang_((dpp * (Number(pajakPersen) || 0)) / 100);
  const total = dpp + pajak;
  let bayar = total;
  let kembalian = 0;
  if (trx.metode === 'Tunai') {
    bayar = bulatUang_(trx.bayar);
    if (bayar < total) throw galat_('VALIDASI', 'Uang bayar kurang ' + formatRupiahTeks_(total - bayar) + '.');
    kembalian = bayar - total;
  }
  return { baris: baris, subtotal: subtotal, diskon: diskon, pajak: pajak, total: total, bayar: bayar, kembalian: kembalian };
}

/**
 * Kebutuhan stok per item: Barang dipotong langsung, Menu memotong bahan resepnya.
 * Bahan yang dipakai beberapa menu DIJUMLAHKAN agar pengecekan stok tidak lolos.
 */
function hitungKebutuhanStok_(baris, petaItem, petaResep) {
  const butuh = {};
  function tambah(id, qty) {
    butuh[id] = bulatQty_((butuh[id] || 0) + qty);
  }
  baris.forEach(function (b) {
    const it = petaItem[b.idItem];
    if (!it || !it.lacak) return;
    if (it.tipe === 'Menu') {
      (petaResep[it.id] || []).forEach(function (r) {
        const bahan = petaItem[r.idBahan];
        if (bahan && bahan.lacak) tambah(bahan.id, r.qty * b.qty);
      });
    } else {
      tambah(it.id, b.qty);
    }
  });
  return butuh;
}

/**
 * Jumlah porsi utuh yang masih bisa dibuat dari stok bahan. Hanya bahan yang dilacak dihitung;
 * null bila resep kosong atau tidak ada bahan yang dilacak. Stok negatif dihitung 0.
 */
function porsiTersedia_(barisResep, petaItem) {
  let min = null;
  (barisResep || []).forEach(function (r) {
    const bahan = petaItem[r.idBahan];
    if (!bahan || !bahan.lacak || !(r.qty > 0)) return;
    const n = Math.floor(bulatQty_(Math.max(0, bahan.stok) / r.qty + 1e-9));
    if (min === null || n < min) min = n;
  });
  return min;
}

/** Daftar item yang stoknya tidak cukup. Kosong = aman. */
function cekStok_(butuh, petaItem, izinkanMinus) {
  if (izinkanMinus) return [];
  const kurang = [];
  Object.keys(butuh).forEach(function (id) {
    const it = petaItem[id];
    if (it && it.stok < butuh[id]) {
      kurang.push({ id: id, nama: it.nama, satuan: it.satuan, butuh: butuh[id], ada: it.stok });
    }
  });
  return kurang;
}

function pesanStokKurang_(kurang) {
  return 'Stok tidak cukup: ' + kurang.map(function (k) {
    return k.nama + ' (butuh ' + formatAngkaTeks_(k.butuh) + ' ' + k.satuan + ', tersedia ' + formatAngkaTeks_(k.ada) + ')';
  }).join('; ') + '.';
}

// ---------- Stok ----------

const JENIS_STOK = Object.freeze(['Masuk', 'Keluar', 'Opname', 'Jual', 'Void', 'Koreksi']);
const MAKS_BARIS_OPNAME = 500;

function normalisasiStokMasuk_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data stok masuk tidak valid.');
  const idItem = String(input.idItem || '').trim();
  if (!idItem) throw galat_('VALIDASI', 'Pilih item terlebih dahulu.');
  const qty = bulatQty_(angkaBersih_(input.qty, 'Qty', { lebihDari: 0 }));
  if (!(qty > 0)) throw galat_('VALIDASI', 'Qty terlalu kecil.');
  const adaHarga = input.hargaBeli !== '' && input.hargaBeli !== null && input.hargaBeli !== undefined;
  return {
    idItem: idItem,
    qty: qty,
    hargaBeli: adaHarga ? bulatUang_(angkaBersih_(input.hargaBeli, 'Harga beli', { min: 0 })) : null,
    ref: teksBersih_(input.ref, 50, 'No. faktur'),
    ket: teksBersih_(input.ket, 200, 'Keterangan'),
  };
}

/** Selisih opname per item: stok fisik − stok sistem. */
function hitungOpname_(baris, petaItem) {
  if (!Array.isArray(baris) || !baris.length) throw galat_('VALIDASI', 'Belum ada stok fisik yang diisi.');
  if (baris.length > MAKS_BARIS_OPNAME) throw galat_('VALIDASI', 'Maksimal ' + MAKS_BARIS_OPNAME + ' item per opname.');
  const sudah = {};
  return baris.map(function (b) {
    const id = String((b && b.idItem) || '');
    const it = petaItem[id];
    if (!it) throw galat_('TIDAK_ADA', 'Item ' + id + ' tidak ditemukan.');
    if (it.tipe === 'Menu') throw galat_('VALIDASI', it.nama + ' bertipe Menu; stoknya tidak dihitung.');
    if (sudah[id]) throw galat_('VALIDASI', it.nama + ' tercantum lebih dari sekali.');
    sudah[id] = true;
    const fisik = bulatQty_(angkaBersih_(b.stokFisik, 'Stok fisik ' + it.nama, { min: 0 }));
    return { idItem: id, nama: it.nama, satuan: it.satuan, stokLama: it.stok, stokFisik: fisik, selisih: bulatQty_(fisik - it.stok) };
  });
}

// ---------- Tanggal ----------

function validTanggal_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Rentang 'YYYY-MM-DD' (inklusif). Kosong = hari ini. Dibandingkan sebagai string. */
function rentangTanggal_(dari, sampai, hariIni) {
  const a = dari ? String(dari) : hariIni;
  const b = sampai ? String(sampai) : a > hariIni ? a : hariIni;
  if (!validTanggal_(a) || !validTanggal_(b)) throw galat_('VALIDASI', 'Format tanggal harus YYYY-MM-DD.');
  if (a > b) throw galat_('VALIDASI', 'Tanggal awal tidak boleh setelah tanggal akhir.');
  return { dari: a, sampai: b };
}

/** Geser tanggal 'YYYY-MM-DD' sebanyak n hari (aritmetika UTC, bebas zona waktu). */
function geserHari_(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Semua tanggal dari..sampai (inklusif). */
function daftarHari_(dari, sampai) {
  const hasil = [];
  for (let h = dari; h <= sampai && hasil.length <= 366; h = geserHari_(h, 1)) hasil.push(h);
  return hasil;
}

const MAKS_HARI_LAPORAN = 366;

function rentangLaporan_(dari, sampai, hariIni) {
  const r = rentangTanggal_(dari, sampai, hariIni);
  if (daftarHari_(r.dari, r.sampai).length > MAKS_HARI_LAPORAN) {
    throw galat_('VALIDASI', 'Rentang laporan maksimal ' + MAKS_HARI_LAPORAN + ' hari.');
  }
  return r;
}

// ---------- Laporan ----------

/**
 * Agregasi penjualan. Transaksi Batal tidak dihitung ke penjualan/laba (hanya di `batal`).
 * trx:    [{noNota, hari:'YYYY-MM-DD', jam:0-23, kasir, metode, status, subtotal, diskon, pajak, total}]
 * detail: [{noNota, idItem, nama, qty, subtotal, hpp}]  (hpp = HPP satuan yang disalin saat transaksi)
 * Laba kotor = (subtotal − diskon) − HPP. Pajak bukan pendapatan toko, jadi tidak masuk laba.
 */
function ringkasPenjualan_(trx, detail, rentang) {
  const lunas = {};
  const batal = { jumlah: 0, total: 0 };
  trx.forEach(function (t) {
    if (t.status === 'Batal') {
      batal.jumlah++;
      batal.total += t.total;
    } else {
      lunas[t.noNota] = t;
    }
  });

  const hppNota = {};
  const perItem = {};
  detail.forEach(function (d) {
    if (!lunas[d.noNota]) return;
    const hpp = bulatUang_(d.hpp * d.qty);
    hppNota[d.noNota] = (hppNota[d.noNota] || 0) + hpp;
    const it = perItem[d.idItem] || (perItem[d.idItem] = { idItem: d.idItem, nama: d.nama, qty: 0, omzet: 0, hpp: 0, laba: 0 });
    it.qty = bulatQty_(it.qty + d.qty);
    it.omzet += d.subtotal;
    it.hpp += hpp;
    it.laba += d.subtotal - hpp;
  });

  const hari = {};
  daftarHari_(rentang.dari, rentang.sampai).forEach(function (h) { hari[h] = { tanggal: h, jumlah: 0, omzet: 0, laba: 0 }; });
  const metode = {};
  METODE.forEach(function (m) { metode[m] = { metode: m, jumlah: 0, total: 0 }; });
  const kasir = {};
  const jam = [];
  for (let j = 0; j < 24; j++) jam.push({ jam: j, jumlah: 0, omzet: 0 });

  const r = { jumlah: 0, omzet: 0, penjualanBersih: 0, diskon: 0, pajak: 0, hpp: 0, labaKotor: 0 };
  Object.keys(lunas).forEach(function (no) {
    const t = lunas[no];
    const bersih = t.subtotal - t.diskon;
    const laba = bersih - (hppNota[no] || 0);
    r.jumlah++;
    r.omzet += t.total;
    r.penjualanBersih += bersih;
    r.diskon += t.diskon;
    r.pajak += t.pajak;
    r.hpp += hppNota[no] || 0;
    r.labaKotor += laba;
    if (hari[t.hari]) {
      hari[t.hari].jumlah++;
      hari[t.hari].omzet += t.total;
      hari[t.hari].laba += laba;
    }
    const m = metode[t.metode] || (metode[t.metode] = { metode: t.metode, jumlah: 0, total: 0 });
    m.jumlah++;
    m.total += t.total;
    const k = kasir[t.kasir] || (kasir[t.kasir] = { kasir: t.kasir, jumlah: 0, total: 0 });
    k.jumlah++;
    k.total += t.total;
    if (jam[t.jam]) {
      jam[t.jam].jumlah++;
      jam[t.jam].omzet += t.total;
    }
  });

  r.margin = r.penjualanBersih > 0 ? Math.round((r.labaKotor / r.penjualanBersih) * 1000) / 1000 : null;
  r.rataRata = r.jumlah ? bulatUang_(r.omzet / r.jumlah) : 0;
  r.batal = batal;
  r.rentang = rentang;
  r.perHari = Object.keys(hari).sort().map(function (h) { return hari[h]; });
  r.perMetode = Object.keys(metode).map(function (m) { return metode[m]; });
  r.perKasir = Object.keys(kasir).map(function (k) { return kasir[k]; }).sort(function (a, b) { return b.total - a.total; });
  r.perJam = jam;
  r.terlaris = Object.keys(perItem).map(function (id) { return perItem[id]; })
    .sort(function (a, b) { return b.qty - a.qty || b.omzet - a.omzet; });
  r.perItem = rincianPerItem_(perItem, 200);
  return r;
}

/**
 * Rincian laba per item dari peta {idItem: {idItem, nama, qty, omzet, hpp, laba}}.
 * Margin = laba / omzet item (null bila omzet 0), laba sebelum diskon nota. Urut laba terbesar; dipotong `batas`.
 */
function rincianPerItem_(perItem, batas) {
  return Object.keys(perItem).map(function (id) {
    const it = perItem[id];
    return {
      idItem: it.idItem, nama: it.nama, qty: it.qty, omzet: it.omzet, hpp: it.hpp, laba: it.laba,
      margin: it.omzet > 0 ? Math.round((it.laba / it.omzet) * 1000) / 1000 : null,
    };
  }).sort(function (a, b) { return b.laba - a.laba || b.omzet - a.omzet || (a.nama < b.nama ? -1 : 1); })
    .slice(0, batas || 200);
}

// ---------- Struk teks (printer thermal ESC/POS lewat RawBT) ----------

/** Lebar kolom karakter printer thermal: 58 mm = 32, 80 mm = 48 (font A standar). */
function kolomStruk_(lebarMm) {
  return Number(lebarMm) === 80 ? 48 : 32;
}

function potongTeks_(s, n) {
  const t = String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) : t;
}

/** Pecah teks menjadi baris <= n karakter di batas kata (kata yang terlalu panjang dipotong). */
function bungkusTeks_(s, n) {
  const kata = String(s || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const baris = [];
  let kini = '';
  kata.forEach(function (k) {
    while (k.length > n) {
      if (kini) { baris.push(kini); kini = ''; }
      baris.push(k.slice(0, n));
      k = k.slice(n);
    }
    if (!k) return;
    if (!kini) kini = k;
    else if ((kini + ' ' + k).length <= n) kini += ' ' + k;
    else { baris.push(kini); kini = k; }
  });
  if (kini) baris.push(kini);
  return baris;
}

function tengahTeks_(s, n) {
  const t = potongTeks_(s, n);
  return ' '.repeat(Math.floor((n - t.length) / 2)) + t;
}

/** "Kiri ........ kanan" tepat n karakter; kiri dipotong bila perlu. */
function kiriKananTeks_(kiri, kanan, n) {
  const b = potongTeks_(kanan, n);
  const a = potongTeks_(kiri, Math.max(n - b.length - 1, 0));
  return a + ' '.repeat(Math.max(n - a.length - b.length, 1)) + b;
}

/** Struk sebagai baris teks polos (tanpa kode printer) untuk printer thermal. */
function strukTeks_(nota, kolom) {
  const n = kolom;
  const t = nota.toko || {};
  const garis = '-'.repeat(n);
  const rp = function (x) { return formatAngkaTeks_(bulatUang_(x)); };
  const baris = [];
  bungkusTeks_(t.nama, n).forEach(function (b) { baris.push(tengahTeks_(b, n)); });
  bungkusTeks_(t.alamat, n).forEach(function (b) { baris.push(tengahTeks_(b, n)); });
  if (t.telepon) baris.push(tengahTeks_('Telp. ' + t.telepon, n));
  baris.push(garis);
  baris.push(kiriKananTeks_('No', nota.noNota, n));
  baris.push(kiriKananTeks_('Tanggal', nota.tanggal, n));
  baris.push(kiriKananTeks_('Kasir', nota.kasir, n));
  if (nota.status === 'Batal') baris.push(tengahTeks_('*** DIBATALKAN ***', n));
  baris.push(garis);
  (nota.items || []).forEach(function (i) {
    bungkusTeks_(i.nama, n).forEach(function (b) { baris.push(b); });
    baris.push(kiriKananTeks_('  ' + formatAngkaTeks_(i.qty) + ' x ' + rp(i.harga), rp(i.subtotal), n));
  });
  baris.push(garis);
  baris.push(kiriKananTeks_('Subtotal', rp(nota.subtotal), n));
  if (nota.diskon) baris.push(kiriKananTeks_('Diskon', '-' + rp(nota.diskon), n));
  if (nota.pajak) baris.push(kiriKananTeks_('Pajak', rp(nota.pajak), n));
  baris.push(kiriKananTeks_('TOTAL', 'Rp ' + rp(nota.total), n));
  baris.push(kiriKananTeks_(nota.metode, rp(nota.bayar), n));
  if (nota.metode === 'Tunai') baris.push(kiriKananTeks_('Kembalian', rp(nota.kembalian), n));
  if (nota.referensi) baris.push(kiriKananTeks_('Ref', nota.referensi, n));
  if (nota.catatan) bungkusTeks_('Catatan: ' + nota.catatan, n).forEach(function (b) { baris.push(b); });
  baris.push(garis);
  bungkusTeks_(t.footer, n).forEach(function (b) { baris.push(tengahTeks_(b, n)); });
  return baris;
}

/** Rekap tutup kasir sebagai teks printer thermal. */
function rekapTeks_(r, kolom) {
  const n = kolom;
  const garis = '-'.repeat(n);
  const rp = function (x) { return formatAngkaTeks_(bulatUang_(x)); };
  const baris = [tengahTeks_((r.toko || {}).nama, n), tengahTeks_(r.status === 'Tutup' ? 'REKAP TUTUP KASIR' : 'REKAP SHIFT (BERJALAN)', n), garis,
    kiriKananTeks_('Shift', r.id, n), kiriKananTeks_('Kasir', r.namaKasir, n), kiriKananTeks_('Buka', r.buka, n)];
  if (r.tutup) baris.push(kiriKananTeks_('Tutup', r.tutup, n));
  baris.push(garis, kiriKananTeks_('Modal awal', rp(r.modalAwal), n), kiriKananTeks_('Penjualan tunai', rp(r.penjualanTunai), n),
    kiriKananTeks_('Kas masuk', rp(r.kasMasuk), n), kiriKananTeks_('Kas keluar', '-' + rp(r.kasKeluar), n),
    kiriKananTeks_('SEHARUSNYA', 'Rp ' + rp(r.kasSeharusnya), n));
  if (r.kasFisik !== null && r.kasFisik !== undefined) baris.push(kiriKananTeks_('UANG FISIK', 'Rp ' + rp(r.kasFisik), n));
  if (r.selisih !== null && r.selisih !== undefined) baris.push(kiriKananTeks_('Selisih', (r.selisih > 0 ? '+' : '') + rp(r.selisih), n));
  baris.push(garis, kiriKananTeks_('Non tunai', rp(r.penjualanNonTunai), n), kiriKananTeks_('Transaksi', formatAngkaTeks_(r.jumlahTrx), n));
  if (r.catatan) bungkusTeks_('Catatan: ' + r.catatan, n).forEach(function (b) { baris.push(b); });
  return baris;
}

// ---------- Impor item (tempel dari Excel / CSV) ----------

const MAKS_BARIS_IMPOR = 1000;

/** Angka format Indonesia/Excel: "17.000", "Rp 17.000", "1,5", "1.000,25", "17000" -> Number (NaN bila bukan angka). */
function angkaIndonesia_(v) {
  if (typeof v === 'number') return v;
  let s = String(v === null || v === undefined ? '' : v).replace(/rp/ig, '').replace(/\s/g, '');
  if (!s) return NaN;
  if (s.indexOf(',') !== -1) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Teks tabel -> {header, baris}. Pemisah dideteksi dari baris judul: tab (tempel dari Excel/Sheets), ";" (CSV Excel
 * Indonesia), atau ",". Mendukung sel berkutip ("a, b" dan "" untuk kutip). Baris kosong dibuang.
 */
function parseTabelTeks_(teks) {
  const t = String(teks || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const pertama = t.split('\n')[0] || '';
  const hitung = function (c) { return pertama.split(c).length - 1; };
  const pemisah = hitung('\t') ? '\t' : hitung(';') >= hitung(',') && hitung(';') ? ';' : ',';
  const baris = [];
  let sel = '';
  let kini = [];
  let dalamKutip = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (dalamKutip) {
      if (c === '"' && t[i + 1] === '"') { sel += '"'; i++; } else if (c === '"') dalamKutip = false; else sel += c;
    } else if (c === '"' && sel === '') dalamKutip = true;
    else if (c === pemisah) { kini.push(sel); sel = ''; }
    else if (c === '\n') { kini.push(sel); baris.push(kini); kini = []; sel = ''; }
    else sel += c;
  }
  if (sel !== '' || kini.length) { kini.push(sel); baris.push(kini); }
  const bersih = baris.map(function (r) { return r.map(function (x) { return String(x).trim(); }); })
    .filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  return { pemisah: pemisah, header: bersih[0] || [], baris: bersih.slice(1) };
}

/** Cocokkan judul kolom bebas ke field item. Nama wajib ada. */
function petaKolomImpor_(header) {
  const sinonim = {
    nama: ['nama', 'nama item', 'nama barang', 'nama produk', 'produk', 'barang', 'item'],
    tipe: ['tipe', 'jenis', 'type'],
    kategori: ['kategori', 'kelompok', 'golongan', 'category'],
    satuan: ['satuan', 'unit', 'uom'],
    hargaBeli: ['harga beli', 'hpp', 'modal', 'harga modal', 'hb', 'harga pokok'],
    hargaJual: ['harga jual', 'harga', 'hj', 'harga ecer', 'price'],
    stokAwal: ['stok', 'stok awal', 'qty', 'jumlah', 'stock'],
    stokMin: ['stok min', 'stok minimum', 'minimum', 'min stok', 'batas stok'],
    kode: ['kode', 'barcode', 'sku', 'kode barang', 'plu'],
    lacak: ['lacak stok', 'lacak', 'track'],
  };
  const peta = {};
  header.forEach(function (h, i) {
    const k = String(h).toLowerCase().replace(/[_*:]/g, ' ').replace(/\s+/g, ' ').trim();
    Object.keys(sinonim).forEach(function (f) {
      if (peta[f] === undefined && sinonim[f].indexOf(k) !== -1) peta[f] = i;
    });
  });
  if (peta.nama === undefined) throw galat_('VALIDASI', 'Kolom "Nama" tidak ditemukan di baris judul.');
  return peta;
}

/** Satu baris tabel -> input untuk normalisasiItem_ (Tipe bawaan Barang, Lacak bawaan Ya). */
function barisImporKeItem_(r, peta) {
  const ambil = function (f) { return peta[f] === undefined ? '' : String(r[peta[f]] === undefined ? '' : r[peta[f]]).trim(); };
  const angka = function (f, nama) {
    const s = ambil(f);
    if (!s) return '';
    const n = angkaIndonesia_(s);
    if (!Number.isFinite(n)) throw galat_('VALIDASI', nama + ' "' + s + '" bukan angka.');
    return n;
  };
  const tipeMentah = ambil('tipe').toLowerCase();
  const tipe = !tipeMentah ? 'Barang' : tipeMentah.charAt(0).toUpperCase() + tipeMentah.slice(1);
  const lacak = ambil('lacak').toLowerCase();
  return {
    nama: ambil('nama'), tipe: tipe, kategori: ambil('kategori'), satuan: ambil('satuan'), kode: ambil('kode'),
    hargaBeli: angka('hargaBeli', 'Harga beli'), hargaJual: angka('hargaJual', 'Harga jual'),
    stokAwal: angka('stokAwal', 'Stok'), stokMin: angka('stokMin', 'Stok min'),
    lacak: !lacak || ['ya', 'y', 'yes', '1', 'true'].indexOf(lacak) !== -1,
  };
}

// ---------- Persediaan ----------

/** Nilai persediaan = stok × harga beli untuk item aktif yang dilacak & punya stok (Menu tidak punya stok). */
function hitungPersediaan_(items) {
  const r = { nilai: 0, jumlahItem: 0, perKategori: [] };
  const peta = {};
  items.forEach(function (i) {
    if (!i.aktif || !i.lacak || i.tipe === 'Menu' || !(i.stok > 0)) return;
    const nilai = bulatUang_(i.stok * i.hargaBeli);
    r.nilai += nilai;
    r.jumlahItem++;
    const k = i.kategori || 'Tanpa kategori';
    if (!peta[k]) { peta[k] = { kategori: k, nilai: 0, jumlahItem: 0 }; r.perKategori.push(peta[k]); }
    peta[k].nilai += nilai;
    peta[k].jumlahItem++;
  });
  r.perKategori.sort(function (a, b) { return b.nilai - a.nilai; });
  return r;
}

// ---------- Barcode EAN-13 (pola batang untuk label) ----------

/** 13 digit -> 95 modul ("1" = batang hitam). Melempar VALIDASI bila digit cek salah. */
function ean13Bits_(kode) {
  const d = String(kode || '');
  if (!/^\d{13}$/.test(d) || ean13_(d.slice(0, 12)) !== d) throw galat_('VALIDASI', 'Kode ' + d + ' bukan EAN-13 yang valid.');
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
  const PARITAS = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const pola = PARITAS[Number(d[0])];
  let bit = '101';
  for (let i = 1; i <= 6; i++) bit += (pola[i - 1] === 'L' ? L : G)[Number(d[i])];
  bit += '01010';
  for (let i = 7; i <= 12; i++) bit += R[Number(d[i])];
  return bit + '101';
}

/** Barcode otomatis stabil dari ID item: ITM-0057 -> 200 000000057 + cek. */
function kodeDariIdItem_(id) {
  const m = /^ITM-(\d+)$/.exec(String(id));
  if (!m || m[1].length > 9) return '';
  return ean13_('200' + m[1].padStart(9, '0'));
}

// ---------- Harga massal ----------

/**
 * Validasi input ubah harga massal. mode 'persen' (−90..+500) atau 'nominal' (±10 juta).
 * bulat: pembulatan KE ATAS ke kelipatan 0/100/500/1000 (harga eceran rapi).
 */
function normalisasiHargaMassal_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data harga massal tidak valid.');
  const mode = input.mode === 'nominal' ? 'nominal' : 'persen';
  const nilai = mode === 'persen'
    ? angkaBersih_(input.nilai, 'Persen', { min: -90, maks: 500 })
    : bulatUang_(angkaBersih_(input.nilai, 'Nominal', { min: -10000000, maks: 10000000 }));
  if (!nilai) throw galat_('VALIDASI', 'Isi besar perubahan harga (tidak boleh 0).');
  const bulat = Number(input.bulat) || 0;
  if ([0, 100, 500, 1000].indexOf(bulat) === -1) throw galat_('VALIDASI', 'Pembulatan harus 0, 100, 500, atau 1000.');
  const tipe = String(input.tipe || '');
  if (tipe && ['Barang', 'Menu'].indexOf(tipe) === -1) throw galat_('VALIDASI', 'Tipe harus Barang atau Menu.');
  return { mode: mode, nilai: nilai, bulat: bulat, tipe: tipe, kategori: teksBersih_(input.kategori, 50, 'Kategori') };
}

/** Harga jual baru untuk item terpilih. Mengembalikan [{id, nama, lama, baru}] (hanya yang berubah). */
function hitungHargaMassal_(items, opsi) {
  const hasil = [];
  items.forEach(function (i) {
    if (!i.aktif || i.tipe === 'Bahan') return;
    if (opsi.tipe && i.tipe !== opsi.tipe) return;
    if (opsi.kategori && i.kategori !== opsi.kategori) return;
    const mentah = opsi.mode === 'persen' ? i.hargaJual * (1 + opsi.nilai / 100) : i.hargaJual + opsi.nilai;
    const baru = opsi.bulat ? Math.ceil(Math.round(mentah) / opsi.bulat) * opsi.bulat : bulatUang_(mentah);
    if (!(baru > 0)) throw galat_('VALIDASI', 'Harga ' + i.nama + ' akan menjadi Rp 0 atau kurang. Perkecil penurunan.');
    if (baru !== i.hargaJual) hasil.push({ id: i.id, nama: i.nama, kategori: i.kategori, lama: i.hargaJual, baru: baru });
  });
  return hasil;
}

// ---------- Bill terbuka ----------

function normalisasiBill_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data bill tidak valid.');
  if (!Array.isArray(input.items) || !input.items.length) throw galat_('VALIDASI', 'Bill tidak boleh kosong.');
  if (input.items.length > MAKS_BARIS_KERANJANG) throw galat_('VALIDASI', 'Bill terlalu banyak baris.');
  return {
    id: input.id ? String(input.id) : '',
    nama: teksBersih_(input.nama, 40, 'Nama/meja', true),
    items: gabungQty_(input.items),
    catatan: teksBersih_(input.catatan, 200, 'Catatan'),
    versi: input.versi ? String(input.versi) : '',
  };
}

// ---------- Kas & shift ----------

// Kategori kas berbahasa sehari-hari; pembukuan diatur lewat `kelompok` (pengguna tidak memilih debit/kredit).
//  BEBAN mengurangi laba; STOK mengurangi kas tetapi tidak laba (sudah tercermin di HPP penjualan);
//  ASET = investasi; PAJAK = setor pajak penjualan (kas keluar operasi, mengurangi utang pajak, BUKAN biaya); PRIVE & MODAL = pendanaan; PENDAPATAN = pendapatan lain; PINDAH = pindah antar dompet.
const DAFTAR_KATEGORI_KAS = Object.freeze([
  { nama: 'Belanja stok & bahan', jenis: 'Keluar', kelompok: 'STOK' },
  { nama: 'Sewa tempat', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Listrik, air & internet', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Gaji & fee karyawan', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Makan karyawan', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Operasional', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Biaya admin bank & MDR', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Perlengkapan & peralatan', jenis: 'Keluar', kelompok: 'ASET' },
  { nama: 'Setor pajak penjualan', jenis: 'Keluar', kelompok: 'PAJAK' },
  { nama: 'Ambil uang pemilik', jenis: 'Keluar', kelompok: 'PRIVE' },
  { nama: 'Lainnya', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Tambahan modal', jenis: 'Masuk', kelompok: 'MODAL' },
  { nama: 'Pendapatan lain', jenis: 'Masuk', kelompok: 'PENDAPATAN' },
  { nama: 'Lainnya', jenis: 'Masuk', kelompok: 'PENDAPATAN' },
]);
// Nama kategori lama yang sudah tersimpan di sheet Kas (tetap terbaca & tetap diterima sebagai masukan).
const KATEGORI_KAS_LAMA = Object.freeze([
  { nama: 'Belanja stok', jenis: 'Keluar', kelompok: 'STOK' },
  { nama: 'Gaji', jenis: 'Keluar', kelompok: 'BEBAN' },
  { nama: 'Setoran ke pemilik', jenis: 'Keluar', kelompok: 'PRIVE' },
]);
// Kategori pasangan "Pindah uang" dibuat sistem lewat pindahUang; tidak bisa dipilih di catatKas.
const KATEGORI_PINDAH_UANG = 'Pindah uang';
// Kelompok sistem karyawan (tidak muncul di pilihan kategori biasa; ditulis lewat API Karyawan.js):
//  GAJI_BAYAR = bayar gaji (kas keluar, BUKAN biaya: biayanya sudah dari absen); KASBON = pinjaman ke karyawan (kas keluar, piutang);
//  KASBON_KEMBALI = kasbon dikembalikan (kas masuk, BUKAN pendapatan). Bila Dompet = 'Potong gaji' tidak ada uang yang bergerak.
const KELOMPOK_KAS = Object.freeze(['BEBAN', 'STOK', 'ASET', 'PAJAK', 'PRIVE', 'MODAL', 'PENDAPATAN', 'PINDAH', 'GAJI_BAYAR', 'KASBON', 'KASBON_KEMBALI']);
const KAT_BAYAR_GAJI = 'Bayar gaji karyawan';
const KAT_KASBON = 'Kasbon karyawan';
const KAT_KASBON_KEMBALI = 'Kasbon dikembalikan';
const KATEGORI_KAS_KARYAWAN = Object.freeze([
  { nama: 'Bayar gaji karyawan', jenis: 'Keluar', kelompok: 'GAJI_BAYAR' },
  { nama: 'Kasbon karyawan', jenis: 'Keluar', kelompok: 'KASBON' },
  { nama: 'Kasbon dikembalikan', jenis: 'Masuk', kelompok: 'KASBON_KEMBALI' },
]);
const DOMPET = Object.freeze(['Tunai', 'Bank']);
const DOMPET_POTONG = 'Potong gaji';
const MAKS_HARI_MUNDUR_KAS = 400;

/** Daftar kategori yang boleh dipilih pengguna (tanpa PINDAH): [{nama, jenis, kelompok}]. */
function kategoriKasPilihan_() {
  return DAFTAR_KATEGORI_KAS.map(function (k) { return { nama: k.nama, jenis: k.jenis, kelompok: k.kelompok }; });
}

/** Bentuk lama {Masuk:[nama], Keluar:[nama]} untuk tampilan yang belum memakai kelompok. */
function kategoriKasPerJenis_() {
  const r = { Masuk: [], Keluar: [] };
  DAFTAR_KATEGORI_KAS.forEach(function (k) { r[k.jenis].push(k.nama); });
  return r;
}

/** Semua nama kategori yang mungkin tersimpan di sheet (baru, lama, pindah uang), unik — untuk dropdown sheet. */
function namaKategoriKasSemua_() {
  const nama = [];
  DAFTAR_KATEGORI_KAS.concat(KATEGORI_KAS_LAMA, KATEGORI_KAS_KARYAWAN).forEach(function (k) { if (nama.indexOf(k.nama) === -1) nama.push(k.nama); });
  nama.push(KATEGORI_PINDAH_UANG);
  return nama;
}

/** Kelompok sebuah kategori; nama tak dikenal: Keluar = BEBAN, Masuk = PENDAPATAN (aman bagi data lama). */
function kelompokKas_(jenis, kategori) {
  if (kategori === KATEGORI_PINDAH_UANG) return 'PINDAH';
  const semua = DAFTAR_KATEGORI_KAS.concat(KATEGORI_KAS_LAMA, KATEGORI_KAS_KARYAWAN);
  for (let i = 0; i < semua.length; i++) {
    if (semua[i].jenis === jenis && semua[i].nama === kategori) return semua[i].kelompok;
  }
  return jenis === 'Masuk' ? 'PENDAPATAN' : 'BEBAN';
}

const PECAHAN_UANG = Object.freeze([100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100]);

/**
 * Validasi catatan kas. `admin` = true membuka tanggal mundur & dompet; Kasir selalu tunai & sekarang.
 * tanggal: 'yyyy-MM-dd' (maks hari ini, maks 400 hari ke belakang) atau kosong = sekarang.
 */
function normalisasiKas_(input, admin, hariIni) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data kas tidak valid.');
  const jenis = String(input.jenis || '');
  if (jenis !== 'Masuk' && jenis !== 'Keluar') throw galat_('VALIDASI', 'Jenis kas harus Masuk atau Keluar.');
  const kategori = String(input.kategori || '');
  const semua = DAFTAR_KATEGORI_KAS.concat(KATEGORI_KAS_LAMA);
  if (!semua.some(function (k) { return k.jenis === jenis && k.nama === kategori; })) throw galat_('VALIDASI', 'Kategori kas tidak dikenal.');
  const jumlah = bulatUang_(angkaBersih_(input.jumlah, 'Jumlah', { lebihDari: 0 }));
  if (!(jumlah > 0)) throw galat_('VALIDASI', 'Jumlah harus lebih dari 0.');
  const hasil = {
    jenis: jenis, kategori: kategori, jumlah: jumlah, kelompok: kelompokKas_(jenis, kategori), dompet: 'Tunai', tanggal: '',
    keterangan: teksBersih_(input.keterangan, 200, 'Keterangan', kategori === 'Lainnya'),
  };
  if (admin) {
    hasil.dompet = normalisasiDompet_(input.dompet);
    hasil.tanggal = normalisasiTanggalKas_(input.tanggal, hariIni);
  }
  return hasil;
}

function normalisasiDompet_(v) {
  const d = v === undefined || v === null || v === '' ? 'Tunai' : String(v);
  if (DOMPET.indexOf(d) === -1) throw galat_('VALIDASI', 'Dompet harus Tunai atau Bank.');
  return d;
}

/** '' (kosong = sekarang) atau 'yyyy-MM-dd' dalam rentang [hariIni − 400 hari, hariIni]. */
function normalisasiTanggalKas_(v, hariIni) {
  if (v === undefined || v === null || v === '') return '';
  const t = String(v);
  if (!validTanggal_(t)) throw galat_('VALIDASI', 'Format tanggal harus YYYY-MM-DD.');
  if (t > hariIni) throw galat_('VALIDASI', 'Tanggal kas tidak boleh di masa depan.');
  if (t < geserHari_(hariIni, -MAKS_HARI_MUNDUR_KAS)) throw galat_('VALIDASI', 'Tanggal kas maksimal ' + MAKS_HARI_MUNDUR_KAS + ' hari ke belakang.');
  return t;
}

/** Validasi pindah uang antar dompet. */
function normalisasiPindahUang_(input, hariIni) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data pindah uang tidak valid.');
  const dari = String(input.dari || '');
  const ke = String(input.ke || '');
  if (DOMPET.indexOf(dari) === -1 || DOMPET.indexOf(ke) === -1) throw galat_('VALIDASI', 'Dompet harus Tunai atau Bank.');
  if (dari === ke) throw galat_('VALIDASI', 'Dompet asal dan tujuan tidak boleh sama.');
  const jumlah = bulatUang_(angkaBersih_(input.jumlah, 'Jumlah', { lebihDari: 0 }));
  if (!(jumlah > 0)) throw galat_('VALIDASI', 'Jumlah harus lebih dari 0.');
  return {
    dari: dari, ke: ke, jumlah: jumlah, tanggal: normalisasiTanggalKas_(input.tanggal, hariIni),
    keterangan: teksBersih_(input.keterangan, 200, 'Keterangan'),
  };
}

/** Selisih zona Indonesia terhadap UTC (jam); zona lain dianggap WIB. */
function selisihJamZona_(zona) {
  return { 'Asia/Jakarta': 7, 'Asia/Makassar': 8, 'Asia/Jayapura': 9 }[zona] || 7;
}

/** Date untuk tanggal 'yyyy-MM-dd' pukul `jam` waktu setempat (kas bertanggal mundur dicatat tengah hari). */
function waktuDariTanggal_(ymd, jam, zona) {
  const p = ymd.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2], jam - selisihJamZona_(zona), 0, 0));
}

/** Total uang dari hitungan per pecahan {100000: 3, 5000: 2, ...}. */
function hitungPecahan_(pecahan) {
  if (!pecahan || typeof pecahan !== 'object') throw galat_('VALIDASI', 'Data pecahan tidak valid.');
  return Object.keys(pecahan).reduce(function (total, k) {
    const nilai = Number(k);
    if (PECAHAN_UANG.indexOf(nilai) === -1) throw galat_('VALIDASI', 'Pecahan ' + k + ' tidak dikenal.');
    const jumlah = angkaBersih_(pecahan[k], 'Jumlah lembar', { min: 0, bawaan: 0 });
    if (Math.floor(jumlah) !== jumlah) throw galat_('VALIDASI', 'Jumlah lembar harus bilangan bulat.');
    return total + nilai * jumlah;
  }, 0);
}

/**
 * Rekap laci kasir. trx: [{metode, status, total}] milik kasir selama shift; kas: [{jenis, jumlah}] milik shift.
 * Uang seharusnya di laci = modal awal + penjualan tunai + kas masuk − kas keluar.
 */
function rekapShift_(modalAwal, trx, kas) {
  const r = { modalAwal: bulatUang_(modalAwal), jumlahTrx: 0, batal: 0, penjualanTunai: 0, penjualanNonTunai: 0, kasMasuk: 0, kasKeluar: 0 };
  trx.forEach(function (t) {
    if (t.status === 'Batal') {
      r.batal++;
      return;
    }
    r.jumlahTrx++;
    if (t.metode === 'Tunai') r.penjualanTunai += t.total;
    else r.penjualanNonTunai += t.total;
  });
  kas.forEach(function (k) {
    if (k.status === 'Batal' || (k.dompet && k.dompet !== 'Tunai')) return;
    if (k.jenis === 'Masuk') r.kasMasuk += k.jumlah;
    else r.kasKeluar += k.jumlah;
  });
  r.kasSeharusnya = r.modalAwal + r.penjualanTunai + r.kasMasuk - r.kasKeluar;
  return r;
}

/**
 * Ringkasan arus kas untuk laporan: biaya & pendapatan lain dipakai menghitung laba bersih.
 * Entri Batal dan pindah uang antar dompet (PINDAH) tidak dihitung.
 */
function ringkasKas_(kas) {
  const r = { masuk: 0, keluar: 0, biaya: 0, pendapatanLain: 0, perKategori: [] };
  const peta = {};
  kas.forEach(function (k) {
    const kelompok = k.kelompok || kelompokKas_(k.jenis, k.kategori);
    if (k.status === 'Batal' || kelompok === 'PINDAH' || k.dompet === DOMPET_POTONG) return; // potong gaji: tanpa uang bergerak
    if (k.jenis === 'Masuk') r.masuk += k.jumlah;
    else r.keluar += k.jumlah;
    if (k.jenis === 'Keluar' && kelompok === 'BEBAN') r.biaya += k.jumlah;
    if (k.jenis === 'Masuk' && kelompok === 'PENDAPATAN') r.pendapatanLain += k.jumlah;
    const kunci = k.jenis + '|' + k.kategori;
    if (!peta[kunci]) {
      peta[kunci] = { jenis: k.jenis, kategori: k.kategori, jumlah: 0, total: 0 };
      r.perKategori.push(peta[kunci]);
    }
    peta[kunci].jumlah++;
    peta[kunci].total += k.jumlah;
  });
  r.perKategori.sort(function (a, b) { return b.total - a.total; });
  return r;
}

// ---------- Pengaturan & pengguna ----------

const MODE_USAHA = Object.freeze(['Retail', 'F&B', 'Campuran']);
/**
 * Aturan fitur per jenis usaha (satu tempat, dipakai server & frontend lewat infoToko_).
 * Retail = toko barang (hanya tipe Barang untuk item BARU, tanpa resep & bill meja);
 * F&B & Campuran = semua fitur. Mode tak dikenal dianggap Campuran. Data lama tidak pernah disentuh.
 */
function fiturMode_(mode) {
  if (String(mode) === 'Retail') return { mode: 'Retail', resep: false, bill: false, tipeBoleh: ['Barang'] };
  return { mode: String(mode) === 'F&B' ? 'F&B' : 'Campuran', resep: true, bill: true, tipeBoleh: ['Barang', 'Bahan', 'Menu'] };
}

const ZONA_WAKTU_ID = Object.freeze(['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura']);

/** Input form pengaturan (camelCase) -> {KUNCI: nilai} siap simpan. */
function normalisasiPengaturan_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data pengaturan tidak valid.');
  const mode = String(input.mode || '');
  if (MODE_USAHA.indexOf(mode) === -1) throw galat_('VALIDASI', 'Mode usaha harus Retail, F&B, atau Campuran.');
  const zona = String(input.zonaWaktu || '');
  if (ZONA_WAKTU_ID.indexOf(zona) === -1) throw galat_('VALIDASI', 'Zona waktu tidak dikenal.');
  const lebar = Number(input.lebarStruk);
  if (lebar !== 58 && lebar !== 80) throw galat_('VALIDASI', 'Lebar struk harus 58 atau 80.');
  const prefix = String(input.prefixNota || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(prefix)) throw galat_('VALIDASI', 'Prefix nota 1–10 huruf/angka tanpa spasi.');
  const pajak = angkaBersih_(input.pajakPersen, 'Pajak', { min: 0, maks: 100, bawaan: 0 });
  return {
    NAMA_USAHA: teksBersih_(input.nama, 100, 'Nama usaha', true),
    ALAMAT: teksBersih_(input.alamat, 200, 'Alamat'),
    TELEPON: teksBersih_(input.telepon, 30, 'Telepon'),
    MODE_USAHA: mode,
    PAJAK_PERSEN: Math.round(pajak * 100) / 100,
    FOOTER_STRUK: teksBersih_(input.footer, 200, 'Footer struk'),
    LEBAR_STRUK: lebar,
    PREFIX_NOTA: prefix,
    ZONA_WAKTU: zona,
    IZINKAN_STOK_MINUS: input.izinkanStokMinus === true || input.izinkanStokMinus === 'Ya' ? 'Ya' : 'Tidak',
    WAJIB_BUKA_KASIR: input.wajibBukaKasir === true || input.wajibBukaKasir === 'Ya' ? 'Ya' : 'Tidak',
  };
}

function normalisasiPengguna_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data pengguna tidak valid.');
  const username = String(input.username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    throw galat_('VALIDASI', 'Username 3–30 karakter: huruf kecil, angka, titik, minus, atau garis bawah.');
  }
  const role = String(input.role || '');
  if (role !== 'Admin' && role !== 'Kasir') throw galat_('VALIDASI', 'Role harus Admin atau Kasir.');
  return {
    username: username,
    nama: teksBersih_(input.nama, 60, 'Nama', true),
    role: role,
    aktif: input.aktif === undefined ? true : input.aktif === true || input.aktif === 'Ya',
    resetPin: input.resetPin === true,
    baru: input.baru === true,
  };
}

function adaAdminAktif_(daftar) {
  return daftar.some(function (p) { return p.role === 'Admin' && p.aktif; });
}

// ---------- Nomor nota ----------

/** simpanan = "yyMMdd|n" terakhir. Urutan reset ke 1 saat tanggal berganti. */
function urutNotaBerikut_(simpanan, hariIni) {
  const bagian = String(simpanan || '').split('|');
  if (bagian[0] === hariIni && Number(bagian[1]) > 0) return Number(bagian[1]) + 1;
  return 1;
}

function formatNomorNota_(prefix, hariIni, urut) {
  return prefix + '-' + hariIni + '-' + String(urut).padStart(4, '0');
}

// ---------- Format teks (untuk pesan server) ----------

function formatAngkaTeks_(n) {
  const s = String(bulatQty_(n)).split('.');
  s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return s.join(',');
}

function formatRupiahTeks_(n) {
  return 'Rp ' + formatAngkaTeks_(bulatUang_(n));
}

/**
 * Daftar "Perlu tindakan" untuk Beranda: hanya hal yang menuntut tindakan pemilik, urut paling mendesak dulu.
 * d = { hariIni:'yyyy-MM-dd', menipis:[{stok}], shift:[{nama, hariBuka, buka}], bill:[{hari}], cocokkan:jumlah baris belum dicocokkan,
 *       gajiBelum:Rp gaji dari absen yang belum dibayar }
 * → [{ jenis, tingkat:'bahaya'|'peringatan'|'info', judul, ket, tujuan:'stok'|'kas'|'bill'|'cocokkan'|'karyawan' }]
 * Shift yang dibuka hari ini dianggap normal (sedang berjualan), jadi tidak dimunculkan.
 */
function susunPerhatian_(d) {
  const hasil = [];
  const menipis = d.menipis || [];
  const habis = menipis.filter(function (i) { return Number(i.stok) <= 0; }).length;
  const tipis = menipis.length - habis;
  if (habis) {
    hasil.push({ jenis: 'stok', tingkat: 'bahaya', judul: habis + ' item stok habis',
      ket: 'Tidak bisa dijual sampai ada stok masuk.', tujuan: 'stok' });
  }
  (d.shift || []).filter(function (s) { return s.hariBuka && s.hariBuka < d.hariIni; }).forEach(function (s) {
    hasil.push({ jenis: 'shift', tingkat: 'peringatan', judul: 'Kasir ' + s.nama + ' belum ditutup',
      ket: 'Dibuka ' + s.buka + '. Tutup & hitung laci agar rekap kas benar.', tujuan: 'kas' });
  });
  if (tipis) {
    hasil.push({ jenis: 'stok', tingkat: 'peringatan', judul: tipis + ' item hampir habis',
      ket: 'Sudah mencapai stok minimum.', tujuan: 'stok' });
  }
  const bill = d.bill || [];
  if (bill.length) {
    const lama = bill.filter(function (b) { return b.hari && b.hari < d.hariIni; }).length;
    hasil.push({ jenis: 'bill', tingkat: lama ? 'peringatan' : 'info', judul: bill.length + ' bill belum dibayar',
      ket: lama ? lama + ' di antaranya dari hari sebelumnya.' : 'Pesanan meja/pelanggan yang masih terbuka.', tujuan: 'bill' });
  }
  const cocokkan = Math.max(0, Math.floor(Number(d.cocokkan) || 0));
  if (cocokkan) {
    hasil.push({ jenis: 'cocokkan', tingkat: 'info', judul: cocokkan + ' penjualan QRIS/transfer belum dicocokkan',
      ket: 'Isi uang yang benar-benar masuk agar laba bersih akurat.', tujuan: 'cocokkan' });
  }
  const gajiBelum = bulatUang_(d.gajiBelum);
  if (gajiBelum > 0) {
    hasil.push({ jenis: 'gaji', tingkat: 'info', judul: 'Gaji belum dibayar ' + formatRupiahTeks_(gajiBelum),
      ket: 'Gaji dari absen karyawan yang belum dibayarkan.', tujuan: 'karyawan' });
  }
  const urutan = { bahaya: 0, peringatan: 1, info: 2 };
  return hasil.sort(function (a, b) { return urutan[a.tingkat] - urutan[b.tingkat]; });
}

// ---------- Foto item ----------

/** Batas sel Google Sheets 50.000 karakter; sisakan ruang untuk apostrof pelindung. */
const MAKS_DATA_FOTO = 48000;

/** Data URL foto dari klien (sudah dikecilkan di browser). Hanya JPEG/WebP/PNG base64, ukuran dibatasi. */
function validasiDataFoto_(dataUrl) {
  const s = String(dataUrl || '');
  if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+=*$/.test(s)) {
    throw galat_('VALIDASI', 'Berkas foto tidak valid. Pilih gambar JPG/PNG.');
  }
  if (s.length > MAKS_DATA_FOTO) throw galat_('VALIDASI', 'Foto terlalu besar setelah dikecilkan. Coba foto lain.');
  return s;
}

// ---------- Daftar belanja bahan ----------

/** Satuan yang boleh pecahan (berat/volume/panjang); selain ini dibeli utuh (pcs, botol, karung, gelas, dst.). */
function satuanBisaPecahan_(satuan) {
  return ['kg', 'g', 'gr', 'gram', 'ons', 'mg', 'l', 'lt', 'liter', 'ml', 'm', 'meter', 'cm'].indexOf(String(satuan || '').trim().toLowerCase()) >= 0;
}

/**
 * Susun daftar belanja dari item yang menipis.
 * Jumlah beli = target - stok, target = faktor x stok minimum (bawaan faktor 2). Stok minimum 0 dilewati
 * (tidak ada patokan), item yang stoknya masih di atas minimum tidak ikut. Satuan "utuh" (pcs, botol, dst.)
 * dibulatkan ke atas ke bilangan bulat; satuan berat/volume ke atas sampai 1 desimal.
 * Perkiraan biaya = qty x hargaBeli (dibulatkan rupiah).
 * -> { baris:[{id,nama,satuan,stok,stokMin,qty,hargaBeli,biaya}], total }
 */
function susunDaftarBelanja_(items, opsi) {
  const faktor = opsi && Number(opsi.faktor) > 0 ? Number(opsi.faktor) : 2;
  const baris = [];
  (items || []).forEach(function (i) {
    const stokMin = Number(i.stokMin) || 0;
    const stok = Number(i.stok) || 0;
    if (!(stokMin > 0) || stok > stokMin) return;
    const mentah = Math.max(0, faktor * stokMin - stok);
    const qty = satuanBisaPecahan_(i.satuan) ? Math.ceil(bulatQty_(mentah) * 10) / 10 : Math.ceil(bulatQty_(mentah));
    if (!(qty > 0)) return;
    const hargaBeli = Math.max(0, Number(i.hargaBeli) || 0);
    baris.push({
      id: i.id, nama: i.nama, satuan: i.satuan || '', stok: stok, stokMin: stokMin,
      qty: qty, hargaBeli: hargaBeli, biaya: bulatUang_(qty * hargaBeli),
    });
  });
  const total = baris.reduce(function (s, b) { return s + b.biaya; }, 0);
  return { baris: baris, total: total };
}

/** Teks polos untuk disalin/dibagikan. info = { namaToko, tanggal }. */
function teksDaftarBelanja_(daftar, info) {
  const baris = (daftar && daftar.baris) || [];
  const judul = 'Daftar belanja – ' + ((info && info.namaToko) || 'Toko') + ' – ' + ((info && info.tanggal) || '');
  const teks = [judul, ''];
  baris.forEach(function (b) {
    teks.push('- ' + b.nama + ': ' + formatAngkaTeks_(b.qty) + (b.satuan ? ' ' + b.satuan : '') +
      (b.hargaBeli > 0 ? ' (± ' + formatRupiahTeks_(b.biaya) + ')' : ''));
  });
  const total = baris.reduce(function (s, b) { return s + b.biaya; }, 0);
  teks.push('', 'Perkiraan total: ' + formatRupiahTeks_(total));
  return teks.join('\n');
}

// ---------- Keuangan: saldo awal, cocokkan uang masuk, laporan keuangan ----------

const MAKS_BARIS_PENGELUARAN = 500;
const MAKS_BARIS_COCOKKAN = 200;
const NAMA_HARI_ID = Object.freeze(['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']);
const NAMA_BULAN_ID = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']);

/**
 * Bagian pengaturan keuangan dari input form → {KUNCI: nilai}. Kunci yang tidak dikirim TIDAK ikut
 * (tampilan lama tidak boleh mengosongkan saldo awal yang sudah tersimpan).
 */
function normalisasiKeuangan_(input) {
  const hasil = {};
  const ada = function (v) { return v !== undefined && v !== null; };
  if (!input || typeof input !== 'object') return hasil;
  if (ada(input.saldoAwalTunai)) hasil.SALDO_AWAL_TUNAI = bulatUang_(angkaBersih_(input.saldoAwalTunai, 'Saldo awal tunai', { min: 0, bawaan: 0 }));
  if (ada(input.saldoAwalBank)) hasil.SALDO_AWAL_BANK = bulatUang_(angkaBersih_(input.saldoAwalBank, 'Saldo awal bank', { min: 0, bawaan: 0 }));
  if (ada(input.saldoAwalPersediaan)) hasil.SALDO_AWAL_PERSEDIAAN = bulatUang_(angkaBersih_(input.saldoAwalPersediaan, 'Saldo awal persediaan', { min: 0, bawaan: 0 }));
  if (ada(input.tanggalMulaiKeuangan)) {
    const t = String(input.tanggalMulaiKeuangan).trim();
    if (t && !validTanggal_(t)) throw galat_('VALIDASI', 'Tanggal mulai pembukuan harus berformat YYYY-MM-DD.');
    hasil.TANGGAL_MULAI_KEUANGAN = t;
  }
  return hasil;
}

/** Nilai pengaturan keuangan dari sheet (Sheets bisa mengubah teks tanggal menjadi Date/ISO) → bentuk aman. */
function keuanganDariPengaturan_(atur) {
  const t = String(atur.TANGGAL_MULAI_KEUANGAN || '').slice(0, 10);
  return {
    saldoAwalTunai: Math.max(0, bulatUang_(atur.SALDO_AWAL_TUNAI)),
    saldoAwalBank: Math.max(0, bulatUang_(atur.SALDO_AWAL_BANK)),
    saldoAwalPersediaan: Math.max(0, bulatUang_(atur.SALDO_AWAL_PERSEDIAAN)),
    tanggalMulaiKeuangan: validTanggal_(t) ? t : '',
  };
}

/** Penjualan non-tunai (bukan Batal) per hari × metode: [{tanggal, metode, jumlahNota, penjualan}]. */
function agregatPenjualanNonTunai_(trx) {
  const peta = {};
  const daftar = [];
  trx.forEach(function (t) {
    if (t.status === 'Batal' || t.metode === 'Tunai') return;
    const kunci = t.hari + '|' + t.metode;
    if (!peta[kunci]) {
      peta[kunci] = { tanggal: t.hari, metode: t.metode, jumlahNota: 0, penjualan: 0 };
      daftar.push(peta[kunci]);
    }
    peta[kunci].jumlahNota++;
    peta[kunci].penjualan += t.total;
  });
  return daftar;
}

/**
 * Gabungkan penjualan non-tunai dengan uang yang sudah dicocokkan.
 * tersimpan: [{tanggal, metode, penjualan (saat dicocokkan), diterima}].
 * Bila penjualan berubah sesudah dicocokkan (mis. void) → status 'berubah' dan potongan dihitung ulang dari penjualan terbaru.
 */
function susunCocokkan_(agregat, tersimpan) {
  const simpan = {};
  tersimpan.forEach(function (e) { simpan[e.tanggal + '|' + e.metode] = e; });
  const baris = agregat.map(function (a) {
    const e = simpan[a.tanggal + '|' + a.metode];
    const b = { tanggal: a.tanggal, metode: a.metode, jumlahNota: a.jumlahNota, penjualan: a.penjualan, diterima: null, potongan: null, persen: null, status: 'belum' };
    if (e) {
      b.diterima = e.diterima;
      b.potongan = Math.max(0, a.penjualan - e.diterima);
      b.persen = a.penjualan > 0 ? Math.round((b.potongan / a.penjualan) * 10000) / 100 : 0;
      b.status = e.penjualan === a.penjualan ? 'cocok' : 'berubah';
    }
    return b;
  });
  return baris.sort(function (x, y) {
    if (x.tanggal !== y.tanggal) return x.tanggal < y.tanggal ? 1 : -1;
    return METODE.indexOf(x.metode) - METODE.indexOf(y.metode);
  });
}

/** Validasi masukan simpanCocokkan: [{tanggal, metode, diterima}] → daftar bersih (belum dicek terhadap penjualan). */
function normalisasiCocokkan_(input, hariIni) {
  if (!Array.isArray(input) || !input.length) throw galat_('VALIDASI', 'Tidak ada data yang dicocokkan.');
  if (input.length > MAKS_BARIS_COCOKKAN) throw galat_('VALIDASI', 'Maksimal ' + MAKS_BARIS_COCOKKAN + ' baris sekali simpan.');
  const sudah = {};
  return input.map(function (b, i) {
    const no = 'Baris ' + (i + 1) + ': ';
    if (!b || typeof b !== 'object') throw galat_('VALIDASI', no + 'data tidak valid.');
    const tanggal = String(b.tanggal || '');
    if (!validTanggal_(tanggal)) throw galat_('VALIDASI', no + 'format tanggal harus YYYY-MM-DD.');
    if (tanggal > hariIni) throw galat_('VALIDASI', no + 'tanggal tidak boleh di masa depan.');
    const metode = String(b.metode || '');
    if (METODE.indexOf(metode) === -1 || metode === 'Tunai') throw galat_('VALIDASI', no + 'metode harus QRIS atau Transfer.');
    const kunci = tanggal + '|' + metode;
    if (sudah[kunci]) throw galat_('VALIDASI', no + 'tanggal & metode muncul dua kali.');
    sudah[kunci] = true;
    let diterima;
    try {
      diterima = bulatUang_(angkaBersih_(b.diterima, 'Uang diterima', { min: 0 }));
    } catch (e) {
      throw galat_('VALIDASI', no + e.message);
    }
    return { tanggal: tanggal, metode: metode, diterima: diterima };
  });
}

function labelHariId_(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  return NAMA_HARI_ID[d.getUTCDay()] + ', ' + ymd.slice(8, 10) + ' ' + NAMA_BULAN_ID[Number(ymd.slice(5, 7)) - 1];
}

function labelBulanId_(ym) {
  return NAMA_BULAN_ID[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
}

/**
 * Laporan keuangan (laba rugi, arus kas, saldo per dompet, rincian, daftar kas) untuk dari..sampai.
 * data: {
 *   toko:{nama,alamat,telepon}, mulai:'yyyy-MM-dd'|'', saldoAwal:{Tunai,Bank},
 *   trx:[{noNota,hari,metode,status,subtotal,diskon,pajak,total}]  — termasuk riwayat sebelum `dari` (untuk kas awal),
 *   detail:[{noNota,qty,hpp}]                                      — cukup untuk nota dalam periode,
 *   kas:[{id,tanggal:'yyyy-MM-dd HH:mm',jenis,kategori,jumlah,keterangan,user,dompet,status,kelompok?}],
 *   cocokkan:[{tanggal,metode,penjualan,diterima}],
 *   absen:[{tanggal:'yyyy-MM-dd',karyawan,nominal}] (opsional; s/d `sampai`, untuk gaji akrual & gajiBelumDibayar) }
 * Aturan: penjualan Tunai → dompet Tunai; QRIS/Transfer → dompet Bank (bruto), potongan MDR (hasil Cocokkan) mengurangi Bank
 * dan menjadi beban. Penjualan bersih = subtotal − diskon (tanpa pajak; pajak dipungut ditampilkan terpisah). Belanja stok
 * mengurangi kas, bukan laba. Pindah uang hanya menggeser saldo antar dompet. Kas Batal & nota Batal diabaikan.
 * Karyawan: absen = biaya gaji pada tanggal kerjanya (akrual, tanpa kas); bayar gaji / kasbon / kasbon kembali TUNAI adalah arus kas
 * OPERASI yang bukan biaya & bukan pendapatan; kasbon kembali lewat potong gaji (Dompet 'Potong gaji') tidak menggerakkan kas.
 */
function hitungLaporanKeuangan_(data, dari, sampai) {
  const mulai = data.mulai || '';
  const hariRentang = daftarHari_(dari, sampai);
  const satuan = hariRentang.length <= 62 ? 'hari' : 'bulan';
  const kunciBucket = function (h) { return satuan === 'hari' ? h : h.slice(0, 7); };
  const bucket = {};
  const urutBucket = [];
  hariRentang.forEach(function (h) {
    const k = kunciBucket(h);
    if (bucket[k]) return;
    bucket[k] = { kunci: k, label: satuan === 'hari' ? labelHariId_(h) : labelBulanId_(k), penjualan: 0, hpp: 0, beban: 0, pendapatanLain: 0, kasMasuk: 0, kasKeluar: 0 };
    urutBucket.push(k);
  });
  const diBucket = function (h) { return bucket[kunciBucket(h)]; };
  const dipakai = function (h) { return !mulai || h >= mulai; };
  const dalamPeriode = function (h) { return h >= dari && h <= sampai && dipakai(h); };

  const sa = data.saldoAwal || {};
  const dompet = {
    Tunai: { id: 'Tunai', nama: 'Dompet tunai (laci & brankas)', awal: bulatUang_(sa.Tunai), masuk: 0, keluar: 0 },
    Bank: { id: 'Bank', nama: 'Rekening bank & QRIS', awal: bulatUang_(sa.Bank), masuk: 0, keluar: 0 },
  };
  // Mutasi dompet: sebelum `dari` menambah saldo awal periode, di dalam periode menjadi masuk/keluar.
  const mutasi = function (hari, id, masuk, keluar) {
    if (id === DOMPET_POTONG) return; // potong gaji: tidak ada uang bergerak
    if (!dipakai(hari) || hari > sampai) return;
    const d = dompet[id] || dompet.Tunai;
    if (hari < dari) d.awal += masuk - keluar;
    else {
      d.masuk += masuk;
      d.keluar += keluar;
    }
  };

  // --- Penjualan ---
  const lunas = data.trx.filter(function (t) { return t.status !== 'Batal' && dipakai(t.hari) && t.hari <= sampai; });
  const notaPeriode = {};
  const jual = { kotor: 0, diskon: 0, pajak: 0, tunai: 0, bank: 0 };
  const perMetode = {};
  METODE.forEach(function (m) { perMetode[m] = { metode: m, jumlahNota: 0, total: 0 }; });
  lunas.forEach(function (t) {
    mutasi(t.hari, t.metode === 'Tunai' ? 'Tunai' : 'Bank', t.total, 0);
    if (!dalamPeriode(t.hari)) return;
    notaPeriode[t.noNota] = t.hari;
    jual.kotor += t.subtotal;
    jual.diskon += t.diskon;
    jual.pajak += t.pajak;
    if (t.metode === 'Tunai') jual.tunai += t.total;
    else jual.bank += t.total;
    const m = perMetode[t.metode] || (perMetode[t.metode] = { metode: t.metode, jumlahNota: 0, total: 0 });
    m.jumlahNota++;
    m.total += t.total;
    const b = diBucket(t.hari);
    b.penjualan += t.subtotal - t.diskon;
    b.kasMasuk += t.total;
  });
  const penjualanBersih = jual.kotor - jual.diskon;
  let hpp = 0;
  data.detail.forEach(function (d) {
    const h = notaPeriode[d.noNota];
    if (!h) return;
    const nilai = bulatUang_(d.hpp * d.qty);
    hpp += nilai;
    diBucket(h).hpp += nilai;
  });

  // --- Potongan MDR dari Cocokkan ---
  const cocok = susunCocokkan_(agregatPenjualanNonTunai_(lunas), data.cocokkan || []);
  let potonganMdr = 0;
  let belumCocok = 0;
  cocok.forEach(function (c) {
    if (c.potongan) {
      mutasi(c.tanggal, 'Bank', 0, c.potongan);
      if (dalamPeriode(c.tanggal)) {
        potonganMdr += c.potongan;
        diBucket(c.tanggal).beban += c.potongan;
        diBucket(c.tanggal).kasMasuk -= c.potongan;
      }
    }
    if (dalamPeriode(c.tanggal) && c.status !== 'cocok') belumCocok++;
  });

  // --- Kas ---
  const pendapatan = {};
  const bebanKat = {};
  const aliran = { STOK: {}, ASET: {}, PAJAK: {}, PRIVE: {}, MODAL: {}, GAJI_BAYAR: {}, KASBON: {}, KASBON_KEMBALI: {} };
  const labelKaryawan = { GAJI_BAYAR: 'Pembayaran gaji karyawan', KASBON: 'Kasbon karyawan', KASBON_KEMBALI: 'Pengembalian kasbon' };
  let kasMasukEntri = 0;
  let kasKeluarEntri = 0;
  const labelKat = function (e) { return e.jenis === 'Masuk' && e.kategori === 'Lainnya' ? 'Pemasukan lainnya' : e.kategori; };
  const tambah = function (peta, label, nilai) { peta[label] = (peta[label] || 0) + nilai; };
  const kasPeriode = [];
  data.kas.forEach(function (e) {
    const hari = String(e.tanggal).slice(0, 10);
    if (!dipakai(hari) || hari > sampai) return;
    if (e.status !== 'Batal') mutasi(hari, e.dompet || 'Tunai', e.jenis === 'Masuk' ? e.jumlah : 0, e.jenis === 'Keluar' ? e.jumlah : 0);
    if (hari >= dari) kasPeriode.push(e);
    if (e.status === 'Batal' || !dalamPeriode(hari)) return;
    const kelompok = e.kelompok || kelompokKas_(e.jenis, e.kategori);
    if (kelompok === 'PINDAH' || e.dompet === DOMPET_POTONG) return;
    const masuk = e.jenis === 'Masuk';
    const bertanda = masuk ? e.jumlah : -e.jumlah;
    const b = diBucket(hari);
    if (masuk) {
      kasMasukEntri += e.jumlah;
      b.kasMasuk += e.jumlah;
    } else {
      kasKeluarEntri += e.jumlah;
      b.kasKeluar += e.jumlah;
    }
    if (kelompok === 'PENDAPATAN') {
      tambah(pendapatan, labelKat(e), bertanda);
      b.pendapatanLain += bertanda;
    } else if (kelompok === 'BEBAN') {
      tambah(bebanKat, labelKat(e), -bertanda);
      b.beban -= bertanda;
    } else if (labelKaryawan[kelompok]) {
      tambah(aliran[kelompok], labelKaryawan[kelompok], bertanda);
    } else if (aliran[kelompok]) {
      tambah(aliran[kelompok], labelKat(e), bertanda);
    }
  });

  // --- Gaji dari absen (akrual): biaya pada tanggal kerja, tanpa kas ---
  const absen = (data.absen || []).filter(function (a) {
    const hari = String(a.tanggal).slice(0, 10);
    return dipakai(hari) && hari <= sampai;
  });
  let gajiAbsen = 0;
  absen.forEach(function (a) {
    const hari = String(a.tanggal).slice(0, 10);
    if (hari < dari) return;
    gajiAbsen += a.nominal;
    diBucket(hari).beban += a.nominal;
  });
  const posisiGaji = ringkasanGaji_(absen, data.kas, sampai, mulai);

  const daftarNilai = function (peta) {
    return Object.keys(peta).map(function (k) { return { nama: k, nilai: bulatUang_(peta[k]) }; })
      .filter(function (x) { return x.nilai !== 0; })
      .sort(function (a, b) { return Math.abs(b.nilai) - Math.abs(a.nilai); });
  };
  const pendapatanLain = daftarNilai(pendapatan);
  const totalPendapatanLain = pendapatanLain.reduce(function (s, x) { return s + x.nilai; }, 0);
  const denganPersen = function (x) {
    return { nama: x.nama, nilai: x.nilai, persen: penjualanBersih > 0 ? Math.round((x.nilai / penjualanBersih) * 1000) / 10 : 0 };
  };
  const bebanKas = daftarNilai(bebanKat).map(denganPersen); // beban yang dibayar kas (masuk arus kas)
  const beban = bebanKas.concat(gajiAbsen ? [denganPersen({ nama: 'Gaji karyawan (dari absen)', nilai: bulatUang_(gajiAbsen) })] : [])
    .sort(function (a, b) { return Math.abs(b.nilai) - Math.abs(a.nilai); });
  const totalBeban = beban.reduce(function (s, x) { return s + x.nilai; }, 0) + potonganMdr;
  const labaKotor = penjualanBersih - hpp;
  const labaBersih = labaKotor + totalPendapatanLain - totalBeban;

  // --- Arus kas ---
  const garis = function (peta) { return daftarNilai(peta).map(function (x) { return { label: x.nama, nilai: x.nilai }; }); };
  const operasi = [
    { label: 'Penerimaan penjualan (tunai)', nilai: jual.tunai },
    { label: 'Penerimaan penjualan (bank, bersih potongan)', nilai: jual.bank - potonganMdr },
  ].concat(
    pendapatanLain.map(function (x) { return { label: x.nama, nilai: x.nilai }; }),
    garis(aliran.STOK),
    garis(aliran.PAJAK),
    bebanKas.map(function (x) { return { label: x.nama, nilai: -x.nilai }; }),
    garis(aliran.GAJI_BAYAR),
    garis(aliran.KASBON),
    garis(aliran.KASBON_KEMBALI)
  );
  const jumlahkan = function (baris) { return baris.reduce(function (s, x) { return s + x.nilai; }, 0); };
  const kegiatan = [
    { kode: 'OPERASI', nama: 'Kegiatan operasional', baris: operasi },
    { kode: 'INVESTASI', nama: 'Kegiatan investasi', baris: garis(aliran.ASET) },
    { kode: 'PENDANAAN', nama: 'Kegiatan pendanaan', baris: garis(aliran.MODAL).concat(garis(aliran.PRIVE)) },
  ].map(function (k) { return { kode: k.kode, nama: k.nama, baris: k.baris, total: jumlahkan(k.baris) }; });
  const kenaikan = kegiatan.reduce(function (s, k) { return s + k.total; }, 0);
  const kasAwal = dompet.Tunai.awal + dompet.Bank.awal;

  const dompetList = [dompet.Tunai, dompet.Bank].map(function (d) {
    return { id: d.id, nama: d.nama, awal: d.awal, masuk: d.masuk, keluar: d.keluar, akhir: d.awal + d.masuk - d.keluar };
  });

  const pengeluaran = kasPeriode.slice().sort(function (a, b) {
    if (a.tanggal !== b.tanggal) return a.tanggal < b.tanggal ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  }).slice(0, MAKS_BARIS_PENGELUARAN).map(function (e) {
    return {
      id: e.id, tanggal: e.tanggal, jenis: e.jenis, kategori: e.kategori, kelompok: e.kelompok || kelompokKas_(e.jenis, e.kategori),
      dompet: e.dompet || 'Tunai', jumlah: e.jumlah, keterangan: e.keterangan || '', user: e.user || '', status: e.status === 'Batal' ? 'Batal' : 'Aktif',
    };
  });

  const catatan = [
    'Belanja stok & bahan tidak mengurangi laba karena sudah dihitung di HPP saat barang terjual, tetapi tetap mengurangi kas.',
    'Pajak yang dipungut bukan pendapatan: penjualan bersih tidak memuat pajak, sedangkan uang masuk (kas) sudah memuatnya.',
    'Pindah uang antar dompet hanya menggeser saldo; total kas tidak berubah.',
  ];
  if (gajiAbsen) catatan.push('Gaji karyawan dihitung dari absen pada tanggal kerjanya (belum tentu sudah dibayar). Pembayaran gaji hanya mengurangi kas, bukan menambah biaya lagi.');
  if (posisiGaji.kasbonBeredar) catatan.push('Kasbon karyawan yang belum dikembalikan ' + formatRupiahTeks_(posisiGaji.kasbonBeredar) + ' bukan biaya; ini piutang ke karyawan.');
  if (belumCocok) catatan.push(belumCocok + ' penjualan QRIS/Transfer belum dicocokkan (atau berubah); potongan dianggap Rp 0 sampai dicocokkan.');
  if (mulai && dari < mulai) catatan.push('Data sebelum ' + mulai + ' tidak dihitung (tanggal mulai pembukuan).');

  // --- Jurnal otomatis & neraca (dihitung dari data yang sama; lihat jurnalKeuangan_) ---
  const jurnalSemua = jurnalKeuangan_(data, dari, sampai);
  const neraca = hitungNeraca_(jurnalSemua, sampai, dari);
  const jurnalPeriode = jurnalSemua.filter(function (e) { return e.tanggal >= dari; });
  let persediaanFisik = null;
  if (data.persediaanFisik !== undefined && data.persediaanFisik !== null) {
    const buku = neraca.aset.filter(function (a) { return a.akun === 'PERSEDIAAN'; });
    persediaanFisik = { nilai: bulatUang_(data.persediaanFisik), selisih: bulatUang_(data.persediaanFisik) - (buku.length ? buku[0].nilai : 0) };
  }

  return {
    periode: { dari: dari, sampai: sampai, satuan: satuan },
    toko: data.toko || { nama: '', alamat: '', telepon: '' },
    ringkasan: {
      penjualanBersih: penjualanBersih, labaKotor: labaKotor, totalBeban: totalBeban, labaBersih: labaBersih,
      kasMasuk: jual.tunai + jual.bank - potonganMdr + kasMasukEntri, kasKeluar: kasKeluarEntri,
      saldoKasAkhir: dompetList[0].akhir + dompetList[1].akhir, belumCocok: belumCocok,
      gajiBelumDibayar: posisiGaji.gajiBelumDibayar, kasbonBeredar: posisiGaji.kasbonBeredar,
      pajakBelumDisetor: (neraca.kewajiban.filter(function (k) { return k.akun === 'PAJAK'; })[0] || { nilai: 0 }).nilai,
    },
    labaRugi: {
      penjualanKotor: jual.kotor, diskon: jual.diskon, penjualanBersih: penjualanBersih, pajak: jual.pajak, hpp: hpp, labaKotor: labaKotor,
      pendapatanLain: pendapatanLain, totalPendapatanLain: totalPendapatanLain, beban: beban, potonganMdr: potonganMdr,
      totalBeban: totalBeban, labaBersih: labaBersih, gajiAbsen: bulatUang_(gajiAbsen),
    },
    arusKas: { kasAwal: kasAwal, kegiatan: kegiatan, kenaikan: kenaikan, kasAkhir: kasAwal + kenaikan },
    dompet: dompetList,
    penjualanPerMetode: Object.keys(perMetode).map(function (m) { return perMetode[m]; }),
    rincian: urutBucket.map(function (k) {
      const b = bucket[k];
      return {
        kunci: b.kunci, label: b.label, penjualan: b.penjualan, hpp: b.hpp, beban: b.beban,
        labaBersih: b.penjualan - b.hpp + b.pendapatanLain - b.beban, kasMasuk: b.kasMasuk, kasKeluar: b.kasKeluar,
      };
    }),
    pengeluaran: pengeluaran,
    catatan: catatan,
    neraca: neraca,
    jurnal: jurnalPeriode.slice(0, MAKS_ENTRI_JURNAL),
    jurnalPenuh: jurnalPeriode.length > MAKS_ENTRI_JURNAL,
    persediaanFisik: persediaanFisik,
  };
}

// ---------- Jurnal otomatis & neraca ----------
// Jurnal TIDAK disimpan: dihitung dari penjualan, kas, cocokkan, absen & saldo awal setiap kali laporan dibuat. Pengguna tidak pernah
// memilih debit/kredit. Setiap entri seimbang (Σd = Σk) karena disusun berpasangan. Kode akun tetap:
//  Aset: KAS_TUNAI, BANK, PERSEDIAAN, PERALATAN, KASBON (+ PINDAH_TRANSIT hanya bila pasangan pindah uang tidak lengkap, harusnya nol).
//  Kewajiban: UTANG_GAJI, PAJAK. Modal: MODAL, PRIVE. Pendapatan/beban (menjadi laba): PENJUALAN, HPP, PDPT_LAIN:<kategori>, BEBAN:<kategori>.
const MAKS_ENTRI_JURNAL = 1000;
const NAMA_AKUN_JURNAL = Object.freeze({
  KAS_TUNAI: 'Kas tunai', BANK: 'Rekening bank & QRIS', PERSEDIAAN: 'Persediaan barang & bahan', PERALATAN: 'Perlengkapan & peralatan',
  KASBON: 'Kasbon karyawan', PINDAH_TRANSIT: 'Uang dalam perpindahan', UTANG_GAJI: 'Gaji belum dibayar', PAJAK: 'Pajak penjualan belum disetor',
  MODAL: 'Modal pemilik', PRIVE: 'Ambil uang pemilik', PENJUALAN: 'Penjualan (bersih diskon)', HPP: 'Harga pokok penjualan',
});
const AKUN_ASET = Object.freeze(['KAS_TUNAI', 'BANK', 'PERSEDIAAN', 'PERALATAN', 'KASBON', 'PINDAH_TRANSIT']);
const AKUN_KEWAJIBAN = Object.freeze(['UTANG_GAJI', 'PAJAK']);
const AKUN_BEBAN_MDR = 'BEBAN:Biaya admin bank & MDR';
const AKUN_BEBAN_GAJI = 'BEBAN:Gaji karyawan (dari absen)';

function namaAkun_(kode) {
  if (NAMA_AKUN_JURNAL[kode]) return NAMA_AKUN_JURNAL[kode];
  const i = String(kode).indexOf(':');
  if (i > 0) {
    const sisa = kode.slice(i + 1);
    if (kode.slice(0, i) === 'BEBAN') return 'Biaya: ' + sisa;
    if (kode.slice(0, i) === 'PDPT_LAIN') return 'Pendapatan lain: ' + sisa;
  }
  return String(kode);
}

/** 'ASET' | 'KEWAJIBAN' | 'MODAL' | 'LABA' (pendapatan & beban yang menjadi laba). */
function kelasAkun_(kode) {
  if (AKUN_ASET.indexOf(kode) !== -1) return 'ASET';
  if (AKUN_KEWAJIBAN.indexOf(kode) !== -1) return 'KEWAJIBAN';
  if (kode === 'MODAL' || kode === 'PRIVE') return 'MODAL';
  return 'LABA';
}

function akunDompet_(dompet) { return dompet === 'Bank' ? 'BANK' : 'KAS_TUNAI'; }

/** Akun lawan sebuah kategori kas menurut kelompoknya (kelompok tak dikenal dianggap BEBAN). */
function akunLawanKas_(kelompok, e) {
  const label = e.jenis === 'Masuk' && e.kategori === 'Lainnya' ? 'Pemasukan lainnya' : e.kategori;
  switch (kelompok) {
    case 'STOK': return 'PERSEDIAAN';
    case 'ASET': return 'PERALATAN';
    case 'PAJAK': return 'PAJAK';
    case 'PRIVE': return 'PRIVE';
    case 'MODAL': return 'MODAL';
    case 'PENDAPATAN': return 'PDPT_LAIN:' + label;
    case 'GAJI_BAYAR': return 'UTANG_GAJI';
    case 'KASBON':
    case 'KASBON_KEMBALI': return 'KASBON';
    default: return 'BEBAN:' + label;
  }
}

/**
 * Semua kejadian keuangan sejak tanggal mulai pembukuan (atau sejak awal) sampai `sampai` → entri jurnal terurut tanggal:
 * [{tanggal:'yyyy-MM-dd', sumber, ref, keterangan, baris:[{akun, nama, d, k}]}]. `data` sama dengan hitungLaporanKeuangan_
 * (+ saldoAwal.Persediaan, detail harus memuat SEMUA nota yang ikut dihitung agar HPP/persediaan lengkap).
 * Aturan: penjualan Lunas dikumpulkan per hari × metode: D kas/bank (total); K PENJUALAN (subtotal−diskon); K PAJAK; D HPP / K PERSEDIAAN.
 * MDR: D BEBAN MDR / K BANK. Kas: dompet masuk = D dompet, keluar = K dompet; lawannya menurut kelompok (lihat akunLawanKas_).
 * PINDAH: dua baris berpasangan (Ref, atau tanggal+jumlah) → satu entri D tujuan / K asal. Absen per hari: D BEBAN gaji / K UTANG_GAJI.
 * Kasbon kembali lewat potong gaji: D UTANG_GAJI / K KASBON. Saldo awal (tunai, bank, persediaan) → K MODAL pada tanggal mulai
 * (atau tanggal kejadian paling awal). Kas Batal & nota Batal diabaikan. `dari` hanya dipakai bila tak ada kejadian sama sekali.
 */
function jurnalKeuangan_(data, dari, sampai) {
  const mulai = data.mulai || '';
  const dipakai = function (h) { return (!mulai || h >= mulai) && h <= sampai; };
  const entri = [];
  const garis = function (akun, d, k) { return { akun: akun, nama: namaAkun_(akun), d: bulatUang_(d), k: bulatUang_(k) }; };
  const D = function (akun, n) { return garis(akun, n, 0); };
  const K = function (akun, n) { return garis(akun, 0, n); };
  const tambah = function (tanggal, sumber, ref, keterangan, baris) {
    const isi = baris.filter(function (b) { return b.d !== 0 || b.k !== 0; });
    if (isi.length) entri.push({ tanggal: tanggal, sumber: sumber, ref: ref || '', keterangan: keterangan, baris: isi });
  };

  // --- Penjualan per hari × metode ---
  const hppNota = {};
  (data.detail || []).forEach(function (x) { hppNota[x.noNota] = (hppNota[x.noNota] || 0) + bulatUang_(x.hpp * x.qty); });
  const lunas = data.trx.filter(function (t) { return t.status !== 'Batal' && dipakai(t.hari); });
  const grup = {};
  const urutGrup = [];
  lunas.forEach(function (t) {
    const kunci = t.hari + '|' + t.metode;
    if (!grup[kunci]) {
      grup[kunci] = { hari: t.hari, metode: t.metode, nota: [], total: 0, bersih: 0, pajak: 0, hpp: 0 };
      urutGrup.push(grup[kunci]);
    }
    const g = grup[kunci];
    g.nota.push(t.noNota);
    g.total += t.total;
    g.bersih += t.subtotal - t.diskon;
    g.pajak += t.pajak;
    g.hpp += hppNota[t.noNota] || 0;
  });
  urutGrup.forEach(function (g) {
    const nota = g.nota.slice().sort();
    tambah(g.hari, 'PENJUALAN', nota.length === 1 ? nota[0] : nota[0] + ' s.d. ' + nota[nota.length - 1],
      'Penjualan ' + g.metode + ' (' + nota.length + ' nota)',
      [D(akunDompet_(g.metode === 'Tunai' ? 'Tunai' : 'Bank'), g.total), K('PENJUALAN', g.bersih), K('PAJAK', g.pajak), D('HPP', g.hpp), K('PERSEDIAAN', g.hpp)]);
  });

  // --- Potongan MDR (hasil Cocokkan) ---
  susunCocokkan_(agregatPenjualanNonTunai_(lunas), data.cocokkan || []).forEach(function (c) {
    if (c.potongan > 0) tambah(c.tanggal, 'MDR', '', 'Potongan ' + c.metode + ' (biaya admin & MDR)', [D(AKUN_BEBAN_MDR, c.potongan), K('BANK', c.potongan)]);
  });

  // --- Kas ---
  const pindah = [];
  (data.kas || []).forEach(function (e) {
    const hari = String(e.tanggal).slice(0, 10);
    const jumlah = bulatUang_(e.jumlah);
    if (e.status === 'Batal' || !dipakai(hari) || !(jumlah > 0) || (e.jenis !== 'Masuk' && e.jenis !== 'Keluar')) return;
    const kelompok = e.kelompok || kelompokKas_(e.jenis, e.kategori);
    const masuk = e.jenis === 'Masuk';
    if (kelompok === 'PINDAH') {
      pindah.push({ e: e, hari: hari, masuk: masuk, jumlah: jumlah, akun: akunDompet_(e.dompet), terpakai: false });
      return;
    }
    let akunKas;
    if (e.dompet === DOMPET_POTONG) {
      if (kelompok !== 'KASBON_KEMBALI') return; // potong gaji hanya untuk kasbon dikembalikan
      akunKas = 'UTANG_GAJI'; // tanpa uang bergerak: utang gaji berkurang, kasbon berkurang
    } else {
      akunKas = akunDompet_(e.dompet);
    }
    const lawan = akunLawanKas_(kelompok, e);
    const ket = e.kategori + (e.keterangan ? ' – ' + e.keterangan : '');
    tambah(hari, 'KAS', e.id, ket, masuk ? [D(akunKas, jumlah), K(lawan, jumlah)] : [D(lawan, jumlah), K(akunKas, jumlah)]);
  });
  // Pindah uang: pasangkan Keluar (asal) dengan Masuk (tujuan) lewat Ref, lalu lewat tanggal+jumlah; sisanya lewat akun perantara.
  const keluar = pindah.filter(function (p) { return !p.masuk; });
  const pasangkan = function (cocok) {
    pindah.forEach(function (m) {
      if (!m.masuk || m.terpakai) return;
      const k = keluar.find(function (x) { return !x.terpakai && x.jumlah === m.jumlah && x.hari === m.hari && cocok(x, m); });
      if (!k) return;
      k.terpakai = true;
      m.terpakai = true;
      tambah(k.hari, 'PINDAH', String(k.e.ref || k.e.id || ''), k.e.keterangan || 'Pindah uang', [D(m.akun, m.jumlah), K(k.akun, k.jumlah)]);
    });
  };
  pasangkan(function (k, m) { return String(k.e.ref || '').trim() !== '' && String(k.e.ref).trim() === String(m.e.ref || '').trim(); });
  pasangkan(function () { return true; });
  pindah.forEach(function (p) {
    if (p.terpakai) return;
    tambah(p.hari, 'PINDAH', String(p.e.id || ''), (p.e.keterangan || 'Pindah uang') + ' (pasangan tidak lengkap)',
      p.masuk ? [D(p.akun, p.jumlah), K('PINDAH_TRANSIT', p.jumlah)] : [D('PINDAH_TRANSIT', p.jumlah), K(p.akun, p.jumlah)]);
  });

  // --- Gaji dari absen (akrual), digabung per hari ---
  const perHari = {};
  const urutHari = [];
  (data.absen || []).forEach(function (a) {
    const hari = String(a.tanggal).slice(0, 10);
    if (!dipakai(hari) || !(a.nominal > 0)) return;
    if (!perHari[hari]) { perHari[hari] = { nominal: 0, orang: {} }; urutHari.push(hari); }
    perHari[hari].nominal += a.nominal;
    perHari[hari].orang[a.karyawan] = true;
  });
  urutHari.forEach(function (hari) {
    const g = perHari[hari];
    tambah(hari, 'ABSEN', '', 'Gaji dari absen (' + Object.keys(g.orang).length + ' karyawan)', [D(AKUN_BEBAN_GAJI, g.nominal), K('UTANG_GAJI', g.nominal)]);
  });

  // --- Urutkan (stabil) & sisipkan saldo awal di paling depan ---
  const urut = entri.map(function (e, i) { return { e: e, i: i }; });
  urut.sort(function (a, b) { return a.e.tanggal < b.e.tanggal ? -1 : a.e.tanggal > b.e.tanggal ? 1 : a.i - b.i; });
  const hasil = urut.map(function (x) { return x.e; });
  const sa = data.saldoAwal || {};
  const awal = { Tunai: bulatUang_(sa.Tunai), Bank: bulatUang_(sa.Bank), Persediaan: bulatUang_(sa.Persediaan) };
  if (awal.Tunai || awal.Bank || awal.Persediaan) {
    let tanggal = mulai || (hasil.length ? hasil[0].tanggal : dari);
    if (tanggal > sampai) tanggal = sampai;
    hasil.unshift({
      tanggal: tanggal, sumber: 'SALDO_AWAL', ref: '', keterangan: 'Saldo awal pembukuan',
      baris: [D('KAS_TUNAI', awal.Tunai), D('BANK', awal.Bank), D('PERSEDIAAN', awal.Persediaan), K('MODAL', awal.Tunai + awal.Bank + awal.Persediaan)]
        .filter(function (b) { return b.d !== 0 || b.k !== 0; }),
    });
  }
  return hasil;
}

/**
 * Neraca per tanggal `sampai` dari jurnal. `dari` memisahkan laba sebelum periode (laba ditahan) dari laba periode ini.
 * → {tanggal, aset:[{akun,nama,nilai}], totalAset, kewajiban:[...], totalKewajiban, modal:[{nama,nilai}], totalModal, seimbang, selisih}.
 * Akun bernilai 0 tidak ditampilkan (kas tunai & bank selalu).
 */
function hitungNeraca_(jurnal, sampai, dari) {
  const saldo = {};
  let labaSebelum = 0;
  let labaPeriode = 0;
  jurnal.forEach(function (e) {
    if (e.tanggal > sampai) return;
    const sebelum = !!dari && e.tanggal < dari;
    e.baris.forEach(function (b) {
      const bersih = (b.d || 0) - (b.k || 0);
      if (kelasAkun_(b.akun) === 'LABA') {
        if (sebelum) labaSebelum -= bersih;
        else labaPeriode -= bersih;
      } else {
        saldo[b.akun] = (saldo[b.akun] || 0) + bersih;
      }
    });
  });
  const ambil = function (daftar, tanda, selalu) {
    return daftar.map(function (a) { return { akun: a, nama: namaAkun_(a), nilai: bulatUang_(tanda * (saldo[a] || 0)) }; })
      .filter(function (x) { return x.nilai !== 0 || selalu.indexOf(x.akun) !== -1; });
  };
  const aset = ambil(AKUN_ASET, 1, ['KAS_TUNAI', 'BANK']);
  const kewajiban = ambil(AKUN_KEWAJIBAN, -1, []);
  const modal = [{ nama: 'Modal pemilik', nilai: bulatUang_(-(saldo.MODAL || 0)) }];
  if (saldo.PRIVE) modal.push({ nama: 'Ambil uang pemilik', nilai: bulatUang_(-(saldo.PRIVE || 0)) });
  if (labaSebelum) modal.push({ nama: 'Laba ditahan (sebelum periode ini)', nilai: bulatUang_(labaSebelum) });
  modal.push({ nama: 'Laba periode ini', nilai: bulatUang_(labaPeriode) });
  const jumlah = function (daftar) { return daftar.reduce(function (s, x) { return s + x.nilai; }, 0); };
  const totalAset = jumlah(aset);
  const totalKewajiban = jumlah(kewajiban);
  const totalModal = jumlah(modal);
  const selisih = totalAset - (totalKewajiban + totalModal);
  return {
    tanggal: sampai, aset: aset, totalAset: totalAset, kewajiban: kewajiban, totalKewajiban: totalKewajiban,
    modal: modal, totalModal: totalModal, seimbang: Math.abs(selisih) < 1, selisih: selisih,
  };
}

// ---------- Karyawan, absen & gaji ----------

const MAKS_BARIS_ABSEN = 200;
const MAKS_LEMBUR_JAM = 24;
const MAKS_TARIF_KARYAWAN = 100000000;
const BATAS_JAM_S1 = 14; // shift dibuka sebelum jam ini = S1, selain itu S2
const BATAS_JAM_S2_TUTUP = 18; // shift pagi yang baru ditutup sesudah jam ini juga mencakup S2

/** Validasi data karyawan dari form. id kosong = karyawan baru. urutan kosong = otomatis (null). */
function normalisasiKaryawan_(input) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data karyawan tidak valid.');
  const tarif = function (v, nama) { return bulatUang_(angkaBersih_(v, nama, { min: 0, maks: MAKS_TARIF_KARYAWAN, bawaan: 0 })); };
  const kosongUrutan = input.urutan === undefined || input.urutan === null || input.urutan === '';
  return {
    id: teksBersih_(input.id, 20, 'ID karyawan'),
    nama: teksBersih_(input.nama, 60, 'Nama karyawan', true),
    username: teksBersih_(input.username, 30, 'Akun pengguna').toLowerCase(),
    tarifS1: tarif(input.tarifS1, 'Tarif S1'),
    tarifS2: tarif(input.tarifS2, 'Tarif S2'),
    tarifLembur: tarif(input.tarifLembur, 'Tarif lembur per jam'),
    urutan: kosongUrutan ? null : Math.floor(angkaBersih_(input.urutan, 'Urutan', { min: 0, maks: 9999 })),
    aktif: !(input.aktif === false || input.aktif === 'Tidak'),
  };
}

/** ID berikutnya KRY-001, KRY-002, ... dari daftar ID yang ada. */
function idKaryawanBerikut_(daftarId) {
  let maks = 0;
  daftarId.forEach(function (id) {
    const m = /^KRY-(\d+)$/.exec(String(id));
    if (m) maks = Math.max(maks, Number(m[1]));
  });
  return 'KRY-' + String(maks + 1).padStart(3, '0');
}

/** Tanggal absen: kosong = hari ini; tidak boleh di masa depan; maksimal 400 hari ke belakang. */
function normalisasiTanggalAbsen_(v, hariIni) {
  if (v === undefined || v === null || v === '') return hariIni;
  const t = String(v);
  if (!validTanggal_(t)) throw galat_('VALIDASI', 'Format tanggal harus YYYY-MM-DD.');
  if (t > hariIni) throw galat_('VALIDASI', 'Tanggal absen tidak boleh di masa depan.');
  if (t < geserHari_(hariIni, -MAKS_HARI_MUNDUR_KAS)) throw galat_('VALIDASI', 'Tanggal absen maksimal ' + MAKS_HARI_MUNDUR_KAS + ' hari ke belakang.');
  return t;
}

function bitAbsen_(v, nama) {
  if (v === true || v === 1 || v === '1') return 1;
  if (v === false || v === 0 || v === '0' || v === '' || v === null || v === undefined) return 0;
  throw galat_('VALIDASI', nama + ' harus 0 (tidak masuk) atau 1 (masuk).');
}

/** Gaji sehari = S1 × tarif S1 + S2 × tarif S2 + jam lembur × tarif lembur, dibulatkan ke rupiah. */
function hitungNominalAbsen_(a, tarif) {
  return bulatUang_(a.s1 * tarif.tarifS1 + a.s2 * tarif.tarifS2 + a.lembur * tarif.tarifLembur);
}

/**
 * Validasi simpanAbsen: (tanggal, [{karyawan, s1, s2, lembur, keterangan}]) → {tanggal, baris}.
 * Semua baris divalidasi sebelum ada yang ditulis.
 */
function normalisasiAbsenHarian_(tanggal, daftar, hariIni) {
  const t = normalisasiTanggalAbsen_(tanggal, hariIni);
  if (!Array.isArray(daftar) || !daftar.length) throw galat_('VALIDASI', 'Tidak ada data absen yang disimpan.');
  if (daftar.length > MAKS_BARIS_ABSEN) throw galat_('VALIDASI', 'Maksimal ' + MAKS_BARIS_ABSEN + ' karyawan sekali simpan.');
  const sudah = {};
  const baris = daftar.map(function (b, i) {
    const no = 'Baris ' + (i + 1) + ': ';
    if (!b || typeof b !== 'object') throw galat_('VALIDASI', no + 'data tidak valid.');
    const karyawan = String(b.karyawan || '').trim();
    if (!karyawan) throw galat_('VALIDASI', no + 'karyawan wajib diisi.');
    if (sudah[karyawan]) throw galat_('VALIDASI', no + 'karyawan ' + karyawan + ' muncul dua kali.');
    sudah[karyawan] = true;
    try {
      const lembur = Math.round(angkaBersih_(b.lembur, 'Lembur', { min: 0, maks: MAKS_LEMBUR_JAM, bawaan: 0 }) * 100) / 100;
      return {
        karyawan: karyawan, s1: bitAbsen_(b.s1, 'S1'), s2: bitAbsen_(b.s2, 'S2'), lembur: lembur,
        keterangan: teksBersih_(b.keterangan, 200, 'Keterangan'),
      };
    } catch (e) {
      if (e.bisnis) throw galat_(e.kode, no + e.message);
      throw e;
    }
  });
  return { tanggal: t, baris: baris };
}

function menitDariJam_(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Usulan absen dari shift kasir pada satu hari: {username: {s1, s2}}.
 * daftar = [{kasir, hariBuka, jamBuka:'HH:mm', hariTutup:'yyyy-MM-dd'|'', jamTutup:'HH:mm'|''}].
 * Aturan: dibuka sebelum 14:00 → S1, selain itu S2. Shift pagi yang ditutup sesudah 18:00 (atau lewat tengah malam) meliputi
 * dua sesi, jadi S2 ikut tercentang. Shift yang masih terbuka hanya dinilai dari jam bukanya. Beberapa shift satu orang digabung.
 */
function usulanAbsenDariShift_(daftar) {
  const hasil = {};
  (daftar || []).forEach(function (s) {
    const buka = menitDariJam_(s.jamBuka);
    if (buka === null || !s.kasir) return;
    const u = hasil[s.kasir] || (hasil[s.kasir] = { s1: 0, s2: 0 });
    if (buka < BATAS_JAM_S1 * 60) {
      u.s1 = 1;
      const tutup = menitDariJam_(s.jamTutup);
      if (tutup !== null && ((s.hariTutup && s.hariTutup > s.hariBuka) || tutup >= BATAS_JAM_S2_TUTUP * 60)) u.s2 = 1;
    } else {
      u.s2 = 1;
    }
  });
  return hasil;
}

/** Tanggal pembayaran gaji yang dibebankan: akhir periode dari Ref 'ID@dari..sampai', selain itu tanggal kas. */
function tanggalAtribusiGaji_(e) {
  const m = /@(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(String(e.ref || ''));
  return m ? m[2] : String(e.tanggal).slice(0, 10);
}

/** Entri kas yang melunasi gaji (bayar gaji, atau kasbon dikembalikan lewat potong gaji). */
function pelunasanGaji_(e, kelompok) {
  return kelompok === 'GAJI_BAYAR' || (kelompok === 'KASBON_KEMBALI' && e.dompet === DOMPET_POTONG);
}

/**
 * Rekap gaji per karyawan untuk dari..sampai.
 * data: { karyawan:[{id,nama,aktif,urutan}], absen:[{tanggal,karyawan,s1,s2,lembur,nominal}],
 *         kas:[{tanggal,jenis,kategori,kelompok?,jumlah,dompet,status,karyawan,ref}] }.
 *  gaji = Σ nominal absen periode; sudahDibayar = Σ bayar gaji + kasbon kembali cara GAJI yang dibebankan ke periode ini (tanggal kas,
 *  atau akhir periode bila dibayar lewat bayarGajiPeriode); kasbon = saldo kasbon s/d `sampai` (semua cara);
 *  sisaGaji = gaji − sudahDibayar; potongKasbon = max(0, min(kasbon, saldo kasbon saat ini, sisaGaji)); dibayarBersih = sisaGaji − potongKasbon.
 * Karyawan nonaktif hanya tampil bila ada angka.
 */
function rekapGaji_(data, dari, sampai) {
  const peta = {};
  const baris = function (id) {
    if (!peta[id]) peta[id] = { karyawan: id, nama: id, aktif: true, urutan: 9999, s1: 0, s2: 0, lembur: 0, gaji: 0, sudahDibayar: 0, kasbon: 0, kasbonKini: 0 };
    return peta[id];
  };
  (data.karyawan || []).forEach(function (k) {
    const b = baris(k.id);
    b.nama = k.nama;
    b.aktif = k.aktif !== false;
    b.urutan = k.urutan || 0;
  });
  (data.absen || []).forEach(function (a) {
    const hari = String(a.tanggal).slice(0, 10);
    if (hari < dari || hari > sampai) return;
    const b = baris(a.karyawan);
    b.s1 += a.s1;
    b.s2 += a.s2;
    b.lembur += a.lembur;
    b.gaji += a.nominal;
  });
  (data.kas || []).forEach(function (e) {
    if (!e.karyawan || e.status === 'Batal') return;
    const kelompok = e.kelompok || kelompokKas_(e.jenis, e.kategori);
    const b = baris(e.karyawan);
    if (pelunasanGaji_(e, kelompok)) {
      const t = tanggalAtribusiGaji_(e);
      if (t >= dari && t <= sampai) b.sudahDibayar += e.jumlah;
    }
    if (kelompok === 'KASBON' || kelompok === 'KASBON_KEMBALI') {
      const nilai = kelompok === 'KASBON' ? e.jumlah : -e.jumlah;
      b.kasbonKini += nilai;
      if (String(e.tanggal).slice(0, 10) <= sampai) b.kasbon += nilai;
    }
  });
  const kolomJumlah = ['s1', 's2', 'lembur', 'gaji', 'sudahDibayar', 'kasbon', 'sisaGaji', 'potongKasbon', 'dibayarBersih'];
  const total = {};
  kolomJumlah.forEach(function (k) { total[k] = 0; });
  const hasil = [];
  Object.keys(peta).forEach(function (id) {
    const b = peta[id];
    b.lembur = Math.round(b.lembur * 100) / 100;
    b.sisaGaji = b.gaji - b.sudahDibayar;
    b.potongKasbon = Math.max(0, Math.min(b.kasbon, b.kasbonKini, b.sisaGaji));
    b.dibayarBersih = b.sisaGaji - b.potongKasbon;
    if (!b.aktif && !(b.s1 || b.s2 || b.lembur || b.gaji || b.sudahDibayar || b.kasbon)) return;
    delete b.kasbonKini;
    hasil.push(b);
  });
  hasil.sort(function (a, b) { return a.urutan !== b.urutan ? a.urutan - b.urutan : a.nama < b.nama ? -1 : a.nama > b.nama ? 1 : 0; });
  hasil.forEach(function (b) {
    kolomJumlah.forEach(function (k) { total[k] += b[k]; });
    delete b.urutan;
  });
  total.lembur = Math.round(total.lembur * 100) / 100;
  return { dari: dari, sampai: sampai, baris: hasil, total: total };
}

/**
 * Posisi gaji s/d `sampai` (abaikan data sebelum `mulai` bila diisi):
 * gajiBelumDibayar = Σ nominal absen − Σ bayar gaji − Σ kasbon kembali cara GAJI (utang gaji ke karyawan);
 * kasbonBeredar = Σ kasbon − Σ kasbon kembali semua cara (piutang ke karyawan).
 */
function ringkasanGaji_(absen, kas, sampai, mulai) {
  const dipakai = function (h) { return h <= sampai && (!mulai || h >= mulai); };
  let belum = 0;
  let kasbon = 0;
  (absen || []).forEach(function (a) {
    if (dipakai(String(a.tanggal).slice(0, 10))) belum += a.nominal;
  });
  (kas || []).forEach(function (e) {
    if (e.status === 'Batal' || !dipakai(String(e.tanggal).slice(0, 10))) return;
    const kelompok = e.kelompok || kelompokKas_(e.jenis, e.kategori);
    if (pelunasanGaji_(e, kelompok)) belum -= e.jumlah;
    if (kelompok === 'KASBON') kasbon += e.jumlah;
    else if (kelompok === 'KASBON_KEMBALI') kasbon -= e.jumlah;
  });
  return { gajiBelumDibayar: belum, kasbonBeredar: kasbon };
}

/** Saldo kasbon per karyawan: {baris:[{karyawan,nama,aktif,diberi,kembali,saldo}], total}. Nonaktif tampil bila ada saldo/riwayat. */
function ringkasKasbon_(karyawan, kas) {
  const peta = {};
  const urut = [];
  const baris = function (id, nama, aktif) {
    if (!peta[id]) {
      peta[id] = { karyawan: id, nama: nama || id, aktif: aktif !== false, diberi: 0, kembali: 0, saldo: 0 };
      urut.push(peta[id]);
    }
    return peta[id];
  };
  (karyawan || []).forEach(function (k) { baris(k.id, k.nama, k.aktif); });
  (kas || []).forEach(function (e) {
    if (!e.karyawan || e.status === 'Batal') return;
    const kelompok = e.kelompok || kelompokKas_(e.jenis, e.kategori);
    if (kelompok !== 'KASBON' && kelompok !== 'KASBON_KEMBALI') return;
    const b = baris(e.karyawan);
    if (kelompok === 'KASBON') b.diberi += e.jumlah;
    else b.kembali += e.jumlah;
  });
  const total = { diberi: 0, kembali: 0, saldo: 0 };
  const hasil = urut.filter(function (b) { return b.aktif || b.diberi || b.kembali; });
  hasil.forEach(function (b) {
    b.saldo = b.diberi - b.kembali;
    total.diberi += b.diberi;
    total.kembali += b.kembali;
    total.saldo += b.saldo;
  });
  return { baris: hasil, total: total };
}

/**
 * Validasi kasbon / kasbon kembali / bayar gaji manual. tipe: 'kasbon' | 'kembali' | 'gaji'.
 * Kasbon kembali: cara 'TUNAI' (uang masuk ke dompet) atau 'GAJI' (dipotong gaji: tanpa uang bergerak, Dompet 'Potong gaji').
 */
function normalisasiKasKaryawan_(input, tipe, hariIni) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data tidak valid.');
  const karyawan = teksBersih_(input.karyawan, 20, 'Karyawan', true);
  const jumlah = bulatUang_(angkaBersih_(input.jumlah, 'Jumlah', { lebihDari: 0 }));
  if (!(jumlah > 0)) throw galat_('VALIDASI', 'Jumlah harus lebih dari 0.');
  let cara = 'TUNAI';
  if (tipe === 'kembali') {
    cara = String(input.cara || 'TUNAI').toUpperCase();
    if (cara !== 'TUNAI' && cara !== 'GAJI') throw galat_('VALIDASI', 'Cara pengembalian harus TUNAI atau GAJI.');
  }
  return {
    karyawan: karyawan, jumlah: jumlah, cara: cara, tanggal: normalisasiTanggalKas_(input.tanggal, hariIni),
    dompet: cara === 'GAJI' ? DOMPET_POTONG : normalisasiDompet_(input.dompet),
    keterangan: teksBersih_(input.keterangan, 150, 'Keterangan'),
  };
}

/** Validasi bayarGajiPeriode: {karyawan, dari, sampai, tanggal (bayar), dompet}. Periode maks 366 hari. */
function normalisasiBayarPeriode_(input, hariIni) {
  if (!input || typeof input !== 'object') throw galat_('VALIDASI', 'Data pembayaran tidak valid.');
  const karyawan = teksBersih_(input.karyawan, 20, 'Karyawan', true);
  const r = rentangLaporan_(input.dari, input.sampai, hariIni);
  return { karyawan: karyawan, dari: r.dari, sampai: r.sampai, tanggal: normalisasiTanggalKas_(input.tanggal, hariIni), dompet: normalisasiDompet_(input.dompet) };
}
