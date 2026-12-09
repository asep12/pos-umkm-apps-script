/**
 * Tes.js — uji fungsi murni di Logika.js. Tidak menulis ke sheet.
 * Jalankan "jalankanTes" dari editor Apps Script atau menu POS > Jalankan Tes Logika.
 */

function jalankanTes() {
  const hasil = { lulus: 0, gagal: [] };
  const kasus = daftarKasusTes_();
  Object.keys(kasus).forEach(function (nama) {
    try {
      kasus[nama]();
      hasil.lulus++;
      console.log('✔ ' + nama);
    } catch (e) {
      hasil.gagal.push(nama + ': ' + e.message);
      console.log('✘ ' + nama + ' — ' + e.message);
    }
  });
  const ringkas = hasil.lulus + ' lulus, ' + hasil.gagal.length + ' gagal' +
    (hasil.gagal.length ? '\n\n' + hasil.gagal.join('\n') : '');
  console.log(ringkas);
  try {
    SpreadsheetApp.getUi().alert('Tes Logika POS', ringkas, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // Dijalankan dari editor: hasil cukup di log eksekusi.
  }
  return ringkas;
}

function samaDengan_(aktual, harapan, pesan) {
  const a = JSON.stringify(aktual);
  const h = JSON.stringify(harapan);
  if (a !== h) throw new Error((pesan || 'tidak sama') + ' — dapat ' + a + ', harap ' + h);
}

function harusGalat_(fn, kode) {
  try {
    fn();
  } catch (e) {
    if (kode && e.kode !== kode) throw new Error('kode galat ' + e.kode + ', harap ' + kode);
    return e;
  }
  throw new Error('seharusnya melempar galat ' + (kode || ''));
}

/** Data uji laporan keuangan (hasil hitungan tangan ada di kasus tes di bawah). */
function dataUjiKeuangan_() {
  const kas = function (id, tgl, jenis, kategori, jumlah, dompet, status, ket) {
    return { id: id, tanggal: tgl + ' 10:00', jenis: jenis, kategori: kategori, jumlah: jumlah, dompet: dompet, status: status || '', keterangan: ket || '', user: 'admin' };
  };
  return {
    toko: { nama: 'Toko Uji', alamat: 'Jl. Uji', telepon: '08' },
    mulai: '',
    saldoAwal: { Tunai: 100000, Bank: 20000 },
    trx: [
      { noNota: 'D', hari: '2026-11-30', metode: 'Tunai', status: 'Lunas', subtotal: 40000, diskon: 0, pajak: 0, total: 40000 },
      { noNota: 'A', hari: '2026-12-01', metode: 'Tunai', status: 'Lunas', subtotal: 100000, diskon: 10000, pajak: 0, total: 90000 },
      { noNota: 'B', hari: '2026-12-02', metode: 'QRIS', status: 'Lunas', subtotal: 50000, diskon: 0, pajak: 5000, total: 55000 },
      { noNota: 'C', hari: '2026-12-02', metode: 'Tunai', status: 'Batal', subtotal: 20000, diskon: 0, pajak: 0, total: 20000 },
    ],
    detail: [
      { noNota: 'A', qty: 2, hpp: 20000 }, { noNota: 'B', qty: 1, hpp: 15000 }, { noNota: 'D', qty: 1, hpp: 9999 }, { noNota: 'C', qty: 1, hpp: 8888 },
    ],
    kas: [
      kas('K7', '2026-11-29', 'Masuk', 'Pendapatan lain', 5000, 'Tunai'),
      kas('K1', '2026-12-01', 'Keluar', 'Belanja stok & bahan', 30000, 'Tunai'),
      kas('K2', '2026-12-02', 'Keluar', 'Sewa tempat', 20000, 'Bank'),
      kas('K3', '2026-12-02', 'Keluar', 'Perlengkapan & peralatan', 10000, 'Tunai'),
      kas('K8', '2026-12-02', 'Masuk', 'Pendapatan lain', 7000, 'Tunai'),
      kas('K4', '2026-12-03', 'Masuk', 'Tambahan modal', 100000, 'Bank'),
      kas('K5', '2026-12-03', 'Keluar', 'Ambil uang pemilik', 25000, 'Tunai'),
      kas('K6', '2026-12-03', 'Keluar', 'Operasional', 99999, 'Tunai', 'Batal'),
      kas('K9', '2026-12-03', 'Keluar', 'Pindah uang', 50000, 'Tunai'),
      kas('K10', '2026-12-03', 'Masuk', 'Pindah uang', 50000, 'Bank'),
    ],
    cocokkan: [{ tanggal: '2026-12-02', metode: 'QRIS', penjualan: 55000, diterima: 54000 }],
  };
}

function dataUjiItem_() {
  const daftar = [
    { id: 'ITM-0001', nama: 'Gula Pasir', tipe: 'Barang', satuan: 'kg', hargaBeli: 14000, hargaJual: 16000, stok: 10, lacak: true, aktif: true },
    { id: 'ITM-0002', nama: 'Kopi Bubuk', tipe: 'Bahan', satuan: 'gram', hargaBeli: 150, hargaJual: 0, stok: 100, lacak: true, aktif: true },
    { id: 'ITM-0003', nama: 'Gula Bahan', tipe: 'Bahan', satuan: 'gram', hargaBeli: 15, hargaJual: 0, stok: 50, lacak: true, aktif: true },
    { id: 'ITM-0004', nama: 'Kopi Hitam', tipe: 'Menu', satuan: 'gelas', hargaBeli: 2400, hargaJual: 8000, stok: 0, lacak: true, aktif: true },
    { id: 'ITM-0005', nama: 'Kopi Manis', tipe: 'Menu', satuan: 'gelas', hargaBeli: 2550, hargaJual: 9000, stok: 0, lacak: true, aktif: true },
    { id: 'ITM-0006', nama: 'Nasi Goreng', tipe: 'Menu', satuan: 'porsi', hargaBeli: 9000, hargaJual: 15000, stok: 0, lacak: false, aktif: true },
    { id: 'ITM-0007', nama: 'Barang Lama', tipe: 'Barang', satuan: 'pcs', hargaBeli: 1000, hargaJual: 2000, stok: 5, lacak: true, aktif: false },
  ];
  const peta = {};
  daftar.forEach(function (i) { peta[i.id] = i; });
  const resep = {
    'ITM-0004': [{ idBahan: 'ITM-0002', qty: 16 }],
    'ITM-0005': [{ idBahan: 'ITM-0002', qty: 16 }, { idBahan: 'ITM-0003', qty: 10 }],
  };
  return { peta: peta, resep: resep };
}

function daftarKasusTes_() {
  return {
    'bulatUang_ membulatkan ke rupiah': function () {
      samaDengan_(bulatUang_(1500.5), 1501);
      samaDengan_(bulatUang_('abc'), 0);
    },
    'bulatQty_ menghindari galat desimal': function () {
      samaDengan_(bulatQty_(0.1 + 0.2), 0.3);
      samaDengan_(bulatQty_(1.23456), 1.235);
    },
    'margin_ dihitung dari harga jual': function () {
      samaDengan_(margin_(10000, 7500), 0.25);
      samaDengan_(margin_(0, 100), null);
    },
    'pinLemah_ mengenali pola lemah': function () {
      samaDengan_(pinLemah_('0000'), true);
      samaDengan_(pinLemah_('123456'), true);
      samaDengan_(pinLemah_('654321'), true);
      samaDengan_(pinLemah_('481937'), false);
      samaDengan_(validPin_('12a4'), false);
      samaDengan_(validPin_('1234567'), false);
      samaDengan_([panjangPinMinimal_('Admin'), panjangPinMinimal_('Kasir')], [6, 4]);
    },
    'idItemBerikut_ melanjutkan nomor terbesar': function () {
      samaDengan_(idItemBerikut_([]), 'ITM-0001');
      samaDengan_(idItemBerikut_(['ITM-0009', 'ITM-0002', 'lain']), 'ITM-0010');
      samaDengan_(idItemBerikut_(['ITM-9999']), 'ITM-10000');
    },
    'normalisasiItem_ menolak data salah': function () {
      harusGalat_(function () { normalisasiItem_({ tipe: 'Barang', nama: '', hargaJual: 1000 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiItem_({ tipe: 'Jasa', nama: 'X', hargaJual: 1000 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiItem_({ tipe: 'Barang', nama: 'X', hargaJual: -5 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiItem_({ tipe: 'Barang', nama: 'X', hargaJual: 1000, foto: 'javascript:alert(1)' }); }, 'VALIDASI');
      const bahan = normalisasiItem_({ tipe: 'Bahan', nama: ' Kopi ', hargaJual: 5000, stokAwal: '2.5' });
      samaDengan_([bahan.nama, bahan.hargaJual, bahan.stokAwal, bahan.satuan], ['Kopi', 0, 2.5, 'pcs']);
      const menu = normalisasiItem_({ tipe: 'Menu', nama: 'Es Teh', hargaJual: 5000, stokAwal: 9 });
      samaDengan_(menu.stokAwal, 0, 'stok menu diabaikan');
    },
    'hitungHppMenu_ menjumlahkan bahan': function () {
      const d = dataUjiItem_();
      samaDengan_(hitungHppMenu_(d.resep['ITM-0005'], d.peta), 2550);
    },
    'hppMenuBerubah_ hanya melaporkan yang berubah': function () {
      const d = dataUjiItem_();
      d.peta['ITM-0002'].hargaBeli = 200;
      samaDengan_(hppMenuBerubah_(d.peta, d.resep), [
        { id: 'ITM-0004', lama: 2400, baru: 3200 },
        { id: 'ITM-0005', lama: 2550, baru: 3350 },
      ]);
    },
    'golongan: validasi per tipe & tebakan dari kategori': function () {
      samaDengan_([normalisasiGolongan_('Menu', 'Minuman'), normalisasiGolongan_('Bahan', 'Keduanya'), normalisasiGolongan_('Barang', 'Makanan')], ['Minuman', 'Keduanya', '']);
      harusGalat_(function () { normalisasiGolongan_('Menu', 'Keduanya'); }, 'VALIDASI');
      samaDengan_([
        golonganItem_('Bahan', '', 'Bahan Minuman'), golonganItem_('Menu', '', 'Makanan'), golonganItem_('Bahan', 'Keduanya', 'Bahan Minuman'),
        golonganItem_('Bahan', '', 'Sembako'), golonganItem_('Barang', 'Minuman', 'Minuman'), golonganItem_('Menu', '', 'Makanan & Minuman'),
      ], ['Minuman', 'Makanan', 'Keduanya', '', '', '']);
    },
    'normalisasiPorsi_ & qtyPerPorsi_': function () {
      samaDengan_([normalisasiPorsi_(''), normalisasiPorsi_(undefined), normalisasiPorsi_('12')], [1, 1, 12]);
      harusGalat_(function () { normalisasiPorsi_(0); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPorsi_(1.5); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPorsi_(501); }, 'VALIDASI');
      samaDengan_([qtyPerPorsi_(1000, 8), qtyPerPorsi_(15, 1), qtyPerPorsi_(5, 0)], [125, 15, 5]);
    },
    'normalisasiResep_ memvalidasi bahan': function () {
      const d = dataUjiItem_();
      samaDengan_(normalisasiResep_('ITM-0004', [{ idBahan: 'ITM-0002', qty: '15.5' }], d.peta), [{ idBahan: 'ITM-0002', qty: 15.5 }]);
      harusGalat_(function () { normalisasiResep_('ITM-0001', [], d.peta); }, 'VALIDASI');
      harusGalat_(function () { normalisasiResep_('ITM-0004', [{ idBahan: 'ITM-0005', qty: 1 }], d.peta); }, 'VALIDASI');
      harusGalat_(function () {
        normalisasiResep_('ITM-0004', [{ idBahan: 'ITM-0002', qty: 1 }, { idBahan: 'ITM-0002', qty: 2 }], d.peta);
      }, 'VALIDASI');
      harusGalat_(function () { normalisasiResep_('ITM-0004', [{ idBahan: 'ITM-0002', qty: 0 }], d.peta); }, 'VALIDASI');
    },
    'normalisasiTransaksi_ menggabungkan item sama': function () {
      const t = normalisasiTransaksi_({
        items: [{ idItem: 'A', qty: 1 }, { idItem: 'B', qty: 2 }, { idItem: 'A', qty: 0.5 }],
        metode: 'Tunai', bayar: 10000,
      });
      samaDengan_(t.items, [{ idItem: 'A', qty: 1.5 }, { idItem: 'B', qty: 2 }]);
      harusGalat_(function () { normalisasiTransaksi_({ items: [], metode: 'Tunai' }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiTransaksi_({ items: [{ idItem: 'A', qty: -1 }], metode: 'Tunai', bayar: 0 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiTransaksi_({ items: [{ idItem: 'A', qty: 1 }], metode: 'Bitcoin' }); }, 'VALIDASI');
      harusGalat_(function () {
        normalisasiTransaksi_({ items: [{ idItem: 'A', qty: 1 }], metode: 'QRIS', diskon: { jenis: 'persen', nilai: 150 } });
      }, 'VALIDASI');
    },
    'hitungTransaksi_ memakai harga dari sheet, diskon, pajak, kembalian': function () {
      const d = dataUjiItem_();
      const trx = normalisasiTransaksi_({
        items: [{ idItem: 'ITM-0001', qty: 2, harga: 1 }, { idItem: 'ITM-0004', qty: 1 }],
        diskon: { jenis: 'persen', nilai: 10 }, metode: 'Tunai', bayar: 50000,
      });
      const h = hitungTransaksi_(trx, d.peta, 11);
      // subtotal 40.000, diskon 4.000, pajak 11% x 36.000 = 3.960, total 39.960
      samaDengan_([h.subtotal, h.diskon, h.pajak, h.total, h.bayar, h.kembalian], [40000, 4000, 3960, 39960, 50000, 10040]);
      samaDengan_(h.baris[0].harga, 16000, 'harga klien diabaikan');
      samaDengan_(h.baris[1].hppSatuan, 2400);
    },
    'hitungTransaksi_ non-tunai: bayar = total': function () {
      const d = dataUjiItem_();
      const trx = normalisasiTransaksi_({ items: [{ idItem: 'ITM-0001', qty: 1 }], metode: 'QRIS', bayar: 999999 });
      const h = hitungTransaksi_(trx, d.peta, 0);
      samaDengan_([h.total, h.bayar, h.kembalian], [16000, 16000, 0]);
    },
    'hitungTransaksi_ menolak bayar kurang, item nonaktif, bahan, diskon berlebih': function () {
      const d = dataUjiItem_();
      function trx(items, extra) {
        return normalisasiTransaksi_(Object.assign({ items: items, metode: 'Tunai', bayar: 100000 }, extra || {}));
      }
      harusGalat_(function () { hitungTransaksi_(trx([{ idItem: 'ITM-0001', qty: 1 }], { bayar: 1000 }), d.peta, 0); }, 'VALIDASI');
      harusGalat_(function () { hitungTransaksi_(trx([{ idItem: 'ITM-0007', qty: 1 }]), d.peta, 0); }, 'VALIDASI');
      harusGalat_(function () { hitungTransaksi_(trx([{ idItem: 'ITM-0002', qty: 1 }]), d.peta, 0); }, 'VALIDASI');
      harusGalat_(function () { hitungTransaksi_(trx([{ idItem: 'ITM-9999', qty: 1 }]), d.peta, 0); }, 'TIDAK_ADA');
      harusGalat_(function () {
        hitungTransaksi_(trx([{ idItem: 'ITM-0001', qty: 1 }], { diskon: { nilai: 20000 } }), d.peta, 0);
      }, 'VALIDASI');
    },
    'hitungKebutuhanStok_ menggabungkan bahan dari beberapa menu': function () {
      const d = dataUjiItem_();
      const baris = [
        { idItem: 'ITM-0001', qty: 1.5 },
        { idItem: 'ITM-0004', qty: 2 },
        { idItem: 'ITM-0005', qty: 1 },
        { idItem: 'ITM-0006', qty: 3 },
      ];
      samaDengan_(hitungKebutuhanStok_(baris, d.peta, d.resep), { 'ITM-0001': 1.5, 'ITM-0002': 48, 'ITM-0003': 10 });
    },
    'porsiTersedia_ memakai bahan paling sedikit, mengabaikan yang tidak dilacak': function () {
      const peta = {
        A: { id: 'A', stok: 10, lacak: true }, B: { id: 'B', stok: 5, lacak: true },
        C: { id: 'C', stok: 0, lacak: false }, D: { id: 'D', stok: -3, lacak: true },
      };
      samaDengan_(porsiTersedia_([{ idBahan: 'A', qty: 3 }, { idBahan: 'B', qty: 2 }, { idBahan: 'C', qty: 100 }], peta), 2);
      samaDengan_(porsiTersedia_([{ idBahan: 'A', qty: 0.1 }], peta), 100);
      samaDengan_(porsiTersedia_([{ idBahan: 'A', qty: 1 }, { idBahan: 'D', qty: 1 }], peta), 0);
      samaDengan_(porsiTersedia_([], peta), null);
      samaDengan_(porsiTersedia_([{ idBahan: 'C', qty: 1 }, { idBahan: 'X', qty: 1 }], peta), null);
    },
    'hitungKebutuhanStok_ mengabaikan item/bahan yang tidak dilacak': function () {
      const d = dataUjiItem_();
      d.peta['ITM-0003'].lacak = false;
      samaDengan_(hitungKebutuhanStok_([{ idItem: 'ITM-0005', qty: 1 }], d.peta, d.resep), { 'ITM-0002': 16 });
      d.peta['ITM-0005'].lacak = false;
      samaDengan_(hitungKebutuhanStok_([{ idItem: 'ITM-0005', qty: 1 }], d.peta, d.resep), {});
    },
    'cekStok_ menyebut item yang kurang': function () {
      const d = dataUjiItem_();
      const kurang = cekStok_({ 'ITM-0002': 112, 'ITM-0001': 3 }, d.peta, false);
      samaDengan_(kurang.map(function (k) { return k.nama; }), ['Kopi Bubuk']);
      samaDengan_(cekStok_({ 'ITM-0002': 112 }, d.peta, true), [], 'izinkan minus');
      const pesan = pesanStokKurang_(kurang);
      if (pesan.indexOf('Kopi Bubuk (butuh 112 gram, tersedia 100)') === -1) throw new Error('pesan: ' + pesan);
    },
    'nomor nota berurutan dan reset harian': function () {
      samaDengan_(urutNotaBerikut_(null, '260927'), 1);
      samaDengan_(urutNotaBerikut_('260927|41', '260927'), 42);
      samaDengan_(urutNotaBerikut_('260926|41', '260927'), 1);
      samaDengan_(formatNomorNota_('INV', '260927', 42), 'INV-260927-0042');
    },
    'normalisasiStokMasuk_ memvalidasi qty & harga opsional': function () {
      const a = normalisasiStokMasuk_({ idItem: 'ITM-0001', qty: '2.5', hargaBeli: '', ket: ' datang ' });
      samaDengan_([a.qty, a.hargaBeli, a.ket], [2.5, null, 'datang']);
      samaDengan_(normalisasiStokMasuk_({ idItem: 'X', qty: 1, hargaBeli: '1500.4' }).hargaBeli, 1500);
      harusGalat_(function () { normalisasiStokMasuk_({ idItem: 'X', qty: 0 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiStokMasuk_({ idItem: '', qty: 1 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiStokMasuk_({ idItem: 'X', qty: 1, hargaBeli: -1 }); }, 'VALIDASI');
    },
    'hitungOpname_ menghitung selisih & menolak menu/duplikat': function () {
      const d = dataUjiItem_();
      samaDengan_(hitungOpname_([{ idItem: 'ITM-0001', stokFisik: 8.5 }, { idItem: 'ITM-0002', stokFisik: '100' }], d.peta)
        .map(function (o) { return o.selisih; }), [-1.5, 0]);
      harusGalat_(function () { hitungOpname_([], d.peta); }, 'VALIDASI');
      harusGalat_(function () { hitungOpname_([{ idItem: 'ITM-0004', stokFisik: 1 }], d.peta); }, 'VALIDASI');
      harusGalat_(function () { hitungOpname_([{ idItem: 'ITM-0001', stokFisik: -1 }], d.peta); }, 'VALIDASI');
      harusGalat_(function () {
        hitungOpname_([{ idItem: 'ITM-0001', stokFisik: 1 }, { idItem: 'ITM-0001', stokFisik: 2 }], d.peta);
      }, 'VALIDASI');
    },
    'rentangTanggal_ default hari ini & validasi': function () {
      samaDengan_(rentangTanggal_('', '', '2026-09-27'), { dari: '2026-09-27', sampai: '2026-09-27' });
      samaDengan_(rentangTanggal_('2026-09-01', '', '2026-09-27'), { dari: '2026-09-01', sampai: '2026-09-27' });
      harusGalat_(function () { rentangTanggal_('2026-02-30', '', '2026-09-27'); }, 'VALIDASI');
      harusGalat_(function () { rentangTanggal_('2026-09-10', '2026-09-01', '2026-09-27'); }, 'VALIDASI');
    },
    'normalisasiPengaturan_ memetakan & memvalidasi': function () {
      const dasar = { nama: 'Warung', mode: 'Retail', zonaWaktu: 'Asia/Jakarta', lebarStruk: '80', prefixNota: 'inv', pajakPersen: '11', izinkanStokMinus: true };
      const o = normalisasiPengaturan_(dasar);
      samaDengan_([o.NAMA_USAHA, o.LEBAR_STRUK, o.PREFIX_NOTA, o.PAJAK_PERSEN, o.IZINKAN_STOK_MINUS], ['Warung', 80, 'INV', 11, 'Ya']);
      harusGalat_(function () { normalisasiPengaturan_(Object.assign({}, dasar, { nama: '' })); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPengaturan_(Object.assign({}, dasar, { prefixNota: 'IN V' })); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPengaturan_(Object.assign({}, dasar, { zonaWaktu: 'Europe/Paris' })); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPengaturan_(Object.assign({}, dasar, { pajakPersen: 150 })); }, 'VALIDASI');
    },
    'normalisasiPengguna_ & adaAdminAktif_': function () {
      samaDengan_(normalisasiPengguna_({ username: ' Budi.K ', nama: 'Budi', role: 'Kasir' }).username, 'budi.k');
      harusGalat_(function () { normalisasiPengguna_({ username: 'a b', nama: 'X', role: 'Kasir' }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPengguna_({ username: 'budi', nama: 'X', role: 'Bos' }); }, 'VALIDASI');
      samaDengan_(adaAdminAktif_([{ role: 'Admin', aktif: false }, { role: 'Kasir', aktif: true }]), false);
      samaDengan_(adaAdminAktif_([{ role: 'Admin', aktif: true }]), true);
    },
    'geserHari_ & daftarHari_ melewati akhir bulan/tahun': function () {
      samaDengan_(geserHari_('2026-12-31', 1), '2027-01-01');
      samaDengan_(geserHari_('2026-03-01', -1), '2026-02-28');
      samaDengan_(daftarHari_('2026-09-29', '2026-10-02'), ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02']);
      harusGalat_(function () { rentangLaporan_('2025-01-01', '2026-09-27', '2026-09-27'); }, 'VALIDASI');
    },
    'ringkasPenjualan_: laba kotor, batal, per hari/metode/kasir/jam, terlaris': function () {
      const trx = [
        { noNota: 'A', hari: '2026-09-26', jam: 9, kasir: 'budi', metode: 'Tunai', status: 'Lunas', subtotal: 20000, diskon: 2000, pajak: 1800, total: 19800 },
        { noNota: 'B', hari: '2026-09-27', jam: 9, kasir: 'siti', metode: 'QRIS', status: 'Lunas', subtotal: 10000, diskon: 0, pajak: 0, total: 10000 },
        { noNota: 'C', hari: '2026-09-27', jam: 14, kasir: 'budi', metode: 'Tunai', status: 'Batal', subtotal: 5000, diskon: 0, pajak: 0, total: 5000 },
      ];
      const detail = [
        { noNota: 'A', idItem: 'I1', nama: 'Kopi', qty: 2, subtotal: 16000, hpp: 3000 },
        { noNota: 'A', idItem: 'I2', nama: 'Roti', qty: 1, subtotal: 4000, hpp: 2500 },
        { noNota: 'B', idItem: 'I1', nama: 'Kopi', qty: 1, subtotal: 8000, hpp: 3000 },
        { noNota: 'B', idItem: 'I2', nama: 'Roti', qty: 0.5, subtotal: 2000, hpp: 2500 },
        { noNota: 'C', idItem: 'I2', nama: 'Roti', qty: 10, subtotal: 5000, hpp: 2500 },
      ];
      const r = ringkasPenjualan_(trx, detail, { dari: '2026-09-26', sampai: '2026-09-27' });
      // A: bersih 18.000 − HPP 8.500 = 9.500; B: 10.000 − HPP 4.250 = 5.750
      samaDengan_([r.jumlah, r.omzet, r.penjualanBersih, r.hpp, r.labaKotor, r.pajak], [2, 29800, 28000, 12750, 15250, 1800]);
      samaDengan_(r.batal, { jumlah: 1, total: 5000 });
      samaDengan_(r.rataRata, 14900);
      samaDengan_(r.margin, 0.545);
      samaDengan_(r.perHari.map(function (h) { return [h.tanggal, h.jumlah, h.omzet, h.laba]; }),
        [['2026-09-26', 1, 19800, 9500], ['2026-09-27', 1, 10000, 5750]]);
      samaDengan_(r.perMetode.map(function (m) { return [m.metode, m.jumlah]; }), [['Tunai', 1], ['QRIS', 1], ['Transfer', 0]]);
      samaDengan_(r.perKasir.map(function (k) { return k.kasir; }), ['budi', 'siti']);
      samaDengan_([r.perJam[9].jumlah, r.perJam[14].jumlah], [2, 0]);
      samaDengan_(r.terlaris.map(function (t) { return [t.idItem, t.qty, t.omzet]; }), [['I1', 3, 24000], ['I2', 1.5, 6000]]);
    },
    'rincianPerItem_: HPP, laba, margin, urutan, batas': function () {
      const peta = {
        A: { idItem: 'A', nama: 'Kopi', qty: 3, omzet: 24000, hpp: 9000, laba: 15000 },
        B: { idItem: 'B', nama: 'Roti', qty: 1.5, omzet: 6000, hpp: 6500, laba: -500 },
        C: { idItem: 'C', nama: 'Gratis', qty: 1, omzet: 0, hpp: 0, laba: 0 },
      };
      const r = rincianPerItem_(peta, 200);
      samaDengan_(r.map(function (x) { return [x.idItem, x.hpp, x.laba, x.margin]; }),
        [['A', 9000, 15000, 0.625], ['C', 0, 0, null], ['B', 6500, -500, -0.083]]);
      samaDengan_(rincianPerItem_(peta, 1).length, 1);
    },
    'ringkasPenjualan_ menghasilkan perItem tanpa nota batal': function () {
      const trx = [
        { noNota: 'A', hari: '2026-09-26', jam: 9, kasir: 'b', metode: 'Tunai', status: 'Lunas', subtotal: 10000, diskon: 0, pajak: 0, total: 10000 },
        { noNota: 'C', hari: '2026-09-26', jam: 9, kasir: 'b', metode: 'Tunai', status: 'Batal', subtotal: 5000, diskon: 0, pajak: 0, total: 5000 },
      ];
      const detail = [
        { noNota: 'A', idItem: 'I1', nama: 'Kopi', qty: 2, subtotal: 10000, hpp: 2000 },
        { noNota: 'C', idItem: 'I1', nama: 'Kopi', qty: 9, subtotal: 5000, hpp: 2000 },
      ];
      const r = ringkasPenjualan_(trx, detail, { dari: '2026-09-26', sampai: '2026-09-26' });
      samaDengan_(r.perItem.map(function (x) { return [x.idItem, x.qty, x.omzet, x.hpp, x.laba, x.margin]; }), [['I1', 2, 10000, 4000, 6000, 0.6]]);
    },
    'ringkasPenjualan_ rentang kosong tetap punya semua hari': function () {
      const r = ringkasPenjualan_([], [], { dari: '2026-09-21', sampai: '2026-09-27' });
      samaDengan_([r.jumlah, r.margin, r.rataRata, r.perHari.length, r.terlaris.length], [0, null, 0, 7, 0]);
    },
    'normalisasiKas_ memvalidasi jenis, kategori, jumlah': function () {
      const k = normalisasiKas_({ jenis: 'Keluar', kategori: 'Operasional', jumlah: '15000.4', keterangan: ' listrik ' });
      samaDengan_([k.jumlah, k.keterangan], [15000, 'listrik']);
      harusGalat_(function () { normalisasiKas_({ jenis: 'Pinjam', kategori: 'Lainnya', jumlah: 1 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Masuk', kategori: 'Gaji', jumlah: 1 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Gaji', jumlah: 0 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Lainnya', jumlah: 5000 }); }, 'VALIDASI');
    },
    'hitungPecahan_ menjumlah lembar & menolak pecahan asing': function () {
      samaDengan_(hitungPecahan_({ 100000: 2, 50000: 1, 2000: 3, 500: 4 }), 258000);
      harusGalat_(function () { hitungPecahan_({ 75000: 1 }); }, 'VALIDASI');
      harusGalat_(function () { hitungPecahan_({ 1000: 1.5 }); }, 'VALIDASI');
    },
    'rekapShift_: uang seharusnya di laci': function () {
      const r = rekapShift_(200000,
        [{ metode: 'Tunai', status: 'Lunas', total: 50000 }, { metode: 'QRIS', status: 'Lunas', total: 30000 },
          { metode: 'Tunai', status: 'Batal', total: 99000 }],
        [{ jenis: 'Keluar', jumlah: 15000 }, { jenis: 'Masuk', jumlah: 5000 }]);
      samaDengan_([r.jumlahTrx, r.batal, r.penjualanTunai, r.penjualanNonTunai, r.kasMasuk, r.kasKeluar, r.kasSeharusnya],
        [2, 1, 50000, 30000, 5000, 15000, 240000]);
    },
    'ringkasKas_: biaya tidak termasuk belanja stok & setoran': function () {
      const r = ringkasKas_([
        { jenis: 'Keluar', kategori: 'Belanja stok', jumlah: 100000 },
        { jenis: 'Keluar', kategori: 'Operasional', jumlah: 20000 },
        { jenis: 'Keluar', kategori: 'Setoran ke pemilik', jumlah: 300000 },
        { jenis: 'Masuk', kategori: 'Pendapatan lain', jumlah: 7000 },
        { jenis: 'Masuk', kategori: 'Tambahan modal', jumlah: 50000 },
      ]);
      samaDengan_([r.masuk, r.keluar, r.biaya, r.pendapatanLain], [57000, 420000, 20000, 7000]);
      samaDengan_(r.perKategori[0].kategori, 'Setoran ke pemilik');
    },
    'ean13_ menghitung checksum GS1': function () {
      samaDengan_(ean13_('400638133393'), '4006381333931'); // contoh resmi GS1
      samaDengan_(ean13_('200000000001'), '2000000000015');
      harusGalat_(function () { ean13_('12345'); }, 'VALIDASI');
    },
    'strukTeks_: setiap baris tepat/kurang dari lebar kolom, isi lengkap': function () {
      const nota = {
        noNota: 'INV-260927-0001', tanggal: '2026-09-27 14:05', kasir: 'Siti', status: 'Lunas',
        items: [{ nama: 'Es Kopi Susu Gula Aren Ukuran Besar Sekali', qty: 2, harga: 18000, subtotal: 36000 }],
        subtotal: 36000, diskon: 1000, pajak: 0, total: 35000, metode: 'Tunai', bayar: 50000, kembalian: 15000,
        toko: { nama: 'Toko Contoh', alamat: 'Jl. Melati No. 5, Kecamatan Contoh, Kota Contoh', telepon: '0812', footer: 'Terima kasih' },
      };
      [32, 48].forEach(function (k) {
        const b = strukTeks_(nota, k);
        b.forEach(function (x) { if (x.length > k) throw new Error('baris ' + x.length + ' > ' + k + ': ' + x); });
        const semua = b.join('\n');
        ['INV-260927-0001', 'TOTAL', 'Rp 35.000', 'Kembalian', '15.000', 'Diskon', 'Terima kasih'].forEach(function (s) {
          if (semua.indexOf(s) === -1) throw new Error('tidak ada "' + s + '" (kolom ' + k + ')');
        });
      });
      samaDengan_(kiriKananTeks_('TOTAL', 'Rp 35.000', 20), 'TOTAL      Rp 35.000');
      samaDengan_(bungkusTeks_('Es Kopi Susu Gula Aren', 10), ['Es Kopi', 'Susu Gula', 'Aren']);
      samaDengan_(kolomStruk_(80), 48);
    },
    'hitungHargaMassal_: persen, nominal, pembulatan, filter': function () {
      const items = [
        { id: 'A', nama: 'Gula', tipe: 'Barang', kategori: 'Sembako', hargaJual: 17000, aktif: true },
        { id: 'B', nama: 'Kopi', tipe: 'Menu', kategori: 'Minuman', hargaJual: 8000, aktif: true },
        { id: 'C', nama: 'Bahan', tipe: 'Bahan', kategori: 'Sembako', hargaJual: 0, aktif: true },
        { id: 'D', nama: 'Lama', tipe: 'Barang', kategori: 'Sembako', hargaJual: 5000, aktif: false },
      ];
      const naik = hitungHargaMassal_(items, normalisasiHargaMassal_({ mode: 'persen', nilai: 10, bulat: 500 }));
      samaDengan_(naik.map(function (x) { return [x.id, x.baru]; }), [['A', 19000], ['B', 9000]]);
      const sembako = hitungHargaMassal_(items, normalisasiHargaMassal_({ mode: 'nominal', nilai: -500, kategori: 'Sembako' }));
      samaDengan_(sembako.map(function (x) { return [x.id, x.baru]; }), [['A', 16500]]);
      samaDengan_(hitungHargaMassal_(items, normalisasiHargaMassal_({ mode: 'nominal', nilai: 1000, tipe: 'Menu' })).length, 1);
      harusGalat_(function () { hitungHargaMassal_(items, normalisasiHargaMassal_({ mode: 'nominal', nilai: -9000 })); }, 'VALIDASI');
      harusGalat_(function () { normalisasiHargaMassal_({ mode: 'persen', nilai: 0 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiHargaMassal_({ mode: 'persen', nilai: 5, bulat: 250 }); }, 'VALIDASI');
    },
    'normalisasiBill_: nama wajib, item digabung': function () {
      const b = normalisasiBill_({ nama: ' Meja 3 ', items: [{ idItem: 'X', qty: 1 }, { idItem: 'X', qty: 2 }] });
      samaDengan_([b.nama, b.items], ['Meja 3', [{ idItem: 'X', qty: 3 }]]);
      harusGalat_(function () { normalisasiBill_({ nama: '', items: [{ idItem: 'X', qty: 1 }] }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiBill_({ nama: 'M1', items: [] }); }, 'VALIDASI');
    },
    'angkaIndonesia_ membaca format Excel Indonesia': function () {
      samaDengan_([angkaIndonesia_('17.000'), angkaIndonesia_('Rp 17.000'), angkaIndonesia_('1,5'), angkaIndonesia_('1.000,25'), angkaIndonesia_('2.5'), angkaIndonesia_(12)],
        [17000, 17000, 1.5, 1000.25, 2.5, 12]);
      samaDengan_(isNaN(angkaIndonesia_('abc')), true);
    },
    'parseTabelTeks_: tab (tempel Excel), titik koma, koma berkutip': function () {
      const tab = parseTabelTeks_('Nama\tHarga Jual\nGula\t17.000\n\nKopi\t8000\n');
      samaDengan_([tab.pemisah, tab.header, tab.baris], ['\t', ['Nama', 'Harga Jual'], [['Gula', '17.000'], ['Kopi', '8000']]]);
      samaDengan_(parseTabelTeks_('﻿Nama;Harga\r\nMinyak 1 L;18.000\r\n').baris, [['Minyak 1 L', '18.000']]);
      samaDengan_(parseTabelTeks_('Nama,Harga\n"Teh ""Wangi"", 250 g",5000').baris, [['Teh "Wangi", 250 g', '5000']]);
    },
    'petaKolomImpor_ & barisImporKeItem_': function () {
      const peta = petaKolomImpor_(['Nama Barang', 'HPP', 'Harga', 'Stok', 'Barcode', 'jenis']);
      samaDengan_([peta.nama, peta.hargaBeli, peta.hargaJual, peta.stokAwal, peta.kode, peta.tipe], [0, 1, 2, 3, 4, 5]);
      const item = barisImporKeItem_(['Gula', '14.500', '17.000', '1,5', '00123', 'barang'], peta);
      samaDengan_([item.tipe, item.hargaBeli, item.hargaJual, item.stokAwal, item.kode, item.lacak], ['Barang', 14500, 17000, 1.5, '00123', true]);
      harusGalat_(function () { barisImporKeItem_(['X', 'mahal', '1', '', '', ''], peta); }, 'VALIDASI');
      harusGalat_(function () { petaKolomImpor_(['Harga', 'Stok']); }, 'VALIDASI');
    },
    'hitungPersediaan_: stok × harga beli per kategori': function () {
      const r = hitungPersediaan_([
        { aktif: true, lacak: true, tipe: 'Barang', kategori: 'Sembako', stok: 10, hargaBeli: 14500 },
        { aktif: true, lacak: true, tipe: 'Bahan', kategori: 'Bahan', stok: 1000, hargaBeli: 150 },
        { aktif: true, lacak: true, tipe: 'Menu', kategori: 'Minuman', stok: 5, hargaBeli: 3000 },
        { aktif: false, lacak: true, tipe: 'Barang', kategori: 'Sembako', stok: 5, hargaBeli: 1000 },
        { aktif: true, lacak: true, tipe: 'Barang', kategori: 'Sembako', stok: -2, hargaBeli: 1000 },
      ]);
      samaDengan_([r.nilai, r.jumlahItem, r.perKategori.map(function (k) { return k.kategori; })], [295000, 2, ['Bahan', 'Sembako']]);
    },
    'ean13Bits_: 95 modul, pola penjaga, tolak digit cek salah': function () {
      const b = ean13Bits_('4006381333931');
      samaDengan_([b.length, b.slice(0, 3), b.slice(45, 50), b.slice(-3)], [95, '101', '01010', '101']);
      // Digit pertama 4 -> paritas LGLLGG: digit ke-2 ("0") memakai kode L "0001101".
      samaDengan_(b.slice(3, 10), '0001101');
      harusGalat_(function () { ean13Bits_('4006381333932'); }, 'VALIDASI');
      samaDengan_(kodeDariIdItem_('ITM-0057'), ean13_('200000000057'));
      samaDengan_(kodeDariIdItem_('X-1'), '');
    },
    'fiturMode_: aturan per jenis usaha': function () {
      samaDengan_(fiturMode_('Retail'), { mode: 'Retail', resep: false, bill: false, tipeBoleh: ['Barang'] });
      samaDengan_(fiturMode_('F&B').tipeBoleh, ['Barang', 'Bahan', 'Menu']);
      samaDengan_([fiturMode_('F&B').resep, fiturMode_('F&B').bill], [true, true]);
      samaDengan_(fiturMode_('Campuran').mode, 'Campuran');
      samaDengan_(fiturMode_('ngawur'), fiturMode_('Campuran'));
      samaDengan_(fiturMode_(undefined).resep, true);
    },
    'katalogContoh_: isi menurut jenis usaha': function () {
      const retail = katalogContoh_('Retail');
      samaDengan_(retail.item.every(function (c) { return c[1] === 'Barang'; }) && retail.resep.length === 0, true);
      samaDengan_(retail.item.some(function (c) { return c[0] === 'Kaos Polos Katun'; }), true);
      const fnb = katalogContoh_('F&B');
      samaDengan_(fnb.item.some(function (c) { return c[1] === 'Menu'; }) && fnb.item.some(function (c) { return c[1] === 'Bahan'; }), true);
      samaDengan_(fnb.item.some(function (c) { return c[0] === 'Kaos Polos Katun'; }), false);
      samaDengan_(katalogContoh_().item.length, katalogContoh_('Campuran').item.length);
    },
    'format teks angka Indonesia': function () {
      samaDengan_(formatRupiahTeks_(1234567), 'Rp 1.234.567');
      samaDengan_(formatAngkaTeks_(1.5), '1,5');
      samaDengan_(formatAngkaTeks_(-2500), '-2.500');
    },
    'susunPerhatian_: urut mendesak, shift hari ini tidak dimunculkan': function () {
      const p = susunPerhatian_({
        hariIni: '2026-09-28',
        menipis: [{ stok: 0 }, { stok: 2 }, { stok: -1 }],
        shift: [{ nama: 'Ani', hariBuka: '2026-09-27', buka: '27/09 07:00' }, { nama: 'Budi', hariBuka: '2026-09-28', buka: '28/09 07:00' }],
        bill: [{ hari: '2026-09-28' }, { hari: '2026-09-26' }],
      });
      samaDengan_(p.map(function (x) { return x.tingkat + ':' + x.jenis; }),
        ['bahaya:stok', 'peringatan:shift', 'peringatan:stok', 'peringatan:bill']);
      samaDengan_(p[0].judul, '2 item stok habis');
      samaDengan_(p[1].judul, 'Kasir Ani belum ditutup');
      samaDengan_(p[3].ket, '1 di antaranya dari hari sebelumnya.');
      samaDengan_(susunPerhatian_({ hariIni: '2026-09-28', menipis: [], shift: [], bill: [{ hari: '2026-09-28' }] })[0].tingkat, 'info');
      samaDengan_(susunPerhatian_({ hariIni: '2026-09-28' }), []);
      const c = susunPerhatian_({ hariIni: '2026-09-28', menipis: [{ stok: 0 }], cocokkan: 3 });
      samaDengan_(c.map(function (x) { return x.jenis + ':' + x.tingkat; }), ['stok:bahaya', 'cocokkan:info']);
      samaDengan_(c[1].judul, '3 penjualan QRIS/transfer belum dicocokkan');
      samaDengan_(c[1].tujuan, 'cocokkan');
      samaDengan_(susunPerhatian_({ hariIni: '2026-09-28', cocokkan: 0 }), []);
    },
    'susunDaftarBelanja_: qty ke 2x minimum, bulat untuk pcs, pecahan untuk kg, lewati min 0 dan stok aman': function () {
      const d = susunDaftarBelanja_([
        { id: 'A', nama: 'Gula', satuan: 'pcs', stok: 3, stokMin: 5, hargaBeli: 14500 },
        { id: 'B', nama: 'Telur', satuan: 'kg', stok: 0.7, stokMin: 1.25, hargaBeli: 26000 },
        { id: 'C', nama: 'Tanpa Min', satuan: 'pcs', stok: 0, stokMin: 0, hargaBeli: 100 },
        { id: 'D', nama: 'Aman', satuan: 'pcs', stok: 9, stokMin: 5, hargaBeli: 100 },
        { id: 'E', nama: 'Minus', satuan: 'pcs', stok: -2, stokMin: 3, hargaBeli: 1000 },
      ]);
      samaDengan_(d.baris.map(function (b) { return b.id + ':' + b.qty + ':' + b.biaya; }), ['A:7:101500', 'B:1.8:46800', 'E:8:8000']);
      samaDengan_(d.total, 156300);
      samaDengan_(susunDaftarBelanja_([{ id: 'F', nama: 'X', satuan: 'pcs', stok: 1, stokMin: 2, hargaBeli: 10 }], { faktor: 3 }).baris[0].qty, 5);
      samaDengan_(susunDaftarBelanja_([]), { baris: [], total: 0 });
    },
    'teksDaftarBelanja_: judul, baris, total': function () {
      const d = susunDaftarBelanja_([
        { id: 'A', nama: 'Gula', satuan: 'pcs', stok: 3, stokMin: 5, hargaBeli: 14500 },
        { id: 'B', nama: 'Garam', satuan: '', stok: 0, stokMin: 2, hargaBeli: 0 },
      ]);
      samaDengan_(teksDaftarBelanja_(d, { namaToko: 'Toko Uji', tanggal: '02/12/2026' }),
        'Daftar belanja – Toko Uji – 02/12/2026\n\n- Gula: 7 pcs (± Rp 101.500)\n- Garam: 4\n\nPerkiraan total: Rp 101.500');
    },
    'kelompokKas_: kategori baru & nama lama tetap terbaca': function () {
      samaDengan_(['Belanja stok & bahan', 'Sewa tempat', 'Perlengkapan & peralatan', 'Ambil uang pemilik'].map(function (n) { return kelompokKas_('Keluar', n); }),
        ['STOK', 'BEBAN', 'ASET', 'PRIVE']);
      samaDengan_(['Belanja stok', 'Gaji', 'Setoran ke pemilik', 'Operasional', 'Lainnya'].map(function (n) { return kelompokKas_('Keluar', n); }),
        ['STOK', 'BEBAN', 'PRIVE', 'BEBAN', 'BEBAN']);
      samaDengan_([kelompokKas_('Masuk', 'Tambahan modal'), kelompokKas_('Masuk', 'Pendapatan lain'), kelompokKas_('Masuk', 'Lainnya'), kelompokKas_('Keluar', 'Pindah uang')],
        ['MODAL', 'PENDAPATAN', 'PENDAPATAN', 'PINDAH']);
      samaDengan_(kelompokKas_('Keluar', 'Nama Aneh'), 'BEBAN');
    },
    'normalisasiKas_: Kasir selalu tunai & sekarang; Admin bisa tanggal mundur & dompet': function () {
      const kasir = normalisasiKas_({ jenis: 'Keluar', kategori: 'Operasional', jumlah: 5000, dompet: 'Bank', tanggal: '2026-01-01' }, false, '2026-12-03');
      samaDengan_([kasir.dompet, kasir.tanggal], ['Tunai', '']);
      const admin = normalisasiKas_({ jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 5000, dompet: 'Bank', tanggal: '2026-12-01' }, true, '2026-12-03');
      samaDengan_([admin.dompet, admin.tanggal, admin.kelompok], ['Bank', '2026-12-01', 'BEBAN']);
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, tanggal: '2026-12-04' }, true, '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, tanggal: '2025-01-01' }, true, '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, dompet: 'Dompet X' }, true, '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Pindah uang', jumlah: 1 }, true, '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiPindahUang_({ dari: 'Tunai', ke: 'Tunai', jumlah: 1 }, '2026-12-03'); }, 'VALIDASI');
    },
    'ringkasKas_: entri Batal & pindah uang tidak dihitung': function () {
      const r = ringkasKas_([
        { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 20000 },
        { jenis: 'Keluar', kategori: 'Operasional', jumlah: 9000, status: 'Batal' },
        { jenis: 'Keluar', kategori: 'Pindah uang', jumlah: 50000 },
        { jenis: 'Masuk', kategori: 'Pindah uang', jumlah: 50000 },
      ]);
      samaDengan_([r.masuk, r.keluar, r.biaya], [0, 20000, 20000]);
    },
    'rekapShift_: kas Batal & dompet Bank tidak masuk laci': function () {
      const r = rekapShift_(1000, [], [
        { jenis: 'Masuk', jumlah: 500 }, { jenis: 'Keluar', jumlah: 300, status: 'Batal' }, { jenis: 'Keluar', jumlah: 200, dompet: 'Bank' },
      ]);
      samaDengan_([r.kasMasuk, r.kasKeluar, r.kasSeharusnya], [500, 0, 1500]);
    },
    'hitungLaporanKeuangan_: laba rugi, MDR, belanja stok tidak mengurangi laba': function () {
      const L = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-12-01', '2026-12-03');
      const lr = L.labaRugi;
      samaDengan_([lr.penjualanKotor, lr.diskon, lr.penjualanBersih, lr.pajak, lr.hpp, lr.labaKotor], [150000, 10000, 140000, 5000, 55000, 85000]);
      samaDengan_(lr.pendapatanLain, [{ nama: 'Pendapatan lain', nilai: 7000 }]);
      samaDengan_(lr.beban, [{ nama: 'Sewa tempat', nilai: 20000, persen: 14.3 }]);
      samaDengan_([lr.potonganMdr, lr.totalBeban, lr.labaBersih], [1000, 21000, 71000]);
      samaDengan_([L.periode.satuan, L.ringkasan.belumCocok, L.ringkasan.labaBersih], ['hari', 0, 71000]);
      // Tanpa belanja stok & pindah uang, laba tetap sama; belanja stok hanya mengubah kas.
      const d = dataUjiKeuangan_();
      d.kas = d.kas.filter(function (k) { return k.id !== 'K1' && k.id !== 'K9' && k.id !== 'K10'; });
      const L2 = hitungLaporanKeuangan_(d, '2026-12-01', '2026-12-03');
      samaDengan_(L2.labaRugi.labaBersih, 71000);
      samaDengan_(L2.arusKas.kasAkhir - L.arusKas.kasAkhir, 30000);
    },
    'hitungLaporanKeuangan_: arus kas, dompet & pindah uang tidak mengubah total kas': function () {
      const L = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-12-01', '2026-12-03');
      const op = L.arusKas.kegiatan[0];
      samaDengan_(op.baris.map(function (b) { return b.nilai; }), [90000, 54000, 7000, -30000, -20000]);
      samaDengan_(L.arusKas.kegiatan.map(function (k) { return k.kode + ':' + k.total; }), ['OPERASI:101000', 'INVESTASI:-10000', 'PENDANAAN:75000']);
      samaDengan_([L.arusKas.kasAwal, L.arusKas.kenaikan, L.arusKas.kasAkhir], [165000, 166000, 331000]);
      samaDengan_(L.dompet.map(function (d) { return [d.id, d.awal, d.masuk, d.keluar, d.akhir]; }),
        [['Tunai', 145000, 97000, 115000, 127000], ['Bank', 20000, 205000, 21000, 204000]]);
      samaDengan_([L.ringkasan.kasMasuk, L.ringkasan.kasKeluar, L.ringkasan.saldoKasAkhir], [251000, 85000, 331000]);
      samaDengan_(L.dompet[0].akhir + L.dompet[1].akhir, L.arusKas.kasAkhir, 'dompet = arus kas');
      // Menghapus pasangan pindah uang tidak mengubah kas awal/akhir total.
      const d = dataUjiKeuangan_();
      d.kas = d.kas.filter(function (k) { return k.id !== 'K9' && k.id !== 'K10'; });
      const L2 = hitungLaporanKeuangan_(d, '2026-12-01', '2026-12-03');
      samaDengan_([L2.arusKas.kasAkhir, L2.arusKas.kenaikan], [331000, 166000]);
    },
    'hitungLaporanKeuangan_: kas batal diabaikan, daftar pengeluaran memuat status': function () {
      const L = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-12-01', '2026-12-03');
      samaDengan_(L.labaRugi.beban.map(function (b) { return b.nama; }), ['Sewa tempat']); // Operasional Batal tidak ada
      samaDengan_(L.pengeluaran.length, 9); // K7 sebelum periode tidak ikut
      const batal = L.pengeluaran.filter(function (p) { return p.status === 'Batal'; });
      samaDengan_(batal.map(function (p) { return p.id; }), ['K6']);
      samaDengan_(L.pengeluaran[0].tanggal.slice(0, 10), '2026-12-03');
      samaDengan_(L.pengeluaran.filter(function (p) { return p.kelompok === 'PINDAH'; }).length, 2);
    },
    'hitungLaporanKeuangan_: rincian lengkap per hari termasuk yang nol, label Indonesia': function () {
      const L = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-12-01', '2026-12-03');
      samaDengan_(L.rincian.map(function (r) { return r.kunci + '|' + r.label; }),
        ['2026-12-01|Sel, 01 Des', '2026-12-02|Rab, 02 Des', '2026-12-03|Kam, 03 Des']);
      samaDengan_(L.rincian.map(function (r) { return [r.penjualan, r.hpp, r.beban, r.labaBersih, r.kasMasuk, r.kasKeluar]; }),
        [[90000, 40000, 0, 50000, 90000, 30000], [50000, 15000, 21000, 21000, 61000, 30000], [0, 0, 0, 0, 100000, 25000]]);
      samaDengan_(L.rincian.reduce(function (s, r) { return s + r.labaBersih; }, 0), L.labaRugi.labaBersih);
      const kosong = hitungLaporanKeuangan_({ toko: null, mulai: '', saldoAwal: {}, trx: [], detail: [], kas: [], cocokkan: [] }, '2026-12-01', '2026-12-05');
      samaDengan_([kosong.rincian.length, kosong.labaRugi.labaBersih, kosong.arusKas.kasAkhir, kosong.penjualanPerMetode.length], [5, 0, 0, 3]);
      const panjang = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-10-01', '2026-12-31');
      samaDengan_([panjang.periode.satuan, panjang.rincian.map(function (r) { return r.label; })], ['bulan', ['Okt 2026', 'Nov 2026', 'Des 2026']]);
      samaDengan_(panjang.rincian[2].labaBersih, 71000);
    },
    'hitungLaporanKeuangan_: tanggal mulai pembukuan membuang data sebelumnya, belum dicocokkan dicatat': function () {
      const d = dataUjiKeuangan_();
      d.mulai = '2026-12-01';
      d.cocokkan = [];
      const L = hitungLaporanKeuangan_(d, '2026-12-01', '2026-12-03');
      samaDengan_(L.arusKas.kasAwal, 120000); // hanya saldo awal; nota/kas 29-30 Nov diabaikan
      samaDengan_([L.labaRugi.potonganMdr, L.ringkasan.belumCocok], [0, 1]);
      samaDengan_(L.catatan.some(function (c) { return /belum dicocokkan/.test(c); }), true, 'catatan belum cocok');
    },
    'susunCocokkan_: belum, cocok, berubah (penjualan turun setelah void)': function () {
      const agr = agregatPenjualanNonTunai_([
        { hari: '2026-12-02', metode: 'QRIS', status: 'Lunas', total: 55000 }, { hari: '2026-12-02', metode: 'QRIS', status: 'Batal', total: 9000 },
        { hari: '2026-12-02', metode: 'Tunai', status: 'Lunas', total: 1000 }, { hari: '2026-12-01', metode: 'Transfer', status: 'Lunas', total: 20000 },
      ]);
      const r = susunCocokkan_(agr, [{ tanggal: '2026-12-02', metode: 'QRIS', penjualan: 55000, diterima: 54450 }]);
      samaDengan_(r.map(function (x) { return x.tanggal + x.metode + x.status; }), ['2026-12-02QRIScocok', '2026-12-01Transferbelum']);
      samaDengan_([r[0].potongan, r[0].persen, r[1].diterima], [550, 1, null]);
      const b = susunCocokkan_(agr, [{ tanggal: '2026-12-02', metode: 'QRIS', penjualan: 60000, diterima: 54450 }]);
      samaDengan_([b[0].status, b[0].potongan], ['berubah', 550]);
    },
    'normalisasiKaryawan_ & idKaryawanBerikut_: tarif bulat >= 0, nama wajib, id berurutan': function () {
      const k = normalisasiKaryawan_({ nama: ' Budi ', username: ' Budi ', tarifS1: '50000.4', tarifS2: 60000, tarifLembur: '' });
      samaDengan_([k.nama, k.username, k.tarifS1, k.tarifS2, k.tarifLembur, k.urutan, k.aktif], ['Budi', 'budi', 50000, 60000, 0, null, true]);
      samaDengan_(normalisasiKaryawan_({ nama: 'A', aktif: false, urutan: '3' }).aktif, false);
      harusGalat_(function () { normalisasiKaryawan_({ nama: '  ' }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKaryawan_({ nama: 'A', tarifS1: -1 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKaryawan_({ nama: 'A', tarifLembur: 'abc' }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKaryawan_(null); }, 'VALIDASI');
      samaDengan_(idKaryawanBerikut_([]), 'KRY-001');
      samaDengan_(idKaryawanBerikut_(['KRY-001', 'KRY-009', 'x']), 'KRY-010');
    },
    'hitungNominalAbsen_ & normalisasiAbsenHarian_: nominal, batas lembur, tanggal': function () {
      const tarif = { tarifS1: 50000, tarifS2: 60000, tarifLembur: 10000 };
      samaDengan_(hitungNominalAbsen_({ s1: 1, s2: 0, lembur: 0 }, tarif), 50000);
      samaDengan_(hitungNominalAbsen_({ s1: 1, s2: 1, lembur: 2.5 }, tarif), 135000);
      samaDengan_(hitungNominalAbsen_({ s1: 0, s2: 0, lembur: 0.33 }, tarif), 3300);
      const a = normalisasiAbsenHarian_('2026-12-02', [{ karyawan: 'KRY-001', s1: true, s2: '0', lembur: '1.256', keterangan: ' x ' }], '2026-12-03');
      samaDengan_(a, { tanggal: '2026-12-02', baris: [{ karyawan: 'KRY-001', s1: 1, s2: 0, lembur: 1.26, keterangan: 'x' }] });
      samaDengan_(normalisasiAbsenHarian_('', [{ karyawan: 'K' }], '2026-12-03').tanggal, '2026-12-03');
      harusGalat_(function () { normalisasiAbsenHarian_('2026-12-04', [{ karyawan: 'K' }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiAbsenHarian_('2026-12-02', [{ karyawan: 'K', lembur: 25 }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiAbsenHarian_('2026-12-02', [{ karyawan: 'K', lembur: -1 }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiAbsenHarian_('2026-12-02', [{ karyawan: 'K', s1: 2 }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiAbsenHarian_('2026-12-02', [{ karyawan: 'K' }, { karyawan: 'K' }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiAbsenHarian_('2026-12-02', [], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiAbsenHarian_('2024-01-01', [{ karyawan: 'K' }], '2026-12-03'); }, 'VALIDASI');
    },
    'usulanAbsenDariShift_: sebelum 14:00 = S1, sesudahnya S2, shift pagi panjang = keduanya': function () {
      const u = usulanAbsenDariShift_([
        { kasir: 'siti', hariBuka: '2026-12-02', jamBuka: '08:00', hariTutup: '2026-12-02', jamTutup: '14:30' },
        { kasir: 'ani', hariBuka: '2026-12-02', jamBuka: '14:00', hariTutup: '', jamTutup: '' },
        { kasir: 'dewi', hariBuka: '2026-12-02', jamBuka: '07:30', hariTutup: '2026-12-02', jamTutup: '21:00' },
        { kasir: 'eko', hariBuka: '2026-12-02', jamBuka: '09:00', hariTutup: '', jamTutup: '' },
        { kasir: 'rini', hariBuka: '2026-12-02', jamBuka: '08:00', hariTutup: '2026-12-02', jamTutup: '12:00' },
        { kasir: 'rini', hariBuka: '2026-12-02', jamBuka: '15:00', hariTutup: '2026-12-02', jamTutup: '22:00' },
      ]);
      samaDengan_(u, { siti: { s1: 1, s2: 0 }, ani: { s1: 0, s2: 1 }, dewi: { s1: 1, s2: 1 }, eko: { s1: 1, s2: 0 }, rini: { s1: 1, s2: 1 } });
      samaDengan_(usulanAbsenDariShift_([]), {});
    },
    'rekapGaji_: gaji, sudah dibayar, kasbon, potong kasbon, dibayar bersih, nonaktif': function () {
      const kas = function (id, tgl, jenis, kategori, jumlah, kar, dompet, ref, status) {
        return { id: id, tanggal: tgl + ' 10:00', jenis: jenis, kategori: kategori, jumlah: jumlah, karyawan: kar, dompet: dompet || 'Tunai', ref: ref || '', status: status || 'Aktif' };
      };
      const data = {
        karyawan: [{ id: 'KRY-001', nama: 'Budi', aktif: true, urutan: 1 }, { id: 'KRY-002', nama: 'Ani', aktif: true, urutan: 2 },
          { id: 'KRY-003', nama: 'Lama', aktif: false, urutan: 3 }, { id: 'KRY-004', nama: 'Nonaktif Tapi Ada Gaji', aktif: false, urutan: 4 }],
        absen: [
          { tanggal: '2026-12-01', karyawan: 'KRY-001', s1: 1, s2: 0, lembur: 0, nominal: 50000 },
          { tanggal: '2026-12-02', karyawan: 'KRY-001', s1: 1, s2: 1, lembur: 2, nominal: 130000 },
          { tanggal: '2026-12-03', karyawan: 'KRY-002', s1: 0, s2: 1, lembur: 0.5, nominal: 65000 },
          { tanggal: '2026-11-30', karyawan: 'KRY-001', s1: 1, s2: 0, lembur: 0, nominal: 50000 },
          { tanggal: '2026-12-02', karyawan: 'KRY-004', s1: 1, s2: 0, lembur: 0, nominal: 40000 },
        ],
        kas: [
          kas('K1', '2026-12-01', 'Keluar', 'Kasbon karyawan', 100000, 'KRY-001'),
          kas('K2', '2026-12-02', 'Keluar', 'Bayar gaji karyawan', 60000, 'KRY-001'),
          kas('K3', '2026-12-02', 'Masuk', 'Kasbon dikembalikan', 10000, 'KRY-001', 'Tunai'),
          kas('K4', '2026-12-02', 'Keluar', 'Bayar gaji karyawan', 99999, 'KRY-002', 'Tunai', '', 'Batal'),
          kas('K5', '2026-12-04', 'Keluar', 'Kasbon karyawan', 5000, 'KRY-002'),
          kas('K6', '2026-12-02', 'Keluar', 'Bayar gaji karyawan', 40000, 'KRY-004'),
        ],
      };
      const r = rekapGaji_(data, '2026-12-01', '2026-12-03');
      samaDengan_(r.baris.map(function (b) { return b.nama; }), ['Budi', 'Ani', 'Nonaktif Tapi Ada Gaji']); // 'Lama' nonaktif & kosong tidak tampil
      const budi = r.baris[0];
      // gaji 180000 (30 Nov tidak masuk), dibayar 60000, kasbon 100000-10000 = 90000, sisa 120000, potong 90000, bersih 30000
      samaDengan_([budi.s1, budi.s2, budi.lembur, budi.gaji, budi.sudahDibayar, budi.kasbon, budi.sisaGaji, budi.potongKasbon, budi.dibayarBersih],
        [2, 1, 2, 180000, 60000, 90000, 120000, 90000, 30000]);
      const ani = r.baris[1]; // kasbon 5000 diberi 4 Des, di luar "s/d sampai" (3 Des) → 0
      samaDengan_([ani.gaji, ani.sudahDibayar, ani.kasbon, ani.potongKasbon, ani.dibayarBersih], [65000, 0, 0, 0, 65000]);
      samaDengan_(r.baris[2].dibayarBersih, 0);
      samaDengan_(r.total.gaji, 285000);
      samaDengan_(r.total.dibayarBersih, 30000 + 65000 + 0);
      // Potong gaji (cara GAJI) dan pembayaran dengan Ref periode dihitung sebagai sudah dibayar.
      data.kas.push(kas('K7', '2026-12-05', 'Keluar', 'Bayar gaji karyawan', 30000, 'KRY-001', 'Tunai', 'K7@2026-12-01..2026-12-03'));
      data.kas.push(kas('K8', '2026-12-05', 'Masuk', 'Kasbon dikembalikan', 90000, 'KRY-001', 'Potong gaji', 'K7@2026-12-01..2026-12-03'));
      const r2 = rekapGaji_(data, '2026-12-01', '2026-12-03');
      samaDengan_([r2.baris[0].sudahDibayar, r2.baris[0].sisaGaji, r2.baris[0].kasbon, r2.baris[0].potongKasbon, r2.baris[0].dibayarBersih], [180000, 0, 90000, 0, 0]); // kasbon s/d 3 Des masih 90.000 (dilunasi 5 Des), tetapi tidak dipotong lagi
      // Tanpa Ref periode, pembayaran bertanggal di luar periode tidak dihitung pada periode itu.
      data.kas[data.kas.length - 2].ref = '';
      data.kas[data.kas.length - 1].ref = '';
      samaDengan_(rekapGaji_(data, '2026-12-01', '2026-12-03').baris[0].sudahDibayar, 60000);
      // Potong kasbon tidak melebihi saldo kasbon saat ini (kasbon s/d periode sudah dilunasi sesudahnya).
      samaDengan_(rekapGaji_({ karyawan: [{ id: 'KRY-001', nama: 'Budi', aktif: true, urutan: 1 }],
        absen: [{ tanggal: '2026-12-01', karyawan: 'KRY-001', s1: 1, s2: 0, lembur: 0, nominal: 100000 }],
        kas: [kas('A', '2026-12-01', 'Keluar', 'Kasbon karyawan', 50000, 'KRY-001'), kas('B', '2026-12-08', 'Masuk', 'Kasbon dikembalikan', 50000, 'KRY-001')] },
      '2026-12-01', '2026-12-07').baris[0].potongKasbon, 0);
      samaDengan_(rekapGaji_({ karyawan: [], absen: [], kas: [] }, '2026-12-01', '2026-12-07').baris, []);
    },
    'ringkasanGaji_ & ringkasKasbon_: gaji belum dibayar dan kasbon beredar': function () {
      const e = function (kat, jenis, jml, kar, dompet, status) {
        return { tanggal: '2026-12-02 10:00', jenis: jenis, kategori: kat, jumlah: jml, karyawan: kar, dompet: dompet || 'Tunai', status: status || 'Aktif' };
      };
      const kas = [e('Kasbon karyawan', 'Keluar', 20000, 'A'), e('Bayar gaji karyawan', 'Keluar', 30000, 'A'),
        e('Kasbon dikembalikan', 'Masuk', 10000, 'A', 'Potong gaji'), e('Kasbon dikembalikan', 'Masuk', 5000, 'A'),
        e('Bayar gaji karyawan', 'Keluar', 9999, 'A', 'Tunai', 'Batal')];
      const absen = [{ tanggal: '2026-12-01', nominal: 50000 }, { tanggal: '2026-12-09', nominal: 7000 }];
      samaDengan_(ringkasanGaji_(absen, kas, '2026-12-03', ''), { gajiBelumDibayar: 10000, kasbonBeredar: 5000 }); // 50000 - 30000 - 10000
      samaDengan_(ringkasanGaji_(absen, kas, '2026-12-01', ''), { gajiBelumDibayar: 50000, kasbonBeredar: 0 });
      samaDengan_(ringkasanGaji_(absen, kas, '2026-12-03', '2026-12-02'), { gajiBelumDibayar: -40000, kasbonBeredar: 5000 }); // absen sebelum 'mulai' diabaikan
      const k = ringkasKasbon_([{ id: 'A', nama: 'Ani', aktif: true }, { id: 'B', nama: 'Bimo', aktif: false }], kas.map(function (x) { return Object.assign({ karyawan: 'A' }, x); }));
      samaDengan_(k.baris.map(function (b) { return [b.karyawan, b.diberi, b.kembali, b.saldo]; }), [['A', 20000, 15000, 5000]]);
      samaDengan_(k.total, { diberi: 20000, kembali: 15000, saldo: 5000 });
    },
    'kelompok kas karyawan: kategori sistem tidak bisa dipilih lewat catatKas, kelompoknya dikenali': function () {
      samaDengan_(kelompokKas_('Keluar', 'Bayar gaji karyawan'), 'GAJI_BAYAR');
      samaDengan_(kelompokKas_('Keluar', 'Kasbon karyawan'), 'KASBON');
      samaDengan_(kelompokKas_('Masuk', 'Kasbon dikembalikan'), 'KASBON_KEMBALI');
      harusGalat_(function () { normalisasiKas_({ jenis: 'Keluar', kategori: 'Bayar gaji karyawan', jumlah: 1 }, true, '2026-12-03'); }, 'VALIDASI');
      samaDengan_(kategoriKasPilihan_().filter(function (k) { return /karyawan|Kasbon/.test(k.nama) && k.kelompok !== 'BEBAN'; }), []);
      samaDengan_(namaKategoriKasSemua_().indexOf('Kasbon dikembalikan') !== -1, true);
      // Potong gaji tidak mengubah ringkasan kas & rekap laci.
      const r = ringkasKas_([{ jenis: 'Masuk', kategori: 'Kasbon dikembalikan', jumlah: 9000, dompet: 'Potong gaji', status: 'Aktif' },
        { jenis: 'Masuk', kategori: 'Kasbon dikembalikan', jumlah: 1000, dompet: 'Tunai', status: 'Aktif' }]);
      samaDengan_([r.masuk, r.keluar, r.biaya, r.pendapatanLain], [1000, 0, 0, 0]);
      samaDengan_(rekapShift_(0, [], [{ jenis: 'Masuk', jumlah: 9000, dompet: 'Potong gaji' }]).kasSeharusnya, 0);
    },
    'hitungLaporanKeuangan_: gaji akrual mengurangi laba tanpa mengubah kas; bayar gaji mengurangi kas tanpa mengubah laba': function () {
      const dasar = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-12-01', '2026-12-03');
      const kas = function (id, jenis, kategori, jumlah, dompet) {
        return { id: id, tanggal: '2026-12-02 11:00', jenis: jenis, kategori: kategori, jumlah: jumlah, dompet: dompet || 'Tunai', status: '', keterangan: '', user: 'admin', karyawan: 'KRY-001', ref: '' };
      };
      const dengan = function (kasTambahan, absen) {
        const d = dataUjiKeuangan_();
        d.kas = d.kas.concat(kasTambahan || []);
        d.absen = absen || [{ tanggal: '2026-12-02', karyawan: 'KRY-001', nominal: 50000 }];
        return hitungLaporanKeuangan_(d, '2026-12-01', '2026-12-03');
      };
      // 1. Absen saja: laba turun 50.000, kas tidak berubah, belum dibayar 50.000.
      const a = dengan([]);
      samaDengan_(a.labaRugi.labaBersih, dasar.labaRugi.labaBersih - 50000);
      samaDengan_(a.arusKas.kasAkhir, dasar.arusKas.kasAkhir);
      samaDengan_([a.ringkasan.kasMasuk, a.ringkasan.kasKeluar], [dasar.ringkasan.kasMasuk, dasar.ringkasan.kasKeluar]);
      samaDengan_(a.labaRugi.beban.filter(function (b) { return b.nama === 'Gaji karyawan (dari absen)'; }).map(function (b) { return b.nilai; }), [50000]);
      samaDengan_(a.labaRugi.gajiAbsen, 50000);
      samaDengan_(a.arusKas.kegiatan[0].baris.some(function (b) { return /Gaji karyawan/.test(b.label); }), false, 'gaji akrual bukan arus kas');
      samaDengan_([a.ringkasan.gajiBelumDibayar, a.ringkasan.kasbonBeredar], [50000, 0]);
      samaDengan_(a.rincian[1].beban, dasar.rincian[1].beban + 50000);
      samaDengan_(a.rincian.reduce(function (s, r) { return s + r.labaBersih; }, 0), a.labaRugi.labaBersih);
      samaDengan_(a.labaRugi.totalBeban, a.labaRugi.beban.reduce(function (s, b) { return s + b.nilai; }, 0) + a.labaRugi.potonganMdr);
      // 2. Bayar gaji 30.000: kas turun 30.000, laba tetap, belum dibayar 20.000.
      const b = dengan([kas('G1', 'Keluar', 'Bayar gaji karyawan', 30000)]);
      samaDengan_(b.labaRugi.labaBersih, a.labaRugi.labaBersih);
      samaDengan_(b.arusKas.kasAkhir, a.arusKas.kasAkhir - 30000);
      samaDengan_(b.ringkasan.gajiBelumDibayar, 20000);
      samaDengan_(b.arusKas.kegiatan[0].baris.filter(function (x) { return x.label === 'Pembayaran gaji karyawan'; }).map(function (x) { return x.nilai; }), [-30000]);
      samaDengan_(b.labaRugi.totalBeban, a.labaRugi.totalBeban);
      samaDengan_(b.arusKas.kegiatan.reduce(function (s, k) { return s + k.total; }, 0), b.arusKas.kenaikan);
      samaDengan_(b.dompet.reduce(function (s, d) { return s + d.akhir; }, 0), b.ringkasan.saldoKasAkhir);
      samaDengan_(b.ringkasan.kasMasuk - b.ringkasan.kasKeluar, b.arusKas.kenaikan);
      // 3. Kasbon 20.000: kas turun, laba tetap, kasbon beredar 20.000.
      const c = dengan([kas('B1', 'Keluar', 'Kasbon karyawan', 20000)]);
      samaDengan_(c.labaRugi.labaBersih, a.labaRugi.labaBersih);
      samaDengan_(c.arusKas.kasAkhir, a.arusKas.kasAkhir - 20000);
      samaDengan_(c.ringkasan.kasbonBeredar, 20000);
      samaDengan_(c.arusKas.kegiatan[0].baris.filter(function (x) { return x.label === 'Kasbon karyawan'; }).map(function (x) { return x.nilai; }), [-20000]);
      // 4. Potong gaji 10.000 (cara GAJI): kas tidak berubah, laba tetap, kasbon & gaji belum dibayar turun 10.000.
      const d = dengan([kas('B1', 'Keluar', 'Kasbon karyawan', 20000), kas('P1', 'Masuk', 'Kasbon dikembalikan', 10000, 'Potong gaji')]);
      samaDengan_(d.arusKas.kasAkhir, c.arusKas.kasAkhir);
      samaDengan_([d.ringkasan.kasMasuk, d.ringkasan.kasKeluar], [c.ringkasan.kasMasuk, c.ringkasan.kasKeluar]);
      samaDengan_(d.labaRugi.labaBersih, a.labaRugi.labaBersih);
      samaDengan_([d.ringkasan.kasbonBeredar, d.ringkasan.gajiBelumDibayar], [10000, 40000]);
      samaDengan_(d.dompet.map(function (x) { return x.akhir; }), c.dompet.map(function (x) { return x.akhir; }));
      samaDengan_(d.pengeluaran.filter(function (p) { return p.id === 'P1'; }).length, 1, 'tetap tampil di daftar');
      // 5. Kasbon kembali TUNAI 5.000: kas naik, bukan pendapatan.
      const e = dengan([kas('B1', 'Keluar', 'Kasbon karyawan', 20000), kas('T1', 'Masuk', 'Kasbon dikembalikan', 5000)]);
      samaDengan_(e.arusKas.kasAkhir, c.arusKas.kasAkhir + 5000);
      samaDengan_(e.labaRugi.labaBersih, a.labaRugi.labaBersih);
      samaDengan_(e.labaRugi.totalPendapatanLain, a.labaRugi.totalPendapatanLain);
      samaDengan_(e.arusKas.kegiatan[0].baris.filter(function (x) { return x.label === 'Pengembalian kasbon'; }).map(function (x) { return x.nilai; }), [5000]);
      samaDengan_(e.ringkasan.kasbonBeredar, 15000);
      // 6. Dibatalkan = tidak dihitung. Absen di luar periode tidak jadi biaya periode ini tetapi menambah gaji belum dibayar.
      const batal = kas('X1', 'Keluar', 'Bayar gaji karyawan', 30000);
      batal.status = 'Batal';
      samaDengan_(dengan([batal]).ringkasan.gajiBelumDibayar, 50000);
      const lalu = dengan([], [{ tanggal: '2026-11-20', karyawan: 'KRY-001', nominal: 70000 }]);
      samaDengan_([lalu.labaRugi.labaBersih, lalu.ringkasan.gajiBelumDibayar], [dasar.labaRugi.labaBersih, 70000]);
      // 7. Tanpa data absen kontrak lama tetap utuh.
      samaDengan_([dasar.ringkasan.gajiBelumDibayar, dasar.ringkasan.kasbonBeredar, dasar.labaRugi.gajiAbsen], [0, 0, 0]);
    },
    'susunPerhatian_: butir gaji belum dibayar (info) menuju karyawan': function () {
      const p = susunPerhatian_({ hariIni: '2026-12-03', gajiBelum: 125000 });
      samaDengan_(p.map(function (x) { return [x.jenis, x.tingkat, x.tujuan]; }), [['gaji', 'info', 'karyawan']]);
      samaDengan_(p[0].judul, 'Gaji belum dibayar Rp 125.000');
      samaDengan_(susunPerhatian_({ hariIni: '2026-12-03', gajiBelum: 0 }), []);
      samaDengan_(susunPerhatian_({ hariIni: '2026-12-03', gajiBelum: -5 }), []);
    },
    'normalisasiKasKaryawan_ & normalisasiBayarPeriode_: validasi': function () {
      const k = normalisasiKasKaryawan_({ karyawan: 'KRY-001', jumlah: '25000', cara: 'gaji' }, 'kembali', '2026-12-03');
      samaDengan_([k.cara, k.dompet, k.jumlah, k.tanggal], ['GAJI', 'Potong gaji', 25000, '']);
      samaDengan_(normalisasiKasKaryawan_({ karyawan: 'KRY-001', jumlah: 1000, dompet: 'Bank', tanggal: '2026-12-01' }, 'kasbon', '2026-12-03').dompet, 'Bank');
      samaDengan_(normalisasiKasKaryawan_({ karyawan: 'KRY-001', jumlah: 1000, cara: 'GAJI' }, 'kasbon', '2026-12-03').dompet, 'Tunai', 'cara hanya untuk kasbon kembali');
      harusGalat_(function () { normalisasiKasKaryawan_({ karyawan: 'K', jumlah: 0 }, 'kasbon', '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKasKaryawan_({ karyawan: '', jumlah: 5 }, 'kasbon', '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKasKaryawan_({ karyawan: 'K', jumlah: 5, cara: 'CICIL' }, 'kembali', '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKasKaryawan_({ karyawan: 'K', jumlah: 5, dompet: 'Kantong' }, 'kasbon', '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKasKaryawan_({ karyawan: 'K', jumlah: 5, tanggal: '2026-12-09' }, 'gaji', '2026-12-03'); }, 'VALIDASI');
      const p = normalisasiBayarPeriode_({ karyawan: 'K', dari: '2026-12-01', sampai: '2026-12-03' }, '2026-12-03');
      samaDengan_([p.dari, p.sampai, p.dompet], ['2026-12-01', '2026-12-03', 'Tunai']);
      harusGalat_(function () { normalisasiBayarPeriode_({ karyawan: 'K', dari: '2026-12-05', sampai: '2026-12-03' }, '2026-12-03'); }, 'VALIDASI');
    },
    'jurnalKeuangan_: tiap jenis kejadian menjadi entri seimbang dengan akun tetap': function () {
      const d = dataUjiKeuangan_();
      d.saldoAwal.Persediaan = 50000;
      const J = jurnalKeuangan_(d, '2026-12-01', '2026-12-03');
      J.forEach(function (e) {
        const dk = e.baris.reduce(function (s, b) { return [s[0] + b.d, s[1] + b.k]; }, [0, 0]);
        samaDengan_(dk[0], dk[1], 'entri ' + e.sumber + ' ' + e.ref + ' seimbang');
        samaDengan_(e.baris.every(function (b) { return Number.isInteger(b.d) && Number.isInteger(b.k) && b.nama; }), true, 'angka bulat & ada nama');
      });
      const baris = function (e) { return e.baris.map(function (b) { return b.akun + ' D' + b.d + ' K' + b.k; }); };
      const cari = function (sumber, ref) { return J.filter(function (e) { return e.sumber === sumber && e.ref === ref; })[0]; };
      // Saldo awal di paling depan, pada tanggal kejadian paling awal (mulai kosong): kas, bank, persediaan ↔ modal.
      samaDengan_([J[0].sumber, J[0].tanggal], ['SALDO_AWAL', '2026-11-29']);
      samaDengan_(baris(J[0]), ['KAS_TUNAI D100000 K0', 'BANK D20000 K0', 'PERSEDIAAN D50000 K0', 'MODAL D0 K170000']);
      // Penjualan QRIS 2 Des: bank bruto, penjualan bersih, pajak terpisah, HPP ↔ persediaan.
      samaDengan_(baris(cari('PENJUALAN', 'B')), ['BANK D55000 K0', 'PENJUALAN D0 K50000', 'PAJAK D0 K5000', 'HPP D15000 K0', 'PERSEDIAAN D0 K15000']);
      samaDengan_(baris(cari('PENJUALAN', 'A')), ['KAS_TUNAI D90000 K0', 'PENJUALAN D0 K90000', 'HPP D40000 K0', 'PERSEDIAAN D0 K40000']);
      samaDengan_(J.filter(function (e) { return e.sumber === 'PENJUALAN'; }).length, 3, 'nota Batal tidak masuk');
      samaDengan_(baris(J.filter(function (e) { return e.sumber === 'MDR'; })[0]), ['BEBAN:Biaya admin bank & MDR D1000 K0', 'BANK D0 K1000']);
      samaDengan_(baris(cari('KAS', 'K1')), ['PERSEDIAAN D30000 K0', 'KAS_TUNAI D0 K30000']);
      samaDengan_(baris(cari('KAS', 'K2')), ['BEBAN:Sewa tempat D20000 K0', 'BANK D0 K20000']);
      samaDengan_(baris(cari('KAS', 'K3')), ['PERALATAN D10000 K0', 'KAS_TUNAI D0 K10000']);
      samaDengan_(baris(cari('KAS', 'K4')), ['BANK D100000 K0', 'MODAL D0 K100000']);
      samaDengan_(baris(cari('KAS', 'K5')), ['PRIVE D25000 K0', 'KAS_TUNAI D0 K25000']);
      samaDengan_(baris(cari('KAS', 'K8')), ['KAS_TUNAI D7000 K0', 'PDPT_LAIN:Pendapatan lain D0 K7000']);
      samaDengan_(cari('KAS', 'K6'), undefined, 'kas Batal diabaikan');
      // Pindah uang: satu entri berpasangan (tanpa Ref: dipasangkan lewat tanggal + jumlah), tidak dobel.
      const pindah = J.filter(function (e) { return e.sumber === 'PINDAH'; });
      samaDengan_(pindah.length, 1);
      samaDengan_(baris(pindah[0]), ['BANK D50000 K0', 'KAS_TUNAI D0 K50000']);
      // Terurut tanggal.
      samaDengan_(J.every(function (e, i) { return i === 0 || J[i - 1].tanggal <= e.tanggal; }), true, 'terurut');
      // Tanggal mulai pembukuan: saldo awal pada tanggal itu, kejadian sebelumnya dibuang.
      d.mulai = '2026-12-01';
      const J2 = jurnalKeuangan_(d, '2026-12-01', '2026-12-03');
      samaDengan_([J2[0].sumber, J2[0].tanggal, J2.some(function (e) { return e.ref === 'D' || e.ref === 'K7'; })], ['SALDO_AWAL', '2026-12-01', false]);
      // Tanpa saldo awal & tanpa kejadian: jurnal kosong.
      samaDengan_(jurnalKeuangan_({ mulai: '', saldoAwal: {}, trx: [], detail: [], kas: [], cocokkan: [] }, '2026-12-01', '2026-12-05'), []);
    },
    'jurnalKeuangan_: karyawan (absen, bayar gaji, kasbon, kasbon kembali tunai & potong gaji) & pindah uang dengan Ref': function () {
      const kas = function (id, tgl, jenis, kategori, jumlah, dompet, ref) {
        return { id: id, tanggal: tgl + ' 11:00', jenis: jenis, kategori: kategori, jumlah: jumlah, dompet: dompet, status: '', keterangan: '', user: 'admin', ref: ref || '' };
      };
      const d = { mulai: '', saldoAwal: {}, trx: [], detail: [], cocokkan: [],
        absen: [{ tanggal: '2026-12-02', karyawan: 'KRY-001', nominal: 50000 }, { tanggal: '2026-12-02', karyawan: 'KRY-002', nominal: 20000 }],
        kas: [
          kas('G1', '2026-12-02', 'Keluar', 'Bayar gaji karyawan', 30000, 'Tunai'),
          kas('B1', '2026-12-02', 'Keluar', 'Kasbon karyawan', 20000, 'Bank'),
          kas('KB1', '2026-12-03', 'Masuk', 'Kasbon dikembalikan', 5000, 'Tunai'),
          kas('KB2', '2026-12-03', 'Masuk', 'Kasbon dikembalikan', 4000, 'Potong gaji'),
          kas('P1', '2026-12-03', 'Keluar', 'Pindah uang', 7000, 'Bank', 'P1'), kas('P2', '2026-12-03', 'Masuk', 'Pindah uang', 7000, 'Tunai', 'P1'),
          kas('P3', '2026-12-03', 'Keluar', 'Pindah uang', 3000, 'Tunai', 'P3'), // pasangan hilang
        ] };
      const J = jurnalKeuangan_(d, '2026-12-01', '2026-12-03');
      const baris = function (e) { return e.baris.map(function (b) { return b.akun + ' D' + b.d + ' K' + b.k; }); };
      const sumber = function (s) { return J.filter(function (e) { return e.sumber === s; }); };
      samaDengan_(sumber('ABSEN').length, 1, 'absen digabung per hari');
      samaDengan_(baris(sumber('ABSEN')[0]), ['BEBAN:Gaji karyawan (dari absen) D70000 K0', 'UTANG_GAJI D0 K70000']);
      const kasPer = function (id) { return baris(J.filter(function (e) { return e.ref === id; })[0]); };
      samaDengan_(kasPer('G1'), ['UTANG_GAJI D30000 K0', 'KAS_TUNAI D0 K30000']);
      samaDengan_(kasPer('B1'), ['KASBON D20000 K0', 'BANK D0 K20000']);
      samaDengan_(kasPer('KB1'), ['KAS_TUNAI D5000 K0', 'KASBON D0 K5000']);
      samaDengan_(kasPer('KB2'), ['UTANG_GAJI D4000 K0', 'KASBON D0 K4000']);
      samaDengan_(baris(sumber('PINDAH').filter(function (e) { return e.ref === 'P1'; })[0]), ['KAS_TUNAI D7000 K0', 'BANK D0 K7000']);
      samaDengan_(baris(sumber('PINDAH').filter(function (e) { return e.ref === 'P3'; })[0]).join('|'), 'PINDAH_TRANSIT D3000 K0|KAS_TUNAI D0 K3000');
      const N = hitungNeraca_(J, '2026-12-03', '2026-12-01');
      samaDengan_(N.seimbang, true, 'tetap seimbang walau pasangan pindah hilang');
      samaDengan_(N.aset.map(function (a) { return a.akun + ':' + a.nilai; }), ['KAS_TUNAI:-21000', 'BANK:-27000', 'KASBON:11000', 'PINDAH_TRANSIT:3000']);
      samaDengan_(N.kewajiban.map(function (a) { return a.akun + ':' + a.nilai; }), ['UTANG_GAJI:36000']);
    },
    'hitungNeraca_: seimbang dengan penjualan+pajak+MDR+stok+aset+prive+modal+pindah, laba ditahan vs periode, kas batal diabaikan': function () {
      const d = dataUjiKeuangan_();
      d.saldoAwal.Persediaan = 50000;
      const J = jurnalKeuangan_(d, '2026-12-01', '2026-12-03');
      const N = hitungNeraca_(J, '2026-12-03', '2026-12-01');
      samaDengan_(N.aset.map(function (a) { return a.akun + ':' + a.nilai; }), ['KAS_TUNAI:127000', 'BANK:204000', 'PERSEDIAAN:15001', 'PERALATAN:10000']);
      samaDengan_(N.kewajiban.map(function (a) { return a.akun + ':' + a.nilai; }), ['PAJAK:5000']);
      samaDengan_(N.modal, [
        { nama: 'Modal pemilik', nilai: 270000 }, { nama: 'Ambil uang pemilik', nilai: -25000 },
        { nama: 'Laba ditahan (sebelum periode ini)', nilai: 35001 }, { nama: 'Laba periode ini', nilai: 71000 }]);
      samaDengan_([N.totalAset, N.totalKewajiban, N.totalModal, N.seimbang, N.selisih, N.tanggal], [356001, 5000, 351001, true, 0, '2026-12-03']);
      // Tanpa pemisahan periode: semua laba menjadi "Laba periode ini".
      const N2 = hitungNeraca_(J, '2026-12-03');
      samaDengan_(N2.modal.map(function (m) { return m.nama; }), ['Modal pemilik', 'Ambil uang pemilik', 'Laba periode ini']);
      samaDengan_(N2.modal[2].nilai, 106001);
      // Neraca di tengah periode hanya memuat kejadian sampai tanggal itu.
      const N3 = hitungNeraca_(J, '2026-12-01', '2026-12-01');
      samaDengan_([N3.seimbang, N3.aset[0].nilai], [true, 100000 + 5000 + 40000 + 90000 - 30000]);
      // Kosong: kas tunai & bank tetap tampil, seimbang.
      const N0 = hitungNeraca_([], '2026-12-03', '2026-12-01');
      samaDengan_([N0.aset.map(function (a) { return a.akun; }), N0.kewajiban, N0.seimbang], [['KAS_TUNAI', 'BANK'], [], true]);
    },
    'Setor pajak penjualan: bukan biaya, kurangi kas & utang pajak, arus kas operasi, neraca seimbang': function () {
      samaDengan_(kelompokKas_('Keluar', 'Setor pajak penjualan'), 'PAJAK');
      samaDengan_(kategoriKasPilihan_().filter(function (k) { return k.kelompok === 'PAJAK'; }).map(function (k) { return k.jenis + ':' + k.nama; }), ['Keluar:Setor pajak penjualan']);
      const dasar = hitungLaporanKeuangan_(dataUjiKeuangan_(), '2026-12-01', '2026-12-03');
      const d = dataUjiKeuangan_();
      d.kas.push({ id: 'SP1', tanggal: '2026-12-03 12:00', jenis: 'Keluar', kategori: 'Setor pajak penjualan', jumlah: 3000, dompet: 'Bank', status: '', keterangan: '', user: 'admin' });
      const L = hitungLaporanKeuangan_(d, '2026-12-01', '2026-12-03');
      samaDengan_([L.labaRugi.labaBersih, L.labaRugi.totalBeban], [dasar.labaRugi.labaBersih, dasar.labaRugi.totalBeban], 'laba tidak berubah');
      samaDengan_(L.dompet[1].akhir, dasar.dompet[1].akhir - 3000, 'kas bank berkurang');
      samaDengan_(L.neraca.kewajiban.filter(function (k) { return k.akun === 'PAJAK'; })[0].nilai, 2000, 'utang pajak turun');
      samaDengan_([dasar.ringkasan.pajakBelumDisetor, L.ringkasan.pajakBelumDisetor], [5000, 2000]);
      samaDengan_([L.neraca.seimbang, L.neraca.selisih], [true, 0]);
      const operasi = L.arusKas.kegiatan.filter(function (k) { return k.kode === 'OPERASI'; })[0];
      samaDengan_(operasi.baris.filter(function (b) { return b.label === 'Setor pajak penjualan'; }), [{ label: 'Setor pajak penjualan', nilai: -3000 }]);
      samaDengan_(L.arusKas.kasAkhir, dasar.arusKas.kasAkhir - 3000);
      const jurnal = L.jurnal.filter(function (e) { return e.ref === 'SP1'; })[0];
      samaDengan_(jurnal.baris.map(function (b) { return b.akun + ' D' + b.d + ' K' + b.k; }), ['PAJAK D3000 K0', 'BANK D0 K3000']);
    },
    'hitungLaporanKeuangan_: jurnal & neraca konsisten dengan laba, dompet, gaji belum dibayar dan kasbon': function () {
      const kas = function (id, tgl, jenis, kategori, jumlah, dompet) {
        return { id: id, tanggal: tgl + ' 11:00', jenis: jenis, kategori: kategori, jumlah: jumlah, dompet: dompet, status: '', keterangan: '', user: 'admin', karyawan: 'KRY-001', ref: '' };
      };
      const d = dataUjiKeuangan_();
      d.saldoAwal.Persediaan = 25000;
      d.persediaanFisik = 40000;
      d.absen = [{ tanggal: '2026-12-02', karyawan: 'KRY-001', nominal: 50000 }, { tanggal: '2026-12-03', karyawan: 'KRY-001', nominal: 30000 }];
      d.kas = d.kas.concat([
        kas('G1', '2026-12-02', 'Keluar', 'Bayar gaji karyawan', 30000, 'Tunai'), kas('B1', '2026-12-02', 'Keluar', 'Kasbon karyawan', 20000, 'Tunai'),
        kas('KB1', '2026-12-03', 'Masuk', 'Kasbon dikembalikan', 5000, 'Tunai'), kas('KB2', '2026-12-03', 'Masuk', 'Kasbon dikembalikan', 4000, 'Potong gaji'),
        kas('X1', '2026-12-03', 'Keluar', 'Listrik, air & internet', 8000, 'Bank', ''),
      ]);
      [['2026-12-01', '2026-12-03'], ['2026-12-02', '2026-12-03'], ['2026-11-01', '2026-12-03'], ['2026-12-03', '2026-12-03']].forEach(function (r) {
        const L = hitungLaporanKeuangan_(d, r[0], r[1]);
        const pesan = ' (' + r[0] + '..' + r[1] + ')';
        // Laba dari jurnal periode = laba bersih laporan; juga = "Laba periode ini" di neraca.
        let labaJurnal = 0;
        L.jurnal.forEach(function (e) {
          e.baris.forEach(function (b) { if (kelasAkun_(b.akun) === 'LABA') labaJurnal += b.k - b.d; });
        });
        samaDengan_(labaJurnal, L.labaRugi.labaBersih, 'laba jurnal' + pesan);
        samaDengan_(L.neraca.modal[L.neraca.modal.length - 1].nilai, L.labaRugi.labaBersih, 'laba periode di neraca' + pesan);
        const aset = function (akun) { const a = L.neraca.aset.filter(function (x) { return x.akun === akun; })[0]; return a ? a.nilai : 0; };
        samaDengan_([aset('KAS_TUNAI'), aset('BANK')], [L.dompet[0].akhir, L.dompet[1].akhir], 'dompet' + pesan);
        samaDengan_(aset('KAS_TUNAI') + aset('BANK'), L.ringkasan.saldoKasAkhir, 'saldo kas' + pesan);
        const gaji = L.neraca.kewajiban.filter(function (x) { return x.akun === 'UTANG_GAJI'; });
        samaDengan_(gaji.length ? gaji[0].nilai : 0, L.ringkasan.gajiBelumDibayar, 'utang gaji' + pesan);
        samaDengan_(aset('KASBON'), L.ringkasan.kasbonBeredar, 'kasbon' + pesan);
        samaDengan_([L.neraca.seimbang, L.neraca.selisih], [true, 0], 'neraca seimbang' + pesan);
        samaDengan_(L.jurnal.every(function (e) { return e.tanggal >= r[0] && e.tanggal <= r[1]; }), true, 'jurnal hanya entri periode' + pesan);
      });
      const L = hitungLaporanKeuangan_(d, '2026-12-01', '2026-12-03');
      samaDengan_([L.ringkasan.gajiBelumDibayar, L.ringkasan.kasbonBeredar], [46000, 11000]);
      // Persediaan: awal 25.000 + belanja 30.000 − HPP (9.999 + 40.000 + 15.000) = −9.999; fisik 40.000 → selisih 49.999.
      samaDengan_(L.neraca.aset.filter(function (a) { return a.akun === 'PERSEDIAAN'; })[0].nilai, -9999);
      samaDengan_(L.persediaanFisik, { nilai: 40000, selisih: 49999 });
      samaDengan_(L.jurnalPenuh, false);
      // Tanpa data stok fisik: null. Batas 1000 entri: penanda jurnalPenuh, neraca tetap dihitung dari semua entri.
      const tanpa = dataUjiKeuangan_();
      samaDengan_(hitungLaporanKeuangan_(tanpa, '2026-12-01', '2026-12-03').persediaanFisik, null);
      const banyak = dataUjiKeuangan_();
      for (let i = 0; i < 1100; i++) {
        banyak.kas.push({ id: 'Z' + i, tanggal: '2026-12-02 12:00', jenis: 'Keluar', kategori: 'Operasional', jumlah: 100, dompet: 'Tunai', status: '', keterangan: '', user: 'a' });
      }
      const LB = hitungLaporanKeuangan_(banyak, '2026-12-01', '2026-12-03');
      samaDengan_([LB.jurnal.length, LB.jurnalPenuh, LB.neraca.seimbang], [1000, true, true]);
      samaDengan_(LB.neraca.aset[0].nilai, LB.dompet[0].akhir);
    },
    'normalisasiCocokkan_ & normalisasiKeuangan_: validasi': function () {
      harusGalat_(function () { normalisasiCocokkan_([], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiCocokkan_([{ tanggal: '2026-12-01', metode: 'Tunai', diterima: 1 }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiCocokkan_([{ tanggal: '2026-12-01', metode: 'QRIS', diterima: -1 }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () { normalisasiCocokkan_([{ tanggal: '2026-12-09', metode: 'QRIS', diterima: 1 }], '2026-12-03'); }, 'VALIDASI');
      harusGalat_(function () {
        normalisasiCocokkan_([{ tanggal: '2026-12-01', metode: 'QRIS', diterima: 1 }, { tanggal: '2026-12-01', metode: 'QRIS', diterima: 2 }], '2026-12-03');
      }, 'VALIDASI');
      samaDengan_(normalisasiCocokkan_([{ tanggal: '2026-12-01', metode: 'Transfer', diterima: '1000.4' }], '2026-12-03'), [{ tanggal: '2026-12-01', metode: 'Transfer', diterima: 1000 }]);
      samaDengan_(normalisasiKeuangan_({ saldoAwalTunai: '50000', tanggalMulaiKeuangan: '2026-01-01' }), { SALDO_AWAL_TUNAI: 50000, TANGGAL_MULAI_KEUANGAN: '2026-01-01' });
      samaDengan_(normalisasiKeuangan_({ saldoAwalPersediaan: '75000.4' }), { SALDO_AWAL_PERSEDIAAN: 75000 });
      harusGalat_(function () { normalisasiKeuangan_({ saldoAwalPersediaan: -5 }); }, 'VALIDASI');
      samaDengan_(normalisasiKeuangan_({}), {});
      harusGalat_(function () { normalisasiKeuangan_({ saldoAwalBank: -1 }); }, 'VALIDASI');
      harusGalat_(function () { normalisasiKeuangan_({ tanggalMulaiKeuangan: '01/01/2026' }); }, 'VALIDASI');
    },
  };
}
