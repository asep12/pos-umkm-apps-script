/**
 * dev/uji-e2e.js — uji ujung-ke-ujung backend Fase 1 memakai emulator.
 * Jalankan: node dev/uji-e2e.js
 */
const { buatProyek } = require('./emulator');

let lulus = 0;
const gagal = [];
function uji(nama, fn) {
  try {
    fn();
    lulus++;
    console.log('✔ ' + nama);
  } catch (e) {
    gagal.push(nama);
    console.log('✘ ' + nama + '\n    ' + e.message);
  }
}
function pastikan(kondisi, pesan) { if (!kondisi) throw new Error(pesan); }
function sama(a, b, pesan) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((pesan || '') + ' dapat ' + JSON.stringify(a) + ', harap ' + JSON.stringify(b));
}

const P = buatProyek({ diam: true });
const api = (nama, ...args) => P.panggilKlien(nama, args);
const ok = (res, pesan) => { pastikan(res && res.ok, (pesan || 'harus ok') + ': ' + JSON.stringify(res)); return res.data; };
const galat = (res, kode) => { pastikan(res && !res.ok && res.kode === kode, 'harap kode ' + kode + ', dapat ' + JSON.stringify(res)); return res; };
const barisData = (nama) => P.sheet(nama).getDataRange().getValues().slice(1).filter((r) => r.some((v) => v !== ''));
const kolom = (nama, kol) => P.sheet(nama).getRange(1, 1, 1, P.sheet(nama).getLastColumn()).getValues()[0].indexOf(kol);
const itemById = (id) => { const r = barisData('Item').find((x) => x[0] === id); return r; };
const stokItem = (id) => itemById(id)[kolom('Item', 'Stok')];

let pinAdmin;
let token;
let tokenKasir;

uji('Setup Awal di Spreadsheet kosong membuat semua sheet + admin', () => {
  const h = P.jalankan('denganKunci_(jalankanSetup_)');
  pastikan(h.admin && /^\d{6}$/.test(h.admin.pin), 'PIN admin 6 digit');
  pinAdmin = h.admin.pin;
  ['Item', 'Resep', 'Transaksi', 'Detail', 'Stok_Log', 'Harga_Log', 'Pengguna', 'Pengaturan'].forEach((n) => pastikan(P.sheet(n), 'sheet ' + n));
  pastikan(!P.sheet('Sheet1'), 'Sheet1 kosong dihapus');
  sama(barisData('Pengguna').length, 1);
});

uji('Setup Awal aman dijalankan ulang (idempotent)', () => {
  const jumlahAtur = barisData('Pengaturan').length;
  const h = P.jalankan('denganKunci_(jalankanSetup_)');
  sama(h.admin, null, 'tidak ada admin baru');
  sama(barisData('Pengguna').length, 1);
  sama(barisData('Pengaturan').length, jumlahAtur);
});

uji('Setup Awal menambah kolom yang hilang (migrasi)', () => {
  const sh = P.sheet('Transaksi');
  const i = kolom('Transaksi', 'Pajak');
  sh.getRange(1, i + 1).setValue('');
  P.jalankan('denganKunci_(jalankanSetup_)');
  pastikan(kolom('Transaksi', 'Pajak') !== -1, 'kolom Pajak kembali');
});

uji('setupAwal / fungsi privat tidak bisa dipanggil dari Web App', () => {
  let ditolak = false;
  try { api('setupAwal'); } catch (e) { ditolak = true; }
  pastikan(ditolak, 'setupAwal harus ditolak');
  let ditolak2 = false;
  try { api('jalankanSetup_'); } catch (e) { ditolak2 = true; }
  pastikan(ditolak2, 'fungsi privat harus ditolak');
});

uji('Login admin -> wajib ganti PIN sebelum memakai aplikasi', () => {
  galat(api('login', 'admin', '0000'), 'VALIDASI');
  const d = ok(api('login', 'ADMIN', pinAdmin), 'login');
  sama(d.wajibGantiPin, true);
  token = d.token;
  galat(api('muatAwal', token), 'WAJIB_GANTI_PIN');
  galat(api('gantiPin', token, pinAdmin, '123456'), 'VALIDASI'); // PIN lemah
  galat(api('gantiPin', token, '999999', '481937'), 'VALIDASI'); // PIN lama salah
  ok(api('gantiPin', token, pinAdmin, '481937'));
  ok(api('muatAwal', token));
  pastikan(!JSON.stringify(barisData('Pengguna')).includes('481937'), 'PIN tidak disimpan polos');
});

uji('Admin wajib PIN 6 digit; Admin lama ber-PIN 4 digit dipaksa ganti saat login', () => {
  galat(api('gantiPin', token, '481937', '2580'), 'VALIDASI'); // Admin tidak boleh 4 digit
  // Simulasi Admin dari versi lama yang PIN-nya 4 digit: tulis salt + hash langsung ke sheet.
  const sh = P.sheet('Pengguna');
  const baris = barisData('Pengguna').findIndex((r) => r[kolom('Pengguna', 'Username')] === 'admin') + 2;
  sh.getRange(baris, kolom('Pengguna', 'Salt') + 1).setValue('salt-uji');
  sh.getRange(baris, kolom('Pengguna', 'PIN Hash') + 1).setValue(P.jalankan("hashPin_('salt-uji', '2580')"));
  P.jalankan("naikkanVersi_('user')");
  const d = ok(api('login', 'admin', '2580'));
  sama(d.wajibGantiPin, true, 'wajib ganti');
  galat(api('muatAwal', d.token), 'WAJIB_GANTI_PIN');
  sama(barisData('Pengguna')[baris - 2][kolom('Pengguna', 'Ganti PIN')], 'Ya', 'tercatat di sheet');
  galat(api('gantiPin', d.token, '2580', '1357'), 'VALIDASI');
  ok(api('gantiPin', d.token, '2580', '481937'));
  ok(api('muatAwal', d.token));
});

uji('Token palsu / kosong ditolak dengan SESI_HABIS', () => {
  galat(api('muatAwal', 'bukan-token'), 'SESI_HABIS');
  galat(api('muatAwal', '00000000-0000-0000-0000-000000000000'), 'SESI_HABIS');
});

uji('Sesi tetap berlaku walau cache Apps Script dikosongkan; logout menghapus sesi', () => {
  P.cache._map.clear(); // Google boleh membuang cache kapan saja
  ok(api('muatAwal', token), 'sesi tidak hilang bersama cache');
  const l = ok(api('login', 'admin', '481937'));
  ok(api('logout', l.token));
  galat(api('muatAwal', l.token), 'SESI_HABIS');
  // Sesi kedaluwarsa dibuang saat ada login baru.
  P.props.set('SESI_00000000-0000-0000-0000-00000000dead', JSON.stringify({ u: 'admin', r: 'Admin', exp: Date.now() - 1 }));
  ok(api('logout', ok(api('login', 'admin', '481937')).token));
  pastikan(!P.props.has('SESI_00000000-0000-0000-0000-00000000dead'), 'sesi basi dibersihkan');
});

uji('5x PIN salah -> terkunci, walau PIN benar', () => {
  for (let i = 0; i < 5; i++) galat(api('login', 'admin', '1111'), 'VALIDASI');
  galat(api('login', 'admin', '481937'), 'TERKUNCI');
  P.cache.remove('gagal:admin'); // simulasi 10 menit berlalu
  ok(api('login', 'admin', '481937'));
});

const kat = P.jalankan('katalogContoh_()');
uji('Contoh Data mengisi item + resep (katalog lengkap, barcode EAN-13 valid)', () => {
  const n = P.jalankan('denganKunci_(isiContohData_)');
  sama(n, kat.item.length);
  sama(barisData('Resep').length, kat.resep.length, 'semua resep');
  const d = ok(api('muatAwal', token));
  pastikan(d.items.every((i) => i.tipe !== 'Bahan'), 'bahan tidak tampil di kasir');
  pastikan(d.items.find((i) => i.nama === 'Kopi Susu').hargaBeli === 150 * 15 + 40 * 30, 'HPP kopi susu');
  pastikan(d.items.find((i) => i.nama === 'Es Kopi Susu Gula Aren').hargaBeli === 18 * 150 + 120 * 18 + 25 * 50 + 4 * 200, 'HPP es kopi gula aren');
  const kode = barisData('Item').filter((r) => r[kolom('Item', 'Tipe')] === 'Barang').map((r) => String(r[kolom('Item', 'Kode')]));
  pastikan(kode.every((k) => /^200\d{10}$/.test(k) && P.jalankan("ean13_('" + k.slice(0, 12) + "')") === k), 'barcode valid');
  sama(new Set(kode).size, kode.length, 'barcode unik');
  pastikan(ok(api('listStokMenipis', token)).length >= 2, 'ada contoh stok menipis');
});

uji('Contoh Data aman dijalankan ulang (hanya menambah yang belum ada)', () => {
  let pesan = '';
  try { P.jalankan('denganKunci_(isiContohData_)'); } catch (e) { pesan = e.message; }
  pastikan(/sudah ada/.test(pesan), 'harus menolak: ' + pesan);
  sama(barisData('Item').length, kat.item.length, 'tidak ada duplikat');
});

uji('Jual 1 Barang: stok berkurang + Stok_Log Jual', () => {
  const sebelum = stokItem('ITM-0001');
  const nota = ok(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0001', qty: 1 }], metode: 'Tunai', bayar: 20000 }));
  sama(stokItem('ITM-0001'), sebelum - 1);
  sama([nota.total, nota.kembalian], [17000, 3000]);
  const log = barisData('Stok_Log').filter((r) => r[kolom('Stok_Log', 'Ref')] === nota.noNota);
  sama(log.length, 1);
  sama([log[0][kolom('Stok_Log', 'Jenis')], log[0][kolom('Stok_Log', 'Qty')]], ['Jual', -1]);
  sama(nota.stokBaru['ITM-0001'], sebelum - 1);
});

uji('Jual Menu ber-resep: stok tiap bahan berkurang sesuai resep x qty', () => {
  const kopi = stokItem('ITM-0006');
  const susu = stokItem('ITM-0008');
  const gula = stokItem('ITM-0007');
  // 2 Kopi Susu + 1 Kopi Hitam: kopi 3x15, susu 2x30, gula 1x15
  ok(api('buatTransaksi', token, {
    items: [{ idItem: 'ITM-0012', qty: 2 }, { idItem: 'ITM-0011', qty: 1 }], metode: 'QRIS', referensi: 'QR-1',
  }));
  sama([stokItem('ITM-0006'), stokItem('ITM-0008'), stokItem('ITM-0007')], [kopi - 45, susu - 60, gula - 15]);
  sama(stokItem('ITM-0012'), 0, 'stok menu tidak dipakai');
});

uji('Menu tanpa resep / tidak dilacak tetap bisa dijual tanpa potong stok', () => {
  const log = barisData('Stok_Log').length;
  ok(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0014', qty: 3 }], metode: 'Tunai', bayar: 45000 }));
  sama(barisData('Stok_Log').length, log);
});

uji('Penjualan melebihi stok ditolak dengan nama item', () => {
  const res = galat(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0005', qty: 999 }], metode: 'Tunai', bayar: 1e9 }), 'STOK_KURANG');
  pastikan(res.pesan.includes('Telur Ayam'), res.pesan);
  const res2 = galat(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0013', qty: 60 }], metode: 'QRIS' }), 'STOK_KURANG');
  pastikan(res2.pesan.includes('Teh Celup'), res2.pesan);
});

uji('Transaksi beruntun: nomor nota berbeda & berurutan', () => {
  const a = ok(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'Transfer' }));
  const b = ok(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'Transfer' }));
  pastikan(a.noNota !== b.noNota, 'nota harus beda');
  sama(Number(b.noNota.slice(-4)), Number(a.noNota.slice(-4)) + 1);
  pastikan(/^INV-\d{6}-\d{4}$/.test(a.noNota), a.noNota);
});

uji('Harga dari klien diabaikan; diskon & pajak dihitung server', () => {
  P.jalankan("tulisSel_(bacaTabel_('Pengaturan'), bacaTabel_('Pengaturan').baris.findIndex(r => r[0] === 'PAJAK_PERSEN'), 'Nilai', 10); naikkanVersi_('atur')");
  const n = ok(api('buatTransaksi', token, {
    items: [{ idItem: 'ITM-0004', qty: 2, harga: 1 }], diskon: { jenis: 'persen', nilai: 50 }, metode: 'Tunai', bayar: 10000,
  }));
  // 2 x 4000 = 8000, diskon 4000, pajak 400, total 4400
  sama([n.subtotal, n.diskon, n.pajak, n.total, n.kembalian], [8000, 4000, 400, 4400, 5600]);
  const trx = barisData('Transaksi').find((r) => r[0] === n.noNota);
  sama(trx[kolom('Transaksi', 'Pajak')], 400);
});

uji('Bayar tunai kurang ditolak, tanpa efek samping', () => {
  const trx = barisData('Transaksi').length;
  const stok = stokItem('ITM-0002');
  galat(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0002', qty: 1 }], metode: 'Tunai', bayar: 100 }), 'VALIDASI');
  sama([barisData('Transaksi').length, stokItem('ITM-0002')], [trx, stok]);
});

uji('getNota: cetak ulang tanpa Date, isi lengkap', () => {
  const noNota = barisData('Transaksi')[0][0];
  const n = ok(api('getNota', token, noNota.toLowerCase()));
  sama(n.noNota, noNota);
  pastikan(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(n.tanggal), 'tanggal string: ' + n.tanggal);
  sama(n.items.length, 1);
  galat(api('getNota', token, 'INV-000000-9999'), 'TIDAK_ADA');
});

uji('Item baru: kode berawalan 0 & teks "=..." disimpan apa adanya sebagai teks', () => {
  const it = ok(api('simpanItem', token, { nama: '=IMPORTXML("http://x","//a")', tipe: 'Barang', kode: '00123', hargaJual: 5000, hargaBeli: 3000, stokAwal: 10, lacak: true }));
  const r = itemById(it.id);
  sama(r[kolom('Item', 'Kode')], '00123');
  sama(r[kolom('Item', 'Nama')], '=IMPORTXML("http://x","//a")');
  sama(it.id, 'ITM-' + String(kat.item.length + 1).padStart(4, '0'), 'ID berikutnya setelah katalog');
  galat(api('simpanItem', token, { nama: 'Lain', tipe: 'Barang', kode: '00123', hargaJual: 1 }), 'VALIDASI'); // kode kembar
  const logStok = barisData('Stok_Log').filter((x) => x[1] === it.id);
  sama(logStok.length, 1, 'stok awal tercatat');
});

uji('Ubah harga beli bahan -> Harga_Log + HPP menu ikut berubah', () => {
  const d = ok(api('listItem', token, { q: 'kopi bubuk' }));
  const kopi = d[0];
  const logSebelum = barisData('Harga_Log').length;
  ok(api('simpanItem', token, Object.assign({}, kopi, { hargaBeli: 200 })));
  const menu = ok(api('listItem', token, { q: 'kopi susu' }))[0];
  sama(menu.hargaBeli, 200 * 15 + 40 * 30);
  // 1 log bahan + 1 log per menu yang memakai Kopi Bubuk (dihitung dari katalog, bukan angka tetap)
  const menuKopi = new Set(kat.resep.filter((r) => r[1] === 'Kopi Bubuk').map((r) => r[0])).size;
  sama(barisData('Harga_Log').length - logSebelum, 1 + menuKopi);
});

uji('Simpan resep memvalidasi & memperbarui HPP', () => {
  galat(api('simpanResep', token, 'ITM-0013', [{ idBahan: 'ITM-0012', qty: 1 }]), 'VALIDASI');
  const r = ok(api('simpanResep', token, 'ITM-0013', [{ idBahan: 'ITM-0009', qty: 2 }, { idBahan: 'ITM-0007', qty: 25 }]));
  sama(r.hpp, 2 * 400 + 25 * 15);
  sama(barisData('Resep').filter((x) => x[0] === 'ITM-0013').length, 2);
  sama(barisData('Resep').length, kat.resep.length - 1, 'Es Teh: 3 bahan diganti 2');
});

uji('Nonaktifkan item: hilang dari kasir, penjualan ditolak', () => {
  ok(api('setAktifItem', token, 'ITM-0004', false));
  const d = ok(api('muatAwal', token));
  pastikan(!d.items.some((i) => i.id === 'ITM-0004'), 'tidak tampil');
  galat(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0004', qty: 1 }], metode: 'QRIS' }), 'VALIDASI');
  ok(api('setAktifItem', token, 'ITM-0004', true));
});

uji('Role Kasir: boleh jual & lihat nota, tidak boleh ubah item/resep, tanpa harga beli', () => {
  P.jalankan(`(function(){ const t = bacaTabel_('Pengguna'); const s = Utilities.getUuid();
    tambahObjek_(t, [{ Username: 'budi', Nama: 'Budi', 'PIN Hash': hashPin_(s, '2468'), Salt: s, Role: 'Kasir', Aktif: 'Ya', 'Ganti PIN': 'Tidak' }]);
    naikkanVersi_('user'); })()`);
  tokenKasir = ok(api('login', 'budi', '2468')).token;
  const d = ok(api('muatAwal', tokenKasir));
  pastikan(d.items.every((i) => i.hargaBeli === undefined && i.margin === undefined), 'harga beli disembunyikan');
  const n = ok(api('buatTransaksi', tokenKasir, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'Tunai', bayar: 5000 }));
  const trx = barisData('Transaksi').find((r) => r[0] === n.noNota);
  sama(trx[kolom('Transaksi', 'Kasir')], 'budi', 'kasir dari sesi');
  sama(n.kasir, 'Budi');
  galat(api('simpanItem', tokenKasir, { nama: 'X', tipe: 'Barang', hargaJual: 1 }), 'AKSES_DITOLAK');
  galat(api('simpanResep', tokenKasir, 'ITM-0011', []), 'AKSES_DITOLAK');
  galat(api('getResep', tokenKasir, 'ITM-0011'), 'AKSES_DITOLAK');
  galat(api('setAktifItem', tokenKasir, 'ITM-0001', false), 'AKSES_DITOLAK');
  ok(api('getNota', tokenKasir, n.noNota));
});

uji('Kasir dinonaktifkan -> sesinya langsung berakhir', () => {
  P.jalankan(`(function(){ const t = bacaTabel_('Pengguna'); const i = t.baris.findIndex(r => r[0] === 'budi');
    tulisSel_(t, i, 'Aktif', 'Tidak'); naikkanVersi_('user'); })()`);
  galat(api('muatAwal', tokenKasir), 'SESI_HABIS');
});

uji('Cache item diperbarui setelah transaksi', () => {
  const sebelum = ok(api('muatAwal', token)).items.find((i) => i.id === 'ITM-0002').stok;
  ok(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0002', qty: 2 }], metode: 'QRIS' }));
  const sesudah = ok(api('muatAwal', token)).items.find((i) => i.id === 'ITM-0002').stok;
  sama(sesudah, sebelum - 2);
});

uji('Transaksi saat kunci dipegang proses lain -> SIBUK', () => {
  P.jalankan('LockService.getScriptLock().tryLock(0)');
  galat(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'QRIS' }), 'SIBUK');
  P.jalankan('LockService.getScriptLock().releaseLock()');
});

// ======================= FASE 2 =======================
let tokenSiti;
const hariIni = () => P.jalankan("Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd')");
const logStok = (id, jenis) => barisData('Stok_Log').filter((r) => r[kolom('Stok_Log', 'ID Item')] === id && (!jenis || r[kolom('Stok_Log', 'Jenis')] === jenis));
const hargaBeli = (id) => itemById(id)[kolom('Item', 'Harga Beli')];

uji('[F2] Kelola pengguna: buat kasir -> PIN sementara -> wajib ganti PIN', () => {
  const r = ok(api('simpanPengguna', token, { baru: true, username: 'Siti', nama: 'Siti Aminah', role: 'Kasir' }));
  pastikan(/^\d{6}$/.test(r.pinSementara), 'PIN sementara 6 digit');
  sama(r.pengguna.username, 'siti');
  galat(api('simpanPengguna', token, { baru: true, username: 'siti', nama: 'Lain', role: 'Kasir' }), 'VALIDASI');
  const d = ok(api('login', 'siti', r.pinSementara));
  sama(d.wajibGantiPin, true);
  ok(api('gantiPin', d.token, r.pinSementara, '395172'));
  tokenSiti = d.token;
  const daftar = ok(api('listPengguna', token));
  pastikan(daftar.some((p) => p.username === 'siti') && !JSON.stringify(daftar).match(/hash|salt/i), 'tanpa hash/salt');
  galat(api('listPengguna', tokenSiti), 'AKSES_DITOLAK');
});

uji('[F2] Reset PIN, pengaman akun sendiri & minimal satu Admin aktif', () => {
  const r = ok(api('simpanPengguna', token, { username: 'siti', nama: 'Siti Aminah', role: 'Kasir', aktif: true, resetPin: true }));
  pastikan(/^\d{6}$/.test(r.pinSementara), 'PIN baru');
  galat(api('login', 'siti', '395172'), 'VALIDASI'); // PIN lama tidak berlaku lagi
  galat(api('simpanPengguna', token, { username: 'admin', nama: 'Administrator', role: 'Kasir' }), 'VALIDASI');
  galat(api('simpanPengguna', token, { username: 'admin', nama: 'Administrator', role: 'Admin', aktif: false }), 'VALIDASI');
  const r2 = ok(api('simpanPengguna', token, { username: 'siti', nama: 'Siti A.', role: 'Kasir', aktif: true }));
  sama(r2.pinSementara, null, 'ubah nama tidak mereset PIN');
  const s = ok(api('login', 'siti', r.pinSementara));
  ok(api('gantiPin', s.token, r.pinSementara, '395172'));
  tokenSiti = s.token;
});

uji('[F2] Stok masuk: stok bertambah, log Masuk, harga beli baru -> Harga_Log + HPP menu', () => {
  const stok = stokItem('ITM-0006');
  const hppKopiHitam = hargaBeli('ITM-0011');
  const r = ok(api('stokMasuk', token, { idItem: 'ITM-0006', qty: 500, hargaBeli: 180, ref: 'FAK-01', ket: 'Toko grosir' }));
  sama(r.stok, stok + 500);
  sama(stokItem('ITM-0006'), stok + 500);
  const log = logStok('ITM-0006', 'Masuk').pop();
  sama([log[kolom('Stok_Log', 'Qty')], log[kolom('Stok_Log', 'Ref')]], [500, 'FAK-01']);
  sama(hargaBeli('ITM-0006'), 180);
  pastikan(hargaBeli('ITM-0011') === hppKopiHitam + (180 - 200) * 15, 'HPP kopi hitam ikut turun');
  pastikan(r.hppMenuBerubah >= 2, 'menu terdampak dilaporkan');
  const s2 = stokItem('ITM-0001');
  ok(api('stokMasuk', token, { idItem: 'ITM-0001', qty: 1 }));
  sama(hargaBeli('ITM-0001'), 14500, 'tanpa harga -> harga tetap');
  sama(stokItem('ITM-0001'), s2 + 1);
});

uji('[F2] Stok masuk ditolak: Menu, qty 0, dan Kasir', () => {
  galat(api('stokMasuk', token, { idItem: 'ITM-0011', qty: 1 }), 'VALIDASI');
  galat(api('stokMasuk', token, { idItem: 'ITM-0001', qty: 0 }), 'VALIDASI');
  galat(api('stokMasuk', tokenSiti, { idItem: 'ITM-0001', qty: 1 }), 'AKSES_DITOLAK');
});

uji('[F2] Opname: selisih tercatat, stok = fisik, selisih 0 tidak dicatat', () => {
  const stokMinyak = stokItem('ITM-0002');
  const logSebelum = logStok('ITM-0002').length;
  const h = ok(api('opname', token, [{ idItem: 'ITM-0001', stokFisik: 3 }, { idItem: 'ITM-0002', stokFisik: stokMinyak }], 'Hitung bulanan'));
  sama(stokItem('ITM-0001'), 3);
  sama(h.find((x) => x.idItem === 'ITM-0002').selisih, 0);
  sama(logStok('ITM-0002').length, logSebelum, 'selisih 0 tanpa log');
  const log = logStok('ITM-0001', 'Opname').pop();
  sama(log[kolom('Stok_Log', 'Stok Sesudah')], 3);
  pastikan(String(log[kolom('Stok_Log', 'Keterangan')]).includes('Hitung bulanan'), 'keterangan');
  galat(api('opname', tokenSiti, [{ idItem: 'ITM-0001', stokFisik: 1 }], ''), 'AKSES_DITOLAK');
});

uji('[F2] Stok menipis & badge jumlah (Admin saja)', () => {
  const d = ok(api('listStokMenipis', token));
  pastikan(d.some((i) => i.id === 'ITM-0001'), 'Gula (3 <= min 5) menipis');
  pastikan(d.every((i) => i.menipis), 'semua menipis');
  pastikan(ok(api('muatAwal', token)).jumlahMenipis >= 1, 'badge admin');
  sama(ok(api('muatAwal', tokenSiti)).jumlahMenipis, 0, 'kasir tanpa badge');
});

uji('[F2] Riwayat stok: filter jenis/item/tanggal, tanggal berupa teks', () => {
  const r = ok(api('listStokLog', token, { jenis: 'Opname' }));
  pastikan(r.baris.length >= 1 && r.baris.every((b) => b.jenis === 'Opname'), 'hanya opname');
  pastikan(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.baris[0].tanggal), 'tanggal teks');
  const semua = ok(api('listStokLog', token, { idItem: 'ITM-0006' }));
  pastikan(semua.baris.every((b) => b.idItem === 'ITM-0006') && semua.baris[0].jenis === 'Masuk', 'terbaru dulu');
  sama(ok(api('listStokLog', token, { dari: '2020-01-01', sampai: '2020-01-31' })).baris.length, 0);
  galat(api('listStokLog', token, { jenis: 'Hilang' }), 'VALIDASI');
});

uji('[F2] Riwayat harga per item, terbaru dulu', () => {
  const r = ok(api('riwayatHarga', token, 'ITM-0006'));
  sama([r[0].hargaBeliLama, r[0].hargaBeliBaru], [200, 180]);
  sama(r.length, 2, 'ubah harga (Fase 1) + stok masuk; contoh data tidak mencatat harga awal');
  galat(api('riwayatHarga', tokenSiti, 'ITM-0006'), 'AKSES_DITOLAK');
});

let notaVoid;
uji('[F2] Void: stok bahan kembali persis walau resep sudah berubah', () => {
  const kopi = stokItem('ITM-0006');
  const susu = stokItem('ITM-0008');
  const n = ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0012', qty: 2 }, { idItem: 'ITM-0001', qty: 1 }], metode: 'Tunai', bayar: 100000 }));
  notaVoid = n.noNota;
  const gula = stokItem('ITM-0001');
  // Resep diubah setelah transaksi: void harus tetap mengembalikan 30 g kopi & 60 g susu.
  ok(api('simpanResep', token, 'ITM-0012', [{ idBahan: 'ITM-0006', qty: 99 }]));
  galat(api('voidTransaksi', tokenSiti, notaVoid, 'salah input'), 'AKSES_DITOLAK');
  galat(api('voidTransaksi', token, notaVoid, ''), 'VALIDASI');
  const v = ok(api('voidTransaksi', token, notaVoid, 'Pelanggan batal'));
  sama(v.status, 'Batal');
  sama([stokItem('ITM-0006'), stokItem('ITM-0008'), stokItem('ITM-0001')], [kopi, susu, gula + 1]);
  sama(logStok('ITM-0006', 'Void').length, 1);
  const trx = barisData('Transaksi').find((r) => r[0] === notaVoid);
  sama(trx[kolom('Transaksi', 'Status')], 'Batal');
  pastikan(String(trx[kolom('Transaksi', 'Catatan')]).includes('Pelanggan batal'), 'alasan tercatat');
  sama(barisData('Detail').filter((r) => r[0] === notaVoid).length, 2, 'detail tidak dihapus');
  galat(api('voidTransaksi', token, notaVoid, 'lagi'), 'VALIDASI');
  ok(api('simpanResep', token, 'ITM-0012', [{ idBahan: 'ITM-0006', qty: 15 }, { idBahan: 'ITM-0008', qty: 30 }]));
});

uji('[F2] Daftar transaksi: Kasir hanya miliknya hari ini, Admin semua + ringkasan', () => {
  const k = ok(api('listTransaksi', tokenSiti, { kasir: 'admin', dari: '2020-01-01' }));
  pastikan(k.baris.length >= 1 && k.baris.every((b) => b.kasir === 'Siti A.'), 'kasir: hanya miliknya');
  sama(k.rentang, { dari: hariIni(), sampai: hariIni() });
  const a = ok(api('listTransaksi', token, {}));
  pastikan(a.baris.length > k.baris.length, 'admin melihat semua');
  pastikan(a.ringkas.batal >= 1, 'nota batal terhitung');
  const lunas = barisData('Transaksi').filter((r) => r[kolom('Transaksi', 'Status')] === 'Lunas')
    .reduce((s, r) => s + r[kolom('Transaksi', 'Total')], 0);
  sama(a.ringkas.total, lunas, 'total tidak termasuk batal');
  const b = ok(api('listTransaksi', token, { status: 'Batal' }));
  pastikan(b.baris.every((x) => x.status === 'Batal') && b.baris.some((x) => x.noNota === notaVoid), 'filter status');
  sama(ok(api('listTransaksi', token, { q: notaVoid.slice(-4) })).baris.every((x) => x.noNota.endsWith(notaVoid.slice(-4))), true);
});

uji('[F2] Simpan pengaturan: validasi, nilai baru langsung dipakai (prefix nota, nama)', () => {
  const dasar = ok(api('getPengaturan', token));
  galat(api('simpanPengaturan', tokenSiti, dasar), 'AKSES_DITOLAK');
  galat(api('simpanPengaturan', token, Object.assign({}, dasar, { prefixNota: 'A B' })), 'VALIDASI');
  const baru = ok(api('simpanPengaturan', token, Object.assign({}, dasar, {
    nama: '=Warung Sri', prefixNota: 'tko', pajakPersen: 0, mode: 'Retail', lebarStruk: 80,
  })));
  sama([baru.nama, baru.prefixNota, baru.mode, baru.lebarStruk], ['=Warung Sri', 'TKO', 'Retail', 80]);
  const n = ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'QRIS' }));
  pastikan(n.noNota.startsWith('TKO-'), n.noNota);
  sama(n.toko.nama, '=Warung Sri');
  sama(ok(api('muatAwal', tokenSiti)).toko.mode, 'Retail');
  sama(barisData('Pengaturan').filter((r) => r[0] === 'NAMA_USAHA').length, 1, 'tidak menggandakan kunci');
  // Kembalikan ke Campuran agar skenario berikutnya (yang membuat Menu/Bahan) tidak terkena batas mode Retail.
  ok(api('simpanPengaturan', token, Object.assign({}, dasar, { nama: baru.nama, prefixNota: 'tko', lebarStruk: 80, mode: 'Campuran' })));
});

// ======================= FASE 3 =======================
/** Hitung ulang angka laporan hari ini langsung dari isi sheet (independen dari Laporan.js). */
function hitungManual() {
  const k = (n) => kolom('Transaksi', n);
  const trx = barisData('Transaksi');
  const lunas = trx.filter((r) => r[k('Status')] !== 'Batal');
  const nota = new Set(lunas.map((r) => r[0]));
  const det = barisData('Detail').filter((r) => nota.has(r[0]));
  const kd = (n) => kolom('Detail', n);
  const hpp = det.reduce((s, r) => s + Math.round(r[kd('HPP Satuan')] * r[kd('Qty')]), 0);
  const bersih = lunas.reduce((s, r) => s + r[k('Subtotal')] - r[k('Diskon')], 0);
  const perItem = {};
  det.forEach((r) => { perItem[r[kd('ID Item')]] = (perItem[r[kd('ID Item')]] || 0) + r[kd('Qty')]; });
  return {
    jumlah: lunas.length,
    omzet: lunas.reduce((s, r) => s + r[k('Total')], 0),
    labaKotor: bersih - hpp,
    batal: trx.length - lunas.length,
    perItem,
  };
}

uji('[F3] Laporan hari ini cocok dengan hitungan manual dari sheet', () => {
  const m = hitungManual();
  const r = ok(api('laporanRingkas', token, {}));
  sama([r.jumlah, r.omzet, r.labaKotor, r.batal.jumlah], [m.jumlah, m.omzet, m.labaKotor, m.batal]);
  sama(r.perHari.length, 1);
  sama(r.perHari[0].omzet, m.omzet);
  sama(r.perMetode.reduce((s, x) => s + x.total, 0), m.omzet, 'per metode = total');
  sama(r.perKasir.reduce((s, x) => s + x.jumlah, 0), m.jumlah, 'per kasir = jumlah');
  sama(r.perJam.reduce((s, x) => s + x.jumlah, 0), m.jumlah, 'per jam = jumlah');
  pastikan(r.perKasir.every((x) => x.nama), 'nama kasir terisi');
  const teratas = r.terlaris[0];
  sama(teratas.qty, Math.max(...Object.values(m.perItem)), 'terlaris = qty terbanyak');
  pastikan(r.terlaris.length <= 10, 'dibatasi 10');
});

uji('[F3] Laporan terlaris, rentang kosong, dan validasi rentang', () => {
  const t = ok(api('laporanTerlaris', token, { limit: 3 }));
  pastikan(t.length === 3 && t[0].qty >= t[1].qty && t[1].qty >= t[2].qty, 'urut qty menurun');
  const kosong = ok(api('laporanRingkas', token, { dari: '2020-01-01', sampai: '2020-01-31' }));
  sama([kosong.jumlah, kosong.perHari.length, kosong.margin], [0, 31, null]);
  galat(api('laporanRingkas', token, { dari: '2020-01-01', sampai: '2026-01-01' }), 'VALIDASI');
  galat(api('laporanRingkas', token, { dari: '2026-13-01' }), 'VALIDASI');
});

uji('[F3] Dashboard: hari ini, 7 hari, menipis, transaksi terakhir', () => {
  const m = hitungManual();
  const d = ok(api('dashboard', token));
  sama([d.hariIni.jumlah, d.hariIni.omzet, d.hariIni.labaKotor], [m.jumlah, m.omzet, m.labaKotor]);
  sama(d.kemarin.jumlah, 0);
  sama(d.tujuhHari.length, 7);
  sama(d.tujuhHari[6].tanggal, hariIni());
  sama(d.menipis.jumlah, ok(api('listStokMenipis', token)).length);
  sama(d.terakhir.length, 5);
  sama(d.terakhir[0].noNota, barisData('Transaksi').pop()[0], 'terbaru dulu');
  pastikan(d.terlaris.length <= 5, 'top 5');
});

uji('[F3] Ekspor laporan ke sheet baru (nama unik), isi cocok', () => {
  const m = hitungManual();
  const a = ok(api('eksporLaporan', token, {}));
  const b = ok(api('eksporLaporan', token, {}));
  pastikan(a.nama.startsWith('Lap ') && b.nama === a.nama + ' (2)', a.nama + ' / ' + b.nama);
  pastikan(/#gid=\d+$/.test(a.url), a.url);
  const isi = P.sheet(a.nama).getDataRange().getValues();
  const cari = (label) => isi.find((r) => r[0] === label);
  sama(cari('Laba kotor')[1], m.labaKotor);
  sama(cari('Jumlah transaksi')[1], m.jumlah);
  pastikan(typeof isi.find((r) => r[0] === 'Tanggal')[0] === 'string', 'header tabel');
  pastikan(typeof isi[isi.findIndex((r) => r[0] === 'Tanggal') + 1][0] === 'string', 'tanggal tetap teks');
  // Sheet laporan tidak mengganggu pembacaan tabel aplikasi.
  ok(api('muatAwal', token));
});

uji('[F3] Data multi-hari: rentang terpotong tepat, detail nota lintas blok baca', () => {
  const Q = buatProyek({ diam: true });
  Q.jalankan('denganKunci_(jalankanSetup_)');
  // 10 hari x 3 transaksi, kronologis, masing-masing 2 baris detail. Blok baca dikecilkan agar
  // kelompok detail satu nota terbelah di batas blok.
  Q.jalankan(`(function () {
    const trx = [], det = [];
    for (let d = 0; d < 10; d++) for (let n = 1; n <= 3; n++) {
      const tgl = new Date(Date.UTC(2026, 8, 10 + d, 3 + n, 0, 0)); // 10..19 Sep, jam WIB 10-12
      const no = 'INV-2609' + String(10 + d) + '-000' + n;
      trx.push({ 'No Nota': no, Tanggal: tgl, Kasir: 'admin', Subtotal: 3000, Diskon: 0, Pajak: 0, Total: 3000,
        Metode: 'Tunai', Status: n === 3 && d === 5 ? 'Batal' : 'Lunas', Bayar: 3000, Kembalian: 0 });
      det.push({ 'No Nota': no, 'ID Item': 'X1', Nama: 'A', Qty: 1, Harga: 1000, Subtotal: 1000, 'HPP Satuan': 400 });
      det.push({ 'No Nota': no, 'ID Item': 'X2', Nama: 'B', Qty: 2, Harga: 1000, Subtotal: 2000, 'HPP Satuan': 500 });
    }
    tambahObjek_(bacaHeader_('Transaksi'), trx);
    tambahObjek_(bacaHeader_('Detail'), det);
    const asli = telusuriMundur_;
    telusuriMundur_ = function (nama, fn) { return asli(nama, fn, 7); };
  })()`);
  const r = Q.jalankan(`ringkasPenjualan_.apply(null, (function () {
    const rg = { dari: '2026-09-14', sampai: '2026-09-16' };
    const d = kumpulkanPenjualan_(rg, 'Asia/Jakarta');
    return [d.trx, d.detail, rg];
  })())`);
  // 14–16 Sep = 9 transaksi, 1 batal (15 Sep #3) -> 8 lunas; laba per nota = 3000 − (400 + 1000) = 1600
  sama([r.jumlah, r.batal.jumlah, r.omzet, r.labaKotor], [8, 1, 24000, 12800]);
  sama(r.perHari.map((h) => h.jumlah), [3, 2, 3]);
  sama(r.terlaris.map((t) => [t.idItem, t.qty]), [['X2', 16], ['X1', 8]]);
});

uji('[F3] Semua laporan khusus Admin', () => {
  ['laporanRingkas', 'laporanTerlaris', 'dashboard', 'eksporLaporan'].forEach((f) => galat(api(f, tokenSiti, {}), 'AKSES_DITOLAK'));
});

// ======================= FASE 4: KAS & SHIFT =======================
let idShiftSiti;
uji('[F4] Tanpa shift: kasir tidak bisa catat kas; Admin boleh catat kas toko', () => {
  sama(ok(api('infoShift', tokenSiti)).shift, null);
  galat(api('catatKas', tokenSiti, { jenis: 'Keluar', kategori: 'Operasional', jumlah: 1000 }), 'SHIFT_TUTUP');
  const k = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Operasional', jumlah: 25000, keterangan: 'listrik' }));
  pastikan(/^KAS-\d{6}-\d{4}$/.test(k.id) && k.shift === '', JSON.stringify(k));
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Lainnya', jumlah: 1000 }), 'VALIDASI'); // "Lainnya" wajib keterangan
});

uji('[F4] Buka shift, jual, catat kas -> rekap berjalan tepat', () => {
  const s = ok(api('bukaShift', tokenSiti, { modalAwal: 200000 }));
  idShiftSiti = s.id;
  pastikan(/^SFT-\d{6}-\d{4}$/.test(s.id) && s.status === 'Buka', JSON.stringify(s));
  galat(api('bukaShift', tokenSiti, { modalAwal: 0 }), 'VALIDASI'); // dua shift terbuka tidak boleh
  const t1 = ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0003', qty: 2 }], metode: 'Tunai', bayar: 10000 }));
  const t2 = ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0004', qty: 1 }], metode: 'QRIS' }));
  const t3 = ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0004', qty: 3 }], metode: 'Tunai', bayar: 20000 }));
  ok(api('voidTransaksi', token, t3.noNota, 'uji void di shift'));
  ok(api('catatKas', tokenSiti, { jenis: 'Keluar', kategori: 'Operasional', jumlah: 15000, keterangan: 'es batu' }));
  ok(api('catatKas', tokenSiti, { jenis: 'Masuk', kategori: 'Pendapatan lain', jumlah: 5000, keterangan: 'parkir' }));
  const info = ok(api('infoShift', tokenSiti)).shift;
  sama([info.jumlahTrx, info.batal, info.penjualanTunai, info.penjualanNonTunai, info.kasMasuk, info.kasKeluar],
    [2, 1, t1.total, t2.total, 5000, 15000]);
  sama(info.kasSeharusnya, 200000 + t1.total + 5000 - 15000);
  sama(info.kasFisik, null, 'shift terbuka belum punya uang fisik');
});

uji('[F4] Tutup shift dengan hitung pecahan -> selisih & snapshot tersimpan', () => {
  const seharusnya = ok(api('infoShift', tokenSiti)).shift.kasSeharusnya;
  galat(api('tutupShift', tokenSiti, { pecahan: { 75000: 1 } }), 'VALIDASI');
  // Uang fisik kurang Rp 1.000 dari seharusnya.
  const kurang = seharusnya - 1000;
  const pecahan = { 100000: Math.floor(kurang / 100000) };
  let sisa = kurang - pecahan[100000] * 100000;
  [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100].forEach((p) => { pecahan[p] = Math.floor(sisa / p); sisa -= pecahan[p] * p; });
  const r = ok(api('tutupShift', tokenSiti, { pecahan, catatan: 'selesai' }));
  sama([r.status, r.kasFisik, r.selisih, r.kasSeharusnya], ['Tutup', kurang, -1000, seharusnya]);
  pastikan(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.tutup), 'waktu tutup teks');
  const row = barisData('Shift').find((x) => x[0] === idShiftSiti);
  sama([row[kolom('Shift', 'Status')], row[kolom('Shift', 'Selisih')]], ['Tutup', -1000]);
  galat(api('tutupShift', tokenSiti, { kasFisik: 0 }), 'TIDAK_ADA');
  sama(ok(api('infoShift', tokenSiti)).shift, null);
  // Snapshot: void nota dari shift ini SETELAH ditutup tidak mengubah rekap tersimpan.
  const notaShift = ok(api('listTransaksi', tokenSiti, {})).baris.find((b) => b.status === 'Lunas' && b.metode === 'Tunai');
  ok(api('voidTransaksi', token, notaShift.noNota, 'uji snapshot'));
  const g = ok(api('getShift', token, idShiftSiti));
  sama([g.kasSeharusnya, g.kasFisik, g.selisih], [seharusnya, kurang, -1000]);
});

uji('[F4] Wajib buka kasir: jual ditolak tanpa shift; Admin menutup shift kasir lain', () => {
  const atur = ok(api('getPengaturan', token));
  ok(api('simpanPengaturan', token, Object.assign({}, atur, { wajibBukaKasir: true })));
  galat(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'QRIS' }), 'SHIFT_TUTUP');
  const s = ok(api('bukaShift', tokenSiti, { modalAwal: 50000 }));
  ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0003', qty: 1 }], metode: 'QRIS' }));
  galat(api('getShift', tokenKasirLain(), s.id), 'AKSES_DITOLAK');
  const daftar = ok(api('listShift', token, {}));
  pastikan(daftar.baris.some((x) => x.id === s.id && x.status === 'Buka'), 'shift terbuka tampil untuk Admin');
  const r = ok(api('tutupShift', token, { idShift: s.id, kasFisik: 50000 }));
  sama([r.kasir, r.status, r.selisih], ['siti', 'Tutup', 0]);
  pastikan(r.catatan.includes('ditutup oleh admin'), r.catatan);
  ok(api('simpanPengaturan', token, Object.assign({}, atur, { wajibBukaKasir: false })));
  galat(api('listShift', tokenSiti, {}), 'AKSES_DITOLAK');
  galat(api('listKas', tokenSiti, {}), 'AKSES_DITOLAK');
});

uji('[F4] Arus kas & laba bersih di laporan', () => {
  const kas = ok(api('listKas', token, {}));
  sama([kas.ringkas.biaya, kas.ringkas.pendapatanLain], [25000 + 15000, 5000]);
  sama(kas.baris.length, 3);
  const lap = ok(api('laporanRingkas', token, {}));
  sama(lap.labaBersih, lap.labaKotor + 5000 - 40000);
  const ekspor = ok(api('eksporLaporan', token, {}));
  const isi = P.sheet(ekspor.nama).getDataRange().getValues();
  sama(isi.find((r) => r[0] === 'Laba bersih (perkiraan)')[1], lap.labaBersih);
});

uji('[F4] Cari nota berdasarkan nama kasir', () => {
  const r = ok(api('listTransaksi', token, { q: 'siti' }));
  pastikan(r.baris.length > 0 && r.baris.every((b) => b.kasir === 'Siti A.'), JSON.stringify(r.baris.slice(0, 2)));
});

// ======================= FASE 4: PRINTER, HARGA MASSAL, BILL =======================
uji('[F4b] Nota & rekap membawa teks struk thermal sesuai lebar kertas', () => {
  const kolom = ok(api('getPengaturan', token)).lebarStruk === 80 ? 48 : 32;
  const n = ok(api('buatTransaksi', token, { items: [{ idItem: 'ITM-0003', qty: 2 }], metode: 'Tunai', bayar: 10000 }));
  pastikan(Array.isArray(n.teks) && n.teks.every((b) => b.length <= kolom), 'lebar baris');
  pastikan(n.teks.join('\n').includes(n.noNota) && n.teks.some((b) => b.startsWith('TOTAL')), 'isi struk');
  sama(ok(api('getNota', token, n.noNota)).teks, n.teks, 'cetak ulang = struk asli');
  const s = ok(api('bukaShift', token, { modalAwal: 10000 }));
  const r = ok(api('tutupShift', token, { kasFisik: 10000 }));
  pastikan(r.teks.some((b) => b.startsWith('UANG FISIK')) && r.teks.some((b) => b.startsWith('Selisih')), JSON.stringify(r.teks));
  pastikan(s.id === r.id, 'shift sama');
});

uji('[F4b] Harga massal: pratinjau tidak menyimpan; simpan + Harga_Log; Bahan & nonaktif tidak tersentuh', () => {
  const sebelum = ok(api('listItem', token, { kategori: 'Sembako' }));
  const pr = ok(api('ubahHargaMassal', token, { kategori: 'Sembako', mode: 'persen', nilai: 10, bulat: 500, pratinjau: true }));
  sama(pr.disimpan, false);
  pastikan(pr.perubahan.length > 0 && pr.perubahan.every((p) => p.baru % 500 === 0 && p.baru > p.lama), 'naik & dibulatkan');
  sama(ok(api('listItem', token, { kategori: 'Sembako' })).map((i) => i.hargaJual), sebelum.map((i) => i.hargaJual), 'pratinjau tidak mengubah');
  const log = barisData('Harga_Log').length;
  const s = ok(api('ubahHargaMassal', token, { kategori: 'Sembako', mode: 'persen', nilai: 10, bulat: 500 }));
  sama(s.perubahan.length, pr.perubahan.length);
  sama(barisData('Harga_Log').length - log, s.perubahan.length, 'tercatat di riwayat');
  const gula = s.perubahan.find((p) => p.nama === 'Gula Pasir 1 kg');
  sama(ok(api('listItem', token, { q: 'Gula Pasir 1 kg' }))[0].hargaJual, gula.baru);
  pastikan(!s.perubahan.some((p) => p.nama === 'Gula (bahan)'), 'bahan tidak ikut');
  galat(api('ubahHargaMassal', tokenSiti, { mode: 'persen', nilai: 5 }), 'AKSES_DITOLAK');
  galat(api('ubahHargaMassal', token, { mode: 'nominal', nilai: -100000000 }), 'VALIDASI');
});

uji('[F4b] Bill terbuka: simpan tanpa potong stok, ubah, konflik versi, bayar menutup bill', () => {
  const stok = stokItem('ITM-0004');
  const b = ok(api('simpanBill', tokenSiti, { nama: 'Meja 3', items: [{ idItem: 'ITM-0004', qty: 2 }, { idItem: 'ITM-0003', qty: 1 }] }));
  pastikan(/^BILL-\d{6}-\d{4}$/.test(b.id) && b.versi, JSON.stringify(b));
  sama(stokItem('ITM-0004'), stok, 'bill tidak memotong stok');
  sama(b.estimasi, b.items.reduce((s, x) => s + x.harga * x.qty, 0));
  pastikan(ok(api('listBill', token)).some((x) => x.id === b.id), 'terlihat di perangkat lain');
  galat(api('simpanBill', tokenSiti, { nama: 'Meja 4', items: [{ idItem: 'ITM-0006', qty: 1 }] }), 'VALIDASI'); // bahan
  // Perangkat A mengubah; perangkat B masih memegang versi lama -> KONFLIK.
  P.jalankan('(function(){ const t = bacaTabel_("Bill"); const i = t.baris.length - 1; tulisSel_(t, i, "Diperbarui", new Date(Date.now() - 5000)); })()');
  const b2 = ok(api('listBill', token)).find((x) => x.id === b.id);
  const b3 = ok(api('simpanBill', token, { id: b.id, versi: b2.versi, nama: 'Meja 3', items: [{ idItem: 'ITM-0004', qty: 3 }] }));
  galat(api('simpanBill', tokenSiti, { id: b.id, versi: b2.versi, nama: 'Meja 3', items: [{ idItem: 'ITM-0004', qty: 9 }] }), 'KONFLIK');
  // Bayar bill dengan versi terbaru.
  const nota = ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0004', qty: 3 }], metode: 'QRIS', idBill: b.id, versiBill: b3.versi }));
  const row = barisData('Bill').find((r) => r[0] === b.id);
  sama([row[kolom('Bill', 'Status')], row[kolom('Bill', 'No Nota')]], ['Dibayar', nota.noNota]);
  sama(stokItem('ITM-0004'), stok - 3, 'stok dipotong saat dibayar');
  pastikan(!ok(api('listBill', token)).some((x) => x.id === b.id), 'hilang dari daftar terbuka');
  galat(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0004', qty: 1 }], metode: 'QRIS', idBill: b.id, versiBill: b3.versi }), 'KONFLIK');
  // Batal bill
  const c = ok(api('simpanBill', tokenSiti, { nama: 'Bu Ani', items: [{ idItem: 'ITM-0003', qty: 1 }] }));
  ok(api('batalBill', tokenSiti, c.id, c.versi));
  sama(barisData('Bill').find((r) => r[0] === c.id)[kolom('Bill', 'Status')], 'Batal');
});

// ======================= IMPOR, PERSEDIAAN, LABEL =======================
uji('[F5] Impor item: pratinjau per baris (baru/lewati/galat) tanpa menyimpan', () => {
  const jumlah = barisData('Item').length;
  const teks = 'Nama Barang;Kategori;HPP;Harga;Stok;Barcode\n' +
    'Sarden Kaleng 155 g;Makanan;8.500;11.000;12;\n' +
    'Gula Pasir 1 kg;Sembako;14.500;17.000;5;\n' +
    'Kerupuk Udang;Makanan Ringan;mahal;5.000;3;\n' +
    'Sarden Kaleng 155 g;Makanan;8.500;11.000;1;\n' +
    'Susu Bubuk 400 g;Minuman;42.000;49.500;6;2000000000213\n';
  const r = ok(api('imporItem', token, { teks, pratinjau: true, buatBarcode: true }));
  sama([r.disimpan, r.baru, r.dilewati, r.galat], [false, 1, 2, 2]);
  sama(r.laporan.map((l) => l.baris + ':' + l.aksi), ['2:Baru', '3:Lewati', '4:Galat', '5:Lewati', '6:Galat']);
  pastikan(r.laporan[4].pesan.includes('sudah dipakai'), 'barcode bentrok terdeteksi');
  sama(barisData('Item').length, jumlah, 'pratinjau tidak menyimpan');
  galat(api('imporItem', tokenSiti, { teks }), 'AKSES_DITOLAK');
  galat(api('imporItem', token, { teks: 'Harga;Stok\n1;2' }), 'VALIDASI');
});

uji('[F5] Impor item: simpan dengan barcode otomatis + stok awal tercatat', () => {
  const jumlah = barisData('Item').length;
  const teks = 'Nama\tKategori\tHarga Beli\tHarga Jual\tStok\tSatuan\n' +
    'Sarden Kaleng 155 g\tMakanan\t8.500\t11.000\t12\tkaleng\n' +
    'Lilin Batang\tRumah Tangga\t1.000\t2.000\t0\tpcs\n';
  const r = ok(api('imporItem', token, { teks, buatBarcode: true }));
  sama([r.disimpan, r.baru], [true, 2]);
  sama(barisData('Item').length, jumlah + 2);
  const sarden = barisData('Item').find((x) => x[kolom('Item', 'Nama')] === 'Sarden Kaleng 155 g');
  sama(String(sarden[kolom('Item', 'Kode')]), P.jalankan("kodeDariIdItem_('" + sarden[0] + "')"), 'barcode dari ID');
  sama([sarden[kolom('Item', 'Stok')], sarden[kolom('Item', 'Satuan')]], [12, 'kaleng']);
  sama(logStok(sarden[0], 'Masuk').length, 1);
  pastikan(ok(api('muatAwal', tokenSiti)).items.some((i) => i.nama === 'Lilin Batang'), 'langsung tampil di kasir');
});

uji('[F5] Impor mode perbarui: hanya kolom yang ada di file; teks khusus tetap utuh setelah tulis ulang', () => {
  const sebelum = barisData('Item').find((x) => x[kolom('Item', 'Nama')] === 'Sarden Kaleng 155 g');
  const log = barisData('Harga_Log').length;
  const r = ok(api('imporItem', token, { teks: 'Nama,Harga Jual\nSarden Kaleng 155 g,12.500\n', mode: 'perbarui' }));
  sama([r.diperbarui, r.baru], [1, 0]);
  const sesudah = barisData('Item').find((x) => x[kolom('Item', 'Nama')] === 'Sarden Kaleng 155 g');
  sama(sesudah[kolom('Item', 'Harga Jual')], 12500);
  sama([sesudah[kolom('Item', 'Harga Beli')], sesudah[kolom('Item', 'Satuan')], sesudah[kolom('Item', 'Stok')], String(sesudah[kolom('Item', 'Kode')])],
    [sebelum[kolom('Item', 'Harga Beli')], 'kaleng', sebelum[kolom('Item', 'Stok')], String(sebelum[kolom('Item', 'Kode')])], 'kolom lain tidak tersentuh');
  sama(barisData('Harga_Log').length - log, 1);
  // Seluruh tabel Item baru saja ditulis ulang: kode berawalan 0 & teks "=..." harus tetap teks apa adanya.
  const khusus = barisData('Item').find((x) => String(x[kolom('Item', 'Nama')]).startsWith('=IMPORTXML'));
  sama(String(khusus[kolom('Item', 'Kode')]), '00123');
  sama(typeof khusus[kolom('Item', 'Kode')], 'string');
});

uji('[F5] Nilai persediaan = Σ stok × harga beli (aktif, dilacak, bukan Menu)', () => {
  const k = (n) => kolom('Item', n);
  const manual = barisData('Item').filter((x) => x[k('Aktif')] === 'Ya' && x[k('Lacak Stok')] === 'Ya' && x[k('Tipe')] !== 'Menu' && x[k('Stok')] > 0)
    .reduce((s, x) => s + Math.round(x[k('Stok')] * x[k('Harga Beli')]), 0);
  const r = ok(api('ringkasPersediaan', token));
  sama(r.nilai, manual);
  sama(r.perKategori.reduce((s, x) => s + x.nilai, 0), manual, 'jumlah per kategori');
  galat(api('ringkasPersediaan', tokenSiti), 'AKSES_DITOLAK');
});

uji('[F5] Label: barcode otomatis untuk item tanpa kode, pola 95 modul; kode non-EAN tanpa pola', () => {
  const lilin = barisData('Item').find((x) => x[kolom('Item', 'Nama')] === 'Lilin Batang');
  const menu = barisData('Item').find((x) => x[kolom('Item', 'Nama')] === 'Kopi Hitam');
  const khusus = barisData('Item').find((x) => String(x[kolom('Item', 'Nama')]).startsWith('=IMPORTXML'));
  const r = ok(api('labelItem', token, { ids: [lilin[0], menu[0], khusus[0]], buatKode: true }));
  pastikan(r[0].kode && r[0].bits.length === 95, 'lilin punya barcode');
  pastikan(/^200\d{10}$/.test(r[1].kode) && r[1].bits.length === 95, 'menu dibuatkan barcode');
  sama([r[2].kode, r[2].bits], ['00123', null]);
  sama(String(barisData('Item').find((x) => x[0] === menu[0])[kolom('Item', 'Kode')]), r[1].kode, 'tersimpan');
  galat(api('labelItem', tokenSiti, { ids: [lilin[0]] }), 'AKSES_DITOLAK');
});

uji('[F6] Beranda "Perlu tindakan": shift lupa ditutup & stok habis muncul, shift hari ini tidak', () => {
  const tanpaShift = ok(api('dashboard', token)).perhatian;
  pastikan(!tanpaShift.some((x) => x.jenis === 'shift' && /Dewi/.test(x.judul)), 'belum ada shift Dewi');
  const tDewi = tokenKasirLain();
  const s = ok(api('bukaShift', tDewi, { modalAwal: 10000 }));
  pastikan(!ok(api('dashboard', token)).perhatian.some((x) => /Dewi/.test(x.judul)), 'shift hari ini = normal');
  // Mundurkan jam buka ke kemarin -> dianggap lupa ditutup.
  const sh = P.sheet('Shift');
  const baris = barisData('Shift').findIndex((r) => r[0] === s.id) + 2;
  // Date harus dari realm sandbox Apps Script (instanceof Date lintas realm bernilai false).
  const kemarin = P.jalankan('new Date(Date.now() - 36 * 3600 * 1000)');
  sh.getRange(baris, kolom('Shift', 'Buka') + 1).setValue(kemarin);
  const p = ok(api('dashboard', token)).perhatian;
  const lupa = p.find((x) => x.jenis === 'shift' && /Dewi/.test(x.judul));
  pastikan(lupa && lupa.tujuan === 'kas' && typeof lupa.ket === 'string', 'shift lupa ditutup muncul');
  pastikan(p.every((x, i) => i === 0 || ['bahaya', 'peringatan', 'info'].indexOf(p[i - 1].tingkat) <= ['bahaya', 'peringatan', 'info'].indexOf(x.tingkat)), 'urut mendesak');
  ok(api('tutupShift', token, { idShift: s.id, kasFisik: 10000 }));
  pastikan(!ok(api('dashboard', token)).perhatian.some((x) => /Dewi/.test(x.judul)), 'hilang setelah ditutup');
});

uji('[F7] Foto item: unggah tersimpan di sheet Foto_Item, ambil (kasir), ganti, hapus; data tidak valid ditolak', () => {
  const gula = barisData('Item').find((x) => x[kolom('Item', 'Nama')] === 'Gula Pasir 1 kg')[0];
  const jpg = 'data:image/jpeg;base64,' + Buffer.from('foto-uji-' + 'x'.repeat(300)).toString('base64');
  galat(api('unggahFotoItem', token, gula, 'data:text/html;base64,PHNjcmlwdD4='), 'VALIDASI');
  galat(api('unggahFotoItem', token, gula, 'data:image/jpeg;base64,' + 'A'.repeat(60000)), 'VALIDASI');
  galat(api('unggahFotoItem', tokenSiti, gula, jpg), 'AKSES_DITOLAK');
  const r = ok(api('unggahFotoItem', token, gula, jpg));
  pastikan(/^foto:\d+$/.test(r.foto), 'penanda foto');
  pastikan(P.sheet('Foto_Item'), 'sheet dibuat otomatis tanpa Setup Awal');
  const item = ok(api('muatAwal', tokenSiti)).items.find((i) => i.id === gula);
  sama(item.foto, r.foto, 'kasir melihat penanda');
  sama(ok(api('ambilFotoItem', tokenSiti, [gula, 'ITM-9999']))[gula], jpg, 'kasir mengambil data');
  // Ganti foto: versi naik, data baru (bukan dari cache lama), tetap satu baris.
  const jpg2 = 'data:image/jpeg;base64,' + Buffer.from('foto-kedua').toString('base64');
  const r2 = ok(api('unggahFotoItem', token, gula, jpg2));
  pastikan(Number(r2.foto.slice(5)) > Number(r.foto.slice(5)), 'versi naik');
  sama(ok(api('ambilFotoItem', tokenSiti, [gula]))[gula], jpg2, 'data baru');
  sama(barisData('Foto_Item').filter((x) => x[0] === gula).length, 1, 'satu baris per item');
  // Simpan item dengan penanda karangan tidak mengubah foto.
  const lengkap = ok(api('listItem', token, { q: gula })).find((i) => i.id === gula);
  sama(ok(api('simpanItem', token, Object.assign({}, lengkap, { foto: 'foto:1' }))).foto, r2.foto, 'penanda dari server');
  ok(api('hapusFotoItem', token, gula));
  sama(ok(api('muatAwal', tokenSiti)).items.find((i) => i.id === gula).foto, '', 'foto terhapus');
  sama(ok(api('ambilFotoItem', tokenSiti, [gula])), {}, 'tidak ada data');
});

uji('[F8] Resep per beberapa porsi: toko lama tanpa kolom Porsi dimigrasi, HPP & potong stok per porsi', () => {
  // Toko lama: header Porsi belum ada -> resep lama tetap terbaca (porsi 1).
  const sh = P.sheet('Resep');
  const iPorsi = kolom('Resep', 'Porsi');
  if (iPorsi >= 0) sh.getRange(1, iPorsi + 1).setValue('');
  const item = (nama) => barisData('Item').find((x) => x[kolom('Item', 'Nama')] === nama);
  const menu = item('Nasi Goreng')[0];
  const beras = item('Beras (bahan)');
  const telur = item('Telur (bahan)');
  const hb = (r) => Number(r[kolom('Item', 'Harga Beli')]);
  ok(api('getResep', token, menu));
  galat(api('simpanResep', token, menu, [{ idBahan: beras[0], qty: 1000 }], 0), 'VALIDASI');
  galat(api('simpanResep', token, menu, [{ idBahan: beras[0], qty: 1000 }], 2.5), 'VALIDASI');
  const r = ok(api('simpanResep', token, menu, [{ idBahan: beras[0], qty: 1000 }, { idBahan: telur[0], qty: 10 }], 10));
  pastikan(kolom('Resep', 'Porsi') >= 0, 'kolom Porsi ditambahkan otomatis');
  sama(r.porsi, 10);
  sama(r.hpp, Math.round(hb(beras) * 100 + hb(telur) * 1), 'HPP per porsi = biaya masak / 10');
  sama(r.baris.map((b) => [b.qty, b.qtyPorsi]), [[1000, 100], [10, 1]], 'qty masak & per porsi');
  const g = ok(api('getResep', token, menu));
  sama([g.porsi, g.baris[0].qty], [10, 1000], 'terbaca ulang');
  sama(Number(item('Nasi Goreng')[kolom('Item', 'Harga Beli')]), r.hpp, 'HPP tersimpan di item');
  // Potong stok memakai qty per porsi (menu & bahan dilacak).
  const butuh = JSON.parse(P.jalankan("(function () { const p = bacaItem_().peta; p['" + menu + "'].lacak = true;"
    + " p['" + beras[0] + "'].lacak = true; p['" + telur[0] + "'].lacak = true;"
    + " return JSON.stringify(hitungKebutuhanStok_([{ idItem: '" + menu + "', qty: 3 }], p, bacaResep_().peta)); })()"));
  sama([butuh[beras[0]], butuh[telur[0]]], [300, 3], 'jual 3 porsi memotong stok per porsi');
  // Tanpa argumen porsi = 1 (kompatibel dengan klien lama).
  sama(ok(api('simpanResep', token, menu, [{ idBahan: beras[0], qty: 150 }])).porsi, 1);
});

uji('[F9] Golongan makanan/minuman: kolom dimigrasi otomatis, ditebak dari kategori, tervalidasi per tipe', () => {
  const sh = P.sheet('Item');
  const iG = kolom('Item', 'Golongan');
  if (iG >= 0) sh.getRange(1, iG + 1).setValue(''); // toko lama: kolom belum ada
  P.jalankan("naikkanVersi_('item')");
  const semua = ok(api('listItem', token, {}));
  const g = (nama) => semua.find((i) => i.nama === nama).golongan;
  sama([g('Kopi Bubuk'), g('Beras (bahan)'), g('Kopi Susu'), g('Nasi Goreng'), g('Gula Pasir 1 kg')], ['Minuman', 'Makanan', 'Minuman', 'Makanan', ''], 'tebakan dari kategori');
  galat(api('simpanItem', token, { nama: 'Es Jeruk', tipe: 'Menu', kategori: 'Minuman', satuan: 'gelas', hargaJual: 7000, golongan: 'Keduanya' }), 'VALIDASI');
  const menu = ok(api('simpanItem', token, { nama: 'Es Jeruk', tipe: 'Menu', kategori: 'Segar', satuan: 'gelas', hargaJual: 7000, golongan: 'Minuman' }));
  sama(menu.golongan, 'Minuman');
  pastikan(kolom('Item', 'Golongan') >= 0, 'kolom Golongan ditambahkan');
  const gula = semua.find((i) => i.nama === 'Gula (bahan)');
  sama(ok(api('simpanItem', token, Object.assign({}, gula, { golongan: 'Keduanya' }))).golongan, 'Keduanya', 'bahan untuk keduanya');
  sama(ok(api('listItem', token, { q: 'Es Jeruk' }))[0].golongan, 'Minuman', 'tersimpan');
});

/** Token kasir kedua (dibuat sekali) untuk uji akses lintas kasir. */
function tokenKasirLain() {
  if (tokenKasirLain.t) return tokenKasirLain.t;
  const r = ok(api('simpanPengguna', token, { baru: true, username: 'dewi', nama: 'Dewi', role: 'Kasir' }));
  const l = ok(api('login', 'dewi', r.pinSementara));
  ok(api('gantiPin', l.token, r.pinSementara, '582914'));
  tokenKasirLain.t = l.token;
  return l.token;
}

uji('[F10] Porsi tersedia: dihitung dari stok bahan, ikut turun setelah jual, null tanpa resep', () => {
  const porsi = (id) => ok(api('listItem', token, { q: id })).find((i) => i.id === id).porsiTersedia;
  const hitung = () => Math.min(Math.floor(stokItem('ITM-0006') / 15), Math.floor(stokItem('ITM-0008') / 30));
  const awal = porsi('ITM-0012');
  sama(awal, hitung(), 'porsi = min(stok bahan / qty per porsi)');
  pastikan(awal >= 2, 'data uji cukup untuk dijual');
  const m = ok(api('muatAwal', tokenSiti)).items.find((i) => i.id === 'ITM-0012');
  sama(m.porsiTersedia, awal, 'muatAwal menyertakan porsiTersedia');
  ok(api('buatTransaksi', tokenSiti, { items: [{ idItem: 'ITM-0012', qty: 2 }], metode: 'Tunai', bayar: 100000 }));
  sama(porsi('ITM-0012'), hitung(), 'porsi turun setelah penjualan');
  pastikan(porsi('ITM-0012') < awal, 'angka porsi berkurang');
  // Ubah stok bahan lewat sheet + naikkan versi -> ikut berubah.
  P.jalankan("(function () { const it = bacaItem_(); tulisSel_(it.tabel, it.peta['ITM-0006'].idx, 'Stok', 14); naikkanVersi_('item'); })()");
  sama(porsi('ITM-0012'), 0, 'bahan kurang dari satu porsi -> 0');
  // Resep diubah -> cache resep ikut segar.
  ok(api('simpanResep', token, 'ITM-0012', [{ idBahan: 'ITM-0006', qty: 7 }]));
  sama(porsi('ITM-0012'), 2, 'resep baru (7 per porsi) dari stok 14');
  ok(api('simpanResep', token, 'ITM-0012', [{ idBahan: 'ITM-0006', qty: 15 }, { idBahan: 'ITM-0008', qty: 30 }]));
  // Menu tanpa pelacakan/resep & barang -> null.
  sama(porsi('ITM-0001'), null, 'barang tanpa porsi');
  const tanpa = ok(api('simpanItem', token, { nama: 'Menu Tanpa Resep F10', tipe: 'Menu', kategori: 'Lain', satuan: 'porsi', hargaJual: 5000, lacak: true }));
  sama(porsi(tanpa.id), null, 'menu tanpa resep -> null');
});

uji('[F11] Laporan laba per item cocok dengan sheet, nota batal tidak terhitung', () => {
  const kd = (n) => kolom('Detail', n);
  const nota = new Set(barisData('Transaksi').filter((r) => r[kolom('Transaksi', 'Status')] !== 'Batal').map((r) => r[0]));
  const m = {};
  barisData('Detail').filter((r) => nota.has(r[0])).forEach((r) => {
    const x = m[r[kd('ID Item')]] || (m[r[kd('ID Item')]] = { qty: 0, omzet: 0, hpp: 0 });
    x.qty += r[kd('Qty')];
    x.omzet += r[kd('Subtotal')];
    x.hpp += Math.round(r[kd('HPP Satuan')] * r[kd('Qty')]);
  });
  const r = ok(api('laporanRingkas', token, {}));
  sama(r.perItem.length, Object.keys(m).length, 'semua item terjual');
  pastikan(r.perItem.length >= r.terlaris.length, 'perItem mencakup terlaris');
  r.perItem.forEach((x) => {
    const e = m[x.idItem];
    pastikan(e, 'item ' + x.idItem + ' hanya dari nota tidak batal');
    sama([Math.round(x.qty * 1000) / 1000, x.omzet, x.hpp, x.laba], [Math.round(e.qty * 1000) / 1000, e.omzet, e.hpp, e.omzet - e.hpp], x.idItem);
    sama(x.margin, x.omzet > 0 ? Math.round(((x.omzet - x.hpp) / x.omzet) * 1000) / 1000 : null, 'margin ' + x.idItem);
    pastikan(typeof x.kategori === 'string' && typeof x.tipe === 'string', 'kategori & tipe string');
  });
  const ekspor = ok(api('eksporLaporan', token, {}));
  const isi = P.sheet(ekspor.nama).getDataRange().getValues();
  const i = isi.findIndex((row) => row[0] === 'Item' && row[4] === 'Laba');
  pastikan(i > 0, 'bagian Laba per item di sheet ekspor');
  sama(isi[i + 1].length, 6);
});

uji('[F12] Daftar belanja: item menipis dengan qty & biaya benar, stok aman tidak ikut, Admin saja', () => {
  const menipis = ok(api('listStokMenipis', token)).filter((i) => i.stokMin > 0);
  pastikan(menipis.length >= 1, 'ada item menipis');
  const d = ok(api('daftarBelanja', token));
  sama(d.baris.map((b) => b.id).sort(), menipis.map((i) => i.id).sort(), 'hanya item menipis');
  const aman = ok(api('listItem', token)).filter((i) => i.lacak && i.tipe !== 'Menu' && i.aktif && !i.menipis);
  pastikan(aman.length >= 1 && aman.every((i) => !d.baris.some((b) => b.id === i.id)), 'stok aman tidak ikut');
  let total = 0;
  d.baris.forEach((b) => {
    const i = menipis.find((x) => x.id === b.id);
    const utuh = !['kg', 'g', 'gram', 'liter', 'l', 'ml', 'ons', 'm', 'meter'].includes(String(i.satuan).toLowerCase());
    const mentah = 2 * i.stokMin - i.stok;
    pastikan(b.qty > 0, 'qty positif');
    pastikan(b.qty >= mentah - 1e-9 && b.qty < mentah + (utuh ? 1 : 0.1), 'qty ' + b.nama + ' ' + b.qty + ' vs ' + mentah);
    if (utuh) pastikan(Number.isInteger(b.qty), 'bulat untuk ' + i.satuan);
    sama(b.biaya, Math.round(b.qty * i.hargaBeli), 'biaya ' + b.nama);
    total += b.biaya;
    pastikan(d.teks.includes('- ' + b.nama + ': '), 'teks memuat ' + b.nama);
  });
  sama(d.total, total, 'total');
  pastikan(d.teks.startsWith('Daftar belanja – ' + d.info.namaToko + ' – ' + d.info.tanggal), 'judul teks');
  pastikan(/^\d{2}\/\d{2}\/\d{4}$/.test(d.info.tanggal), 'tanggal teks');
  pastikan(d.teks.includes('Perkiraan total: Rp '), 'baris total');
  galat(api('daftarBelanja', tokenKasirLain()), 'AKSES_DITOLAK');
});

uji('[F13] Backup otomatis: trigger tunggal, backup ke folder, rotasi, handler terlindungi, Kasir ditolak', () => {
  const tkKasir = tokenKasirLain();
  galat(api('aturBackup', tkKasir, { aktif: true }), 'AKSES_DITOLAK');
  galat(api('backupSekarang', tkKasir), 'AKSES_DITOLAK');
  galat(api('infoBackup', tkKasir), 'AKSES_DITOLAK');
  galat(api('aturBackup', token, { aktif: true, simpan: 2 }), 'VALIDASI');
  galat(api('aturBackup', token, { aktif: true, simpan: 61 }), 'VALIDASI');
  sama(P.triggers.length, 0, 'belum ada trigger');

  // Aktif dua kali tetap 1 trigger (jam 23, zona toko).
  let i = ok(api('aturBackup', token, { aktif: true, simpan: 3 }));
  i = ok(api('aturBackup', token, { aktif: true, simpan: 3 }));
  sama(P.triggers.length, 1, 'tepat 1 trigger');
  sama([P.triggers[0].getHandlerFunction(), P.triggers[0].detail.jam, P.triggers[0].detail.tz], ['jalankanBackupTerjadwal', 23, 'Asia/Jakarta']);
  sama([i.aktif, i.simpan, i.terakhir], [true, 3, ''], 'info awal');
  sama(P.props.get('BACKUP_TRIGGER_UID'), P.triggers[0].getUniqueId());

  // Backup sekarang membuat file di folder.
  i = ok(api('backupSekarang', token));
  pastikan(/^https:\/\/drive\.google\.com\/drive\/folders\//.test(i.folderUrl), 'url folder');
  sama(i.daftar.length, 1);
  pastikan(/^Backup POS .+ \d{4}-\d\d-\d\d \d\d\.\d\d$/.test(i.daftar[0].nama), 'nama file: ' + i.daftar[0].nama);
  pastikan(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(i.terakhir), 'waktu terakhir string');
  const folder = P.drive.get(P.props.get('BACKUP_FOLDER_ID'));
  pastikan(/^Backup POS – /.test(folder.nama), 'nama folder: ' + folder.nama);

  // Rotasi: simpan 3, buat 5 -> sisa 3 terbaru; berkas bukan buatan fitur tidak disentuh.
  const asing = P.drive.get('SS-EMULATOR').makeCopy('Catatan pribadi', folder);
  for (let n = 0; n < 4; n++) i = ok(api('backupSekarang', token));
  const hidup = Array.from(P.drive.values()).filter((x) => !x.folder && x.induk === folder && !x.sampah && x.nama.startsWith('Backup POS '));
  const disampah = Array.from(P.drive.values()).filter((x) => x.induk === folder && x.sampah);
  sama(hidup.length, 3, 'sisa 3 backup');
  sama(disampah.length, 2, '2 backup tertua ke sampah');
  pastikan(!asing.sampah, 'berkas asing tidak disentuh');
  sama(i.daftar.length, 3);

  // Handler trigger: tanpa/dengan UID salah tidak melakukan apa-apa; dengan UID cocok membuat backup.
  const sebelum = P.drive.size;
  api('jalankanBackupTerjadwal');
  api('jalankanBackupTerjadwal', {});
  api('jalankanBackupTerjadwal', { triggerUid: 'TRG-LAIN' });
  sama(P.drive.size, sebelum, 'handler tanpa UID cocok tidak membuat apa-apa');
  api('jalankanBackupTerjadwal', { triggerUid: P.triggers[0].getUniqueId() });
  sama(P.drive.size, sebelum + 1, 'handler dengan UID cocok membuat backup');

  // Galat backup terjadwal dicatat, tidak dilempar.
  P.jalankan("DriveApp.getFileById = function () { throw new Error('Drive gagal'); }");
  api('jalankanBackupTerjadwal', { triggerUid: P.triggers[0].getUniqueId() });
  pastikan(/Drive gagal/.test(ok(api('infoBackup', token)).galatTerakhir), 'galat tercatat');

  // Nonaktif menghapus trigger.
  i = ok(api('aturBackup', token, { aktif: false }));
  sama([P.triggers.length, i.aktif, i.simpan], [0, false, 3]);
  const sebelum2 = P.drive.size;
  api('jalankanBackupTerjadwal', { triggerUid: 'TRG-2' });
  sama(P.drive.size, sebelum2, 'handler nonaktif tidak jalan');
});

uji('[F14] Jenis usaha: mode Retail menolak item baru Menu/Bahan, item lama tetap bisa disimpan; infoToko_ bawa fitur', () => {
  const dasar = ok(api('getPengaturan', token));
  const ubahMode = (mode) => ok(api('simpanPengaturan', token, Object.assign({}, dasar, { mode: mode })));
  sama(ubahMode('Campuran').fitur.tipeBoleh, ['Barang', 'Bahan', 'Menu']);
  const lama = ok(api('simpanItem', token, { nama: 'Menu Lama F14', tipe: 'Menu', hargaJual: 9000, lacak: false }));
  const r = ubahMode('Retail');
  sama([r.mode, r.fitur.resep, r.fitur.bill, r.fitur.tipeBoleh], ['Retail', false, false, ['Barang']]);
  sama(ok(api('muatAwal', token)).toko.fitur.tipeBoleh, ['Barang']);
  galat(api('simpanItem', token, { nama: 'Menu Baru F14', tipe: 'Menu', hargaJual: 9000 }), 'VALIDASI');
  galat(api('simpanItem', token, { nama: 'Bahan Baru F14', tipe: 'Bahan', hargaBeli: 10 }), 'VALIDASI');
  ok(api('simpanItem', token, { nama: 'Kaos F14', tipe: 'Barang', hargaJual: 50000, hargaBeli: 30000, stokAwal: 3, lacak: true }));
  ok(api('simpanItem', token, Object.assign({}, lama, { hargaJual: 9500 })));
  sama(ok(api('listItem', token, { q: 'Menu Lama F14' }))[0].hargaJual, 9500, 'item Menu lama tetap tersimpan & tampil');
  const imp = ok(api('imporItem', token, { teks: 'Nama,Tipe,Harga Jual\nImpor Menu F14,Menu,7000\nImpor Barang F14,Barang,7000\n', mode: 'tambah', pratinjau: true }));
  const aksi = (JSON.stringify(imp).match(/"aksi":"(\w+)"/g) || []).join(',');
  pastikan(/Galat/.test(aksi) && /Baru/.test(aksi), 'impor: Menu baru ditolak, Barang baru lolos: ' + aksi);
  ubahMode('F&B');
  ok(api('simpanItem', token, { nama: 'Menu Baru F14', tipe: 'Menu', hargaJual: 9000 }));
  ubahMode('Campuran');
});

uji('[F14] Contoh data Retail hanya Barang; F&B tanpa pakaian; barcode stabil', () => {
  const retail = P.jalankan("katalogContoh_('Retail')");
  pastikan(retail.item.length > 20 && retail.item.every((c) => c[1] === 'Barang') && !retail.resep.length, 'retail hanya barang');
  const fnb = P.jalankan("katalogContoh_('F&B')");
  pastikan(fnb.item.some((c) => c[1] === 'Menu') && fnb.item.some((c) => c[1] === 'Bahan') && fnb.resep.length > 0, 'fnb bahan+menu+resep');
  pastikan(!fnb.item.some((c) => c[2] === 'Pakaian'), 'fnb tanpa pakaian');
  const penuh = P.jalankan("katalogContoh_('Campuran')");
  sama(penuh.item.length, kat.item.length);
  sama(retail.item.find((c) => c[0] === 'Gula Pasir 1 kg')[9], 1, 'nomor katalog penuh dipertahankan');
});

// ======================= FASE 15: LAPORAN KEUANGAN =======================
const hariIniUji = () => P.jalankan("hariIni_('Asia/Jakarta')");
const geserUji = (ymd, n) => P.jalankan(`geserHari_('${ymd}', ${n})`);
const kasBaris = (id) => barisData('Kas').find((r) => r[0] === id);
const kasSel = (id, kol) => kasBaris(id)[kolom('Kas', kol)];
const lapKeu = (dari, sampai) => ok(api('laporanKeuangan', token, { dari, sampai }));
const hariDari = (tgl) => P.jalankan('Utilities').formatDate(tgl, 'Asia/Jakarta', 'yyyy-MM-dd');
let idSewaMundur;
let lapAwalF15;

uji('[F15] Toko lama tanpa kolom Dompet/Status/Ref: baris lama terbaca Tunai/Aktif, kolom ditambah saat Admin mencatat', () => {
  const sh = P.sheet('Kas');
  sh.data = sh.data.map((r) => r.slice(0, 8)); // simulasi sheet versi lama (8 kolom)
  pastikan(kolom('Kas', 'Dompet') === -1, 'kolom hilang');
  const lama = ok(api('listKas', token, { dari: geserUji(hariIniUji(), -300) }));
  pastikan(lama.baris.length > 0 && lama.baris.every((b) => b.dompet === 'Tunai' && b.status === 'Aktif'), 'baris lama = Tunai/Aktif');
  // Nama kategori lama tetap diterima & terbaca dengan kelompok yang benar.
  const gaji = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Gaji', jumlah: 1000 }));
  sama([gaji.kelompok, gaji.dompet], ['BEBAN', 'Tunai']);
  pastikan(kolom('Kas', 'Dompet') !== -1 && kolom('Kas', 'Status') !== -1 && kolom('Kas', 'Ref') !== -1, 'kolom ditambahkan');
  ok(api('batalKas', token, gaji.id, 'uji migrasi'));
  const setoran = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Setoran ke pemilik', jumlah: 1000 }));
  sama(setoran.kelompok, 'PRIVE');
  ok(api('batalKas', token, setoran.id, 'uji migrasi'));
  const info = ok(api('infoShift', token));
  sama(info.kategoriKas.filter((k) => k.kelompok === 'PINDAH').length, 0, 'PINDAH tidak ditawarkan');
  pastikan(info.kategoriKas.some((k) => k.nama === 'Belanja stok & bahan' && k.kelompok === 'STOK'), 'daftar berkelompok');
  pastikan(info.kategori.Keluar.includes('Sewa tempat') && info.kategori.Masuk.includes('Tambahan modal'), 'bentuk lama tetap ada');
});

uji('[F15] Admin catat kas bertanggal + dompet; validasi tanggal/dompet/kategori', () => {
  const hari = hariIniUji();
  const mundur = geserUji(hari, -3);
  const k = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 100000, keterangan: 'sewa bulan ini', tanggal: mundur, dompet: 'Bank' }));
  idSewaMundur = k.id;
  sama([k.dompet, k.kelompok, k.shift, k.status, k.tanggal.slice(0, 10)], ['Bank', 'BEBAN', '', 'Aktif', mundur]);
  sama(kasSel(k.id, 'Dompet'), 'Bank');
  sama(hariDari(kasSel(k.id, 'Tanggal')), mundur, 'tanggal tersimpan');
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, tanggal: geserUji(hari, 1) }), 'VALIDASI');
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, tanggal: geserUji(hari, -401) }), 'VALIDASI');
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, tanggal: '2026-02-30' }), 'VALIDASI');
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, dompet: 'Kantong' }), 'VALIDASI');
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Pindah uang', jumlah: 1 }), 'VALIDASI');
  galat(api('catatKas', token, { jenis: 'Masuk', kategori: 'Sewa tempat', jumlah: 1 }), 'VALIDASI');
  ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Sewa tempat', jumlah: 1, tanggal: geserUji(hari, -400) }));
  const kosong = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Operasional', jumlah: 500, keterangan: 'tanpa tanggal' }));
  sama(kosong.tanggal.slice(0, 10), hari, 'tanpa tanggal = sekarang');
  sama(kosong.dompet, 'Tunai');
  ok(api('batalKas', token, kosong.id, 'uji'));
});

uji('[F15] Kasir: tetap tunai & sekarang; API keuangan Admin ditolak AKSES_DITOLAK', () => {
  const hari = hariIniUji();
  const s = ok(api('bukaShift', tokenSiti, { modalAwal: 10000 }));
  const k = ok(api('catatKas', tokenSiti, { jenis: 'Keluar', kategori: 'Operasional', jumlah: 7000, keterangan: 'plastik', dompet: 'Bank', tanggal: geserUji(hari, -5) }));
  sama([k.dompet, k.tanggal.slice(0, 10), k.shift], ['Tunai', hari, s.id], 'masukan Admin diabaikan untuk Kasir');
  const k2 = ok(api('catatKas', tokenSiti, { jenis: 'Keluar', kategori: 'Operasional', jumlah: 3000, keterangan: 'salah catat' }));
  sama(ok(api('infoShift', tokenSiti)).shift.kasKeluar, 10000);
  // Entri Batal pada shift berjalan keluar dari rekap laci.
  ok(api('batalKas', token, k2.id, 'salah catat'));
  const berjalan = ok(api('infoShift', tokenSiti)).shift;
  sama([berjalan.kasKeluar, berjalan.kasSeharusnya], [7000, 10000 - 7000]);
  const ditutup = ok(api('tutupShift', tokenSiti, { kasFisik: 3000 }));
  sama([ditutup.kasKeluar, ditutup.selisih], [7000, 0]);
  // Snapshot shift tertutup tidak berubah walau entri dibatalkan sesudahnya.
  ok(api('batalKas', token, k.id, 'dibatalkan setelah shift ditutup'));
  const g = ok(api('getShift', token, s.id));
  sama([g.kasKeluar, g.kasSeharusnya, g.selisih], [7000, 3000, 0]);
  [['pindahUang', { dari: 'Tunai', ke: 'Bank', jumlah: 1 }], ['batalKas', 'KAS-1', 'x'], ['daftarCocokkan', {}],
    ['simpanCocokkan', [{ tanggal: hari, metode: 'QRIS', diterima: 1 }]], ['laporanKeuangan', {}]].forEach(([f, ...a]) => {
    galat(api(f, tokenSiti, ...a), 'AKSES_DITOLAK');
  });
});

uji('[F15] Pindah uang: dua baris berpasangan (Ref), tidak mengubah total kas, hanya menggeser dompet', () => {
  const hari = hariIniUji();
  const sebelum = lapKeu(hari, hari);
  const p = ok(api('pindahUang', token, { dari: 'Tunai', ke: 'Bank', jumlah: 30000 }));
  sama(p.baris.map((b) => [b.jenis, b.dompet, b.kategori, b.kelompok]), [['Keluar', 'Tunai', 'Pindah uang', 'PINDAH'], ['Masuk', 'Bank', 'Pindah uang', 'PINDAH']]);
  sama(kasSel(p.baris[0].id, 'Ref'), kasSel(p.baris[1].id, 'Ref'), 'Ref sama');
  sama(kasSel(p.baris[0].id, 'Shift'), '', 'tidak ikut shift');
  const sesudah = lapKeu(hari, hari);
  sama(sesudah.arusKas.kasAkhir, sebelum.arusKas.kasAkhir, 'total kas tetap');
  sama(sesudah.ringkasan.labaBersih, sebelum.ringkasan.labaBersih, 'laba tetap');
  sama([sesudah.dompet[0].akhir - sebelum.dompet[0].akhir, sesudah.dompet[1].akhir - sebelum.dompet[1].akhir], [-30000, 30000]);
  sama([sesudah.ringkasan.kasMasuk, sesudah.ringkasan.kasKeluar], [sebelum.ringkasan.kasMasuk, sebelum.ringkasan.kasKeluar], 'bukan arus kas');
  sama(ok(api('listKas', token, {})).ringkas.keluar, sebelum.ringkasan.kasKeluar, 'ringkasan listKas pun tidak menghitung pindah');
  galat(api('pindahUang', token, { dari: 'Tunai', ke: 'Tunai', jumlah: 1 }), 'VALIDASI');
  galat(api('pindahUang', token, { dari: 'Bank', ke: 'Kantong', jumlah: 1 }), 'VALIDASI');
  galat(api('pindahUang', token, { dari: 'Bank', ke: 'Tunai', jumlah: 0 }), 'VALIDASI');
  galat(api('pindahUang', token, { dari: 'Bank', ke: 'Tunai', jumlah: 5, tanggal: geserUji(hari, 2) }), 'VALIDASI');
  // Batal salah satu baris membatalkan pasangannya; dompet kembali.
  const b = ok(api('batalKas', token, p.baris[1].id, 'salah dompet'));
  sama(b.ids.sort(), [p.baris[0].id, p.baris[1].id].sort());
  sama(kasSel(p.baris[0].id, 'Status'), 'Batal');
  const akhir = lapKeu(hari, hari);
  sama(akhir.dompet.map((d) => d.akhir), sebelum.dompet.map((d) => d.akhir), 'dompet kembali');
  const dt = ok(api('pindahUang', token, { dari: 'Bank', ke: 'Tunai', jumlah: 1000, tanggal: geserUji(hari, -1), keterangan: 'koreksi' }));
  sama(dt.baris[0].tanggal.slice(0, 10), geserUji(hari, -1));
  ok(api('batalKas', token, dt.ref, 'uji'));
});

uji('[F15] batalKas: tidak dihapus, alasan di Keterangan, hilang dari laporan, validasi', () => {
  const hari = hariIniUji();
  const jumlahBaris = barisData('Kas').length;
  const sebelum = lapKeu(hari, hari);
  const k = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Listrik, air & internet', jumlah: 40000 }));
  const dengan = lapKeu(hari, hari);
  sama(dengan.labaRugi.totalBeban - sebelum.labaRugi.totalBeban, 40000);
  galat(api('batalKas', token, k.id, ''), 'VALIDASI');
  galat(api('batalKas', token, 'KAS-TIDAKADA', 'x'), 'TIDAK_ADA');
  ok(api('batalKas', token, k.id, 'salah ketik'));
  sama(barisData('Kas').length, jumlahBaris + 1, 'baris tetap ada');
  sama(kasSel(k.id, 'Status'), 'Batal');
  pastikan(String(kasSel(k.id, 'Keterangan')).includes('salah ketik'), 'alasan tercatat');
  galat(api('batalKas', token, k.id, 'lagi'), 'VALIDASI');
  const sesudah = lapKeu(hari, hari);
  sama(sesudah.labaRugi.totalBeban, sebelum.labaRugi.totalBeban, 'Batal tidak dihitung');
  sama(sesudah.arusKas.kasAkhir, sebelum.arusKas.kasAkhir);
  const baris = sesudah.pengeluaran.find((x) => x.id === k.id);
  sama([baris.status, baris.kelompok, baris.dompet], ['Batal', 'BEBAN', 'Tunai']);
  pastikan(!ok(api('listKas', token, {})).baris.some((x) => x.id === k.id), 'disembunyikan dari listKas');
  pastikan(ok(api('listKas', token, { sertakanBatal: true })).baris.some((x) => x.id === k.id && x.status === 'Batal'), 'bisa ditampilkan');
});

uji('[F15] Saldo awal & tanggal mulai: validasi, tersimpan, dan tidak tertimpa tampilan lama', () => {
  const hari = hariIniUji();
  const atur = ok(api('getPengaturan', token));
  sama([atur.saldoAwalTunai, atur.saldoAwalBank, atur.tanggalMulaiKeuangan], [0, 0, ''], 'bawaan');
  galat(api('simpanPengaturan', token, Object.assign({}, atur, { saldoAwalTunai: -1 })), 'VALIDASI');
  galat(api('simpanPengaturan', token, Object.assign({}, atur, { saldoAwalBank: 'abc' })), 'VALIDASI');
  galat(api('simpanPengaturan', token, Object.assign({}, atur, { tanggalMulaiKeuangan: '01/02/2026' })), 'VALIDASI');
  const mulai = geserUji(hari, -10);
  const baru = ok(api('simpanPengaturan', token, Object.assign({}, atur, { saldoAwalTunai: 500000, saldoAwalBank: 100000, tanggalMulaiKeuangan: mulai })));
  sama([baru.saldoAwalTunai, baru.saldoAwalBank, baru.tanggalMulaiKeuangan], [500000, 100000, mulai]);
  sama(ok(api('getPengaturan', token)).tanggalMulaiKeuangan, mulai, 'teks tanggal tidak berubah jadi Date');
  // Tampilan lama (tanpa kunci keuangan) tidak boleh mengosongkan.
  const lama = Object.assign({}, atur);
  ['saldoAwalTunai', 'saldoAwalBank', 'tanggalMulaiKeuangan'].forEach((k) => delete lama[k]);
  sama(ok(api('simpanPengaturan', token, lama)).saldoAwalTunai, 500000, 'tidak tertimpa');
  // Kas awal = saldo awal + mutasi sejak tanggal mulai: sewa Bank -100.000 (3 hari lalu) mengurangi kas awal hari ini.
  const dariMulai = lapKeu(mulai, hari);
  sama([dariMulai.arusKas.kasAwal, dariMulai.dompet[0].awal, dariMulai.dompet[1].awal], [600000, 500000, 100000]);
  lapAwalF15 = lapKeu(hari, hari);
  sama(lapAwalF15.dompet.map((d) => d.awal), [500000, 0], 'sewa bank 3 hari lalu mengurangi saldo bank awal');
  sama(lapAwalF15.dompet[0].awal + lapAwalF15.dompet[1].awal, lapAwalF15.arusKas.kasAwal, 'dompet = kas awal');
  pastikan(!lapAwalF15.catatan.some((c) => /mulai pembukuan/.test(c)), 'tanpa catatan bila dari >= mulai');
  // Data sebelum tanggal mulai tidak dihitung (kas Rp 1 di 400 hari lalu).
  pastikan(lapKeu(geserUji(mulai, -2), hari).catatan.some((c) => /mulai pembukuan/.test(c)), 'catatan mulai pembukuan');
});

uji('[F15] Cocokkan uang masuk: daftar, validasi all-or-nothing, upsert, status berubah setelah void', () => {
  const hari = hariIniUji();
  ok(api('simpanItem', token, { nama: 'Barang Uji F15', tipe: 'Barang', hargaJual: 10000, hargaBeli: 6000, stokAwal: 500, lacak: true }));
  const idBarang = ok(api('listItem', token, { q: 'Barang Uji F15' }))[0].id;
  const jual = (qty, metode) => ok(api('buatTransaksi', token, { items: [{ idItem: idBarang, qty }], metode, bayar: metode === 'Tunai' ? qty * 20000 : undefined })); // lebih dari cukup walau pajak aktif
  const baris = (m) => ok(api('daftarCocokkan', token, {})).baris.find((b) => b.tanggal === hari && b.metode === m);
  const awalQris = baris('QRIS') ? baris('QRIS').penjualan : 0;
  const awalTf = baris('Transfer') ? baris('Transfer').penjualan : 0;
  const q = jual(2, 'QRIS');
  const a = jual(3, 'Transfer');
  const b = jual(1, 'Transfer');
  jual(1, 'Tunai');
  const d0 = ok(api('daftarCocokkan', token, {}));
  pastikan(d0.baris.every((x) => x.metode !== 'Tunai'), 'Tunai tidak dicocokkan');
  const rq = baris('QRIS');
  const rt = baris('Transfer');
  sama([rq.penjualan, rt.penjualan, rq.status, rt.status, rq.diterima, rq.potongan, rq.persen], [awalQris + q.total, awalTf + a.total + b.total, 'belum', 'belum', null, null, null]);
  pastikan(rq.jumlahNota >= 1 && d0.belum >= 2, 'jumlahNota & belum');
  sama(ok(api('daftarCocokkan', token, { dari: geserUji(hari, -100) })).rentang.dari, geserUji(hari, -100));
  galat(api('daftarCocokkan', token, { dari: geserUji(hari, -400) }), 'VALIDASI');

  // Validasi: semua dicek dulu; satu salah = tidak ada yang tersimpan.
  const sebelumBaris = barisData('Cocokkan').length;
  galat(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: rq.penjualan - 100 }, { tanggal: hari, metode: 'Transfer', diterima: rt.penjualan + 1 }]), 'VALIDASI');
  galat(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: -5 }]), 'VALIDASI');
  galat(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'Tunai', diterima: 5 }]), 'VALIDASI');
  galat(api('simpanCocokkan', token, [{ tanggal: geserUji(hari, 1), metode: 'QRIS', diterima: 5 }]), 'VALIDASI');
  galat(api('simpanCocokkan', token, [{ tanggal: geserUji(hari, -20), metode: 'QRIS', diterima: 5 }]), 'VALIDASI'); // tak ada penjualan
  galat(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: 5 }, { tanggal: hari, metode: 'QRIS', diterima: 6 }]), 'VALIDASI');
  galat(api('simpanCocokkan', token, []), 'VALIDASI');
  sama(barisData('Cocokkan').length, sebelumBaris, 'tidak ada yang tersimpan');
  sama(baris('QRIS').status, 'belum');

  // Simpan: QRIS terima 99,3% (MDR 0,7%); Transfer terima 9.000 lebih kecil dari penjualan (potongan besar, hanya untuk uji).
  const diterimaQ = Math.round(rq.penjualan * 0.993);
  const s1 = ok(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: diterimaQ }, { tanggal: hari, metode: 'Transfer', diterima: awalTf + 9000 }]));
  sama([s1.tersimpan, s1.totalPotongan], [2, rq.penjualan - diterimaQ + (rt.penjualan - awalTf - 9000)]);
  sama(barisData('Cocokkan').length, sebelumBaris + 2);
  const cq = baris('QRIS');
  sama([cq.status, cq.diterima, cq.potongan], ['cocok', diterimaQ, rq.penjualan - diterimaQ]);
  sama(cq.persen, Math.round(((rq.penjualan - diterimaQ) / rq.penjualan) * 10000) / 100);
  const baruTulis = barisData('Cocokkan').find((r) => r[1] === 'QRIS');
  sama(typeof baruTulis[0], 'string', 'Tanggal disimpan sebagai teks');
  sama(baruTulis[0], hari);

  // Upsert: simpan ulang tanggal+metode yang sama menimpa, bukan menambah baris.
  ok(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: rq.penjualan }]));
  sama(barisData('Cocokkan').length, sebelumBaris + 2, 'upsert');
  sama([baris('QRIS').potongan, baris('QRIS').persen], [0, 0]);
  ok(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: diterimaQ }]));

  // Laporan keuangan memakai potongan: beban "MDR", saldo Bank berkurang, belumCocok turun.
  const L = lapKeu(hari, hari);
  const potongan = baris('QRIS').potongan + baris('Transfer').potongan;
  sama(L.labaRugi.potonganMdr, potongan);
  sama(L.ringkasan.belumCocok, 0);
  const bank = L.dompet[1];
  const bruto = L.penjualanPerMetode.filter((m) => m.metode !== 'Tunai').reduce((s, m) => s + m.total, 0);
  pastikan(bank.masuk >= bruto, 'Bank menerima penjualan bruto');

  // Void satu nota Transfer: penjualan turun, status 'berubah', potongan dihitung ulang dari penjualan terbaru.
  ok(api('voidTransaksi', token, a.noNota, 'uji cocokkan'));
  const rb = baris('Transfer');
  sama([rb.status, rb.penjualan, rb.diterima, rb.potongan], ['berubah', awalTf + b.total, awalTf + 9000, Math.max(0, awalTf + b.total - (awalTf + 9000))]);
  const Lb = lapKeu(hari, hari);
  sama(Lb.ringkasan.belumCocok, 1, 'berubah dihitung perlu dicocokkan');
  sama(Lb.labaRugi.potonganMdr, baris('QRIS').potongan + rb.potongan, 'potongan ikut angka terbaru');
  ok(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'Transfer', diterima: awalTf + b.total }]));
  sama(baris('Transfer').status, 'cocok');
});

uji('[F15] laporanKeuangan konsisten dengan sheet & laporanRingkas; kontrak bentuk hasil; batas rentang', () => {
  const hari = hariIniUji();
  const dari = geserUji(hari, -5);
  const L = lapKeu(dari, hari);
  const ringkas = ok(api('laporanRingkas', token, { dari, sampai: hari }));
  sama([L.labaRugi.penjualanKotor - L.labaRugi.diskon, L.labaRugi.pajak, L.labaRugi.hpp, L.labaRugi.labaKotor],
    [ringkas.penjualanBersih, ringkas.pajak, ringkas.hpp, ringkas.labaKotor], 'sama dengan laporanRingkas');
  sama(L.labaRugi.labaBersih, ringkas.labaBersih - L.labaRugi.potonganMdr, 'laba bersih = ringkas − MDR');
  sama(L.labaRugi.penjualanBersih, L.ringkasan.penjualanBersih);
  // Kontrak.
  sama(Object.keys(L), ['periode', 'toko', 'ringkasan', 'labaRugi', 'arusKas', 'dompet', 'penjualanPerMetode', 'rincian', 'pengeluaran', 'catatan', 'neraca', 'jurnal', 'jurnalPenuh', 'persediaanFisik']);
  sama(L.periode, { dari, sampai: hari, satuan: 'hari' });
  sama(Object.keys(L.toko), ['nama', 'alamat', 'telepon']);
  sama(L.rincian.length, 6, 'semua hari termasuk yang nol');
  pastikan(/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2}$/.test(L.rincian[0].label), L.rincian[0].label);
  sama(L.penjualanPerMetode.map((m) => m.metode), ['Tunai', 'QRIS', 'Transfer']);
  // Penjualan per metode = sheet Transaksi (Lunas, hari ini).
  const trx = barisData('Transaksi').filter((r) => r[kolom('Transaksi', 'Status')] !== 'Batal' && hariDari(r[kolom('Transaksi', 'Tanggal')]) >= dari);
  const total = (m) => trx.filter((r) => r[kolom('Transaksi', 'Metode')] === m).reduce((s, r) => s + r[kolom('Transaksi', 'Total')], 0);
  sama(L.penjualanPerMetode.map((m) => m.total), ['Tunai', 'QRIS', 'Transfer'].map(total));
  // Identitas pembukuan.
  sama(L.arusKas.kasAkhir, L.arusKas.kasAwal + L.arusKas.kenaikan);
  sama(L.arusKas.kegiatan.reduce((s, k) => s + k.total, 0), L.arusKas.kenaikan);
  sama(L.arusKas.kegiatan.map((k) => k.kode), ['OPERASI', 'INVESTASI', 'PENDANAAN']);
  sama(L.dompet.reduce((s, d) => s + d.akhir, 0), L.ringkasan.saldoKasAkhir);
  sama(L.ringkasan.kasMasuk - L.ringkasan.kasKeluar, L.arusKas.kenaikan);
  sama(L.dompet.map((d) => d.awal + d.masuk - d.keluar), L.dompet.map((d) => d.akhir));
  sama(L.rincian.reduce((s, r) => s + r.labaBersih, 0), L.labaRugi.labaBersih, 'rincian menjumlah ke laba');
  sama(L.rincian.reduce((s, r) => s + r.penjualan, 0), L.labaRugi.penjualanBersih);
  sama(L.labaRugi.totalBeban, L.labaRugi.beban.reduce((s, b) => s + b.nilai, 0) + L.labaRugi.potonganMdr);
  // Pengeluaran: terbaru dulu, memuat sewa 3 hari lalu (Batal tampil dengan status).
  const sewa = L.pengeluaran.find((x) => x.id === idSewaMundur);
  sama([sewa.dompet, sewa.kelompok, sewa.status, sewa.jumlah], ['Bank', 'BEBAN', 'Aktif', 100000]);
  pastikan(L.pengeluaran.some((x) => x.status === 'Batal'), 'entri Batal ikut dengan status');
  pastikan(L.pengeluaran.every((x, i, arr) => i === 0 || arr[i - 1].tanggal >= x.tanggal), 'terbaru dulu');
  pastikan(L.arusKas.kegiatan[1].baris.length === 0 || L.arusKas.kegiatan[1].baris.every((b) => b.nilai < 0), 'investasi = keluar');
  // Satuan & batas rentang.
  const panjang = lapKeu(geserUji(hari, -90), hari);
  sama(panjang.periode.satuan, 'bulan');
  pastikan(panjang.rincian.length >= 3 && /^[A-Z][a-z]{2} \d{4}$/.test(panjang.rincian[0].label), panjang.rincian[0].label);
  sama(lapKeu(geserUji(hari, -61), hari).periode.satuan, 'hari', '62 hari masih harian');
  sama(lapKeu(geserUji(hari, -62), hari).periode.satuan, 'bulan', '63 hari bulanan');
  galat(api('laporanKeuangan', token, { dari: geserUji(hari, -400), sampai: hari }), 'VALIDASI');
  galat(api('laporanKeuangan', token, { dari: '2026-13-01', sampai: hari }), 'VALIDASI');
  ok(api('laporanKeuangan', token, { dari: geserUji(hari, -365), sampai: hari }));
  // Ekspor lama tetap berjalan dengan kas berkelompok.
  ok(api('eksporLaporan', token, { dari, sampai: hari }));
});

uji('[F16] Beranda "Perlu tindakan": penjualan non-tunai belum dicocokkan muncul (info) lalu hilang setelah dicocokkan', () => {
  const hari = hariIniUji();
  ok(api('simpanItem', token, { nama: 'Barang Uji F16', tipe: 'Barang', hargaJual: 10000, hargaBeli: 6000, stokAwal: 50, lacak: true }));
  const id = ok(api('listItem', token, { q: 'Barang Uji F16' }))[0].id;
  ok(api('buatTransaksi', token, { items: [{ idItem: id, qty: 1 }], metode: 'QRIS' }));
  const d = ok(api('daftarCocokkan', token, {}));
  pastikan(d.belum >= 1, 'ada yang belum dicocokkan');
  const p = ok(api('dashboard', token)).perhatian.find((x) => x.jenis === 'cocokkan');
  pastikan(p && p.tingkat === 'info' && p.tujuan === 'cocokkan', 'butir cocokkan muncul');
  sama(p.judul, d.belum + ' penjualan QRIS/transfer belum dicocokkan');
  ok(api('simpanCocokkan', token, d.baris.filter((b) => b.status !== 'cocok').map((b) => ({ tanggal: b.tanggal, metode: b.metode, diterima: b.penjualan }))));
  sama(ok(api('daftarCocokkan', token, {})).belum, 0);
  pastikan(!ok(api('dashboard', token)).perhatian.some((x) => x.jenis === 'cocokkan'), 'hilang setelah dicocokkan');
});

// ======================= FASE 17: KARYAWAN, ABSEN & GAJI =======================
const API_KARYAWAN_ADMIN = [
  ['listKaryawan'], ['simpanKaryawan', { nama: 'X' }], ['hapusKaryawan', 'KRY-001'], ['absenHarian', ''], ['simpanAbsen', '', [{ karyawan: 'KRY-001' }]],
  ['kasbon', { karyawan: 'KRY-001', jumlah: 1 }], ['kasbonKembali', { karyawan: 'KRY-001', jumlah: 1 }], ['bayarGaji', { karyawan: 'KRY-001', jumlah: 1 }],
  ['rekapGaji', {}], ['bayarGajiPeriode', { karyawan: 'KRY-001', dari: '2026-01-01', sampai: '2026-01-02' }], ['saldoKasbon'],
];
const absenSel = (id, kol) => barisData('Absen').find((r) => r[0] === id)[kolom('Absen', kol)];

uji('[F17] Karyawan: sheet dibuat saat pertama ditulis, ID otomatis, nama & akun unik, tarif tervalidasi, ubah, hapus', () => {
  // Toko lama tanpa sheet Karyawan/Absen: semua pembacaan tetap jalan, sheet dibuat saat pertama ditulis.
  pastikan(P.sheet('Karyawan') && P.sheet('Absen'), 'Setup Awal membuat sheet baru');
  P.ss.deleteSheet(P.sheet('Karyawan'));
  P.ss.deleteSheet(P.sheet('Absen'));
  sama(ok(api('listKaryawan', token)).baris, [], 'kosong sebelum ada');
  sama(ok(api('rekapGaji', token, {})).baris, []);
  sama(ok(api('absenHarian', token, '')).baris, []);
  sama(ok(api('saldoKasbon', token)).baris, []);
  ok(api('dashboard', token));
  ok(api('laporanKeuangan', token, {}));
  pastikan(!P.sheet('Karyawan') && !P.sheet('Absen'), 'sheet belum dibuat oleh pembacaan');
  const b = ok(api('simpanKaryawan', token, { nama: ' Budi ', tarifS1: 50000, tarifS2: 60000, tarifLembur: 10000 }));
  sama([b.id, b.nama, b.tarifS1, b.tarifS2, b.tarifLembur, b.aktif, b.urutan, b.username], ['KRY-001', 'Budi', 50000, 60000, 10000, true, 1, '']);
  const s = ok(api('simpanKaryawan', token, { nama: 'Siti Aminah', username: 'Siti', tarifS1: 45000, tarifS2: 45000, tarifLembur: 8000 }));
  sama([s.id, s.username, s.urutan], ['KRY-002', 'siti', 2]);
  pastikan(s.namaAkun !== '', 'nama akun tertaut tampil');
  galat(api('simpanKaryawan', token, { nama: 'budi', tarifS1: 1 }), 'VALIDASI'); // nama unik, tak peka huruf besar
  galat(api('simpanKaryawan', token, { nama: 'Orang Lain', username: 'siti' }), 'VALIDASI'); // akun sudah tertaut
  galat(api('simpanKaryawan', token, { nama: 'Hantu', username: 'tidak-ada' }), 'VALIDASI');
  galat(api('simpanKaryawan', token, { nama: '' }), 'VALIDASI');
  galat(api('simpanKaryawan', token, { nama: 'Minus', tarifS1: -5 }), 'VALIDASI');
  galat(api('simpanKaryawan', token, { nama: 'Huruf', tarifLembur: 'abc' }), 'VALIDASI');
  galat(api('simpanKaryawan', token, { id: 'KRY-099', nama: 'Tak Ada' }), 'TIDAK_ADA');
  sama(barisData('Karyawan').length, 2, 'penolakan tidak menulis apa pun');
  const u = ok(api('simpanKaryawan', token, { id: 'KRY-001', nama: 'Budi', tarifS1: '55000.4', tarifS2: 60000, tarifLembur: 10000, aktif: true }));
  sama([u.id, u.tarifS1], ['KRY-001', 55000]);
  ok(api('simpanKaryawan', token, { id: 'KRY-001', nama: 'Budi', tarifS1: 50000, tarifS2: 60000, tarifLembur: 10000 })); // kembali
  sama(barisData('Karyawan').length, 2, 'ubah tidak menambah baris');
  const c = ok(api('simpanKaryawan', token, { nama: 'Cahyo', tarifS1: 1000 }));
  sama(c.id, 'KRY-003');
  const h = ok(api('hapusKaryawan', token, 'KRY-003'));
  sama([h.dihapus, h.dinonaktifkan], [true, false]);
  sama(ok(api('listKaryawan', token)).baris.map((x) => x.id), ['KRY-001', 'KRY-002']);
  sama(barisData('Karyawan').length, 2, 'baris terhapus dari sheet');
  galat(api('hapusKaryawan', token, 'KRY-003'), 'TIDAK_ADA');
  pastikan(P.sheet('Karyawan'), 'sheet dibuat saat ditulis');
  const info = ok(api('listKaryawan', token));
  sama(info.adaAbsen, false);
  pastikan(info.pengguna.some((p) => p.username === 'siti'), 'daftar akun untuk ditautkan');
});

uji('[F17] Absen: upsert, hapus bila nol, nominal tetap saat tarif berubah, validasi all-or-nothing', () => {
  const hari = hariIniUji();
  const kemarin = geserUji(hari, -1);
  const d0 = ok(api('absenHarian', token, kemarin));
  sama(d0.baris.map((x) => x.nama), ['Budi', 'Siti Aminah']);
  sama([d0.total, d0.baris[0].tersimpan, d0.baris[0].tarif], [0, false, { s1: 50000, s2: 60000, lembur: 10000 }]);
  const r = ok(api('simpanAbsen', token, kemarin, [
    { karyawan: 'KRY-001', s1: 1, s2: 1, lembur: 2, keterangan: 'ramai' }, { karyawan: 'KRY-002', s1: 1, s2: 0, lembur: 0 }]));
  sama([r.baris[0].nominal, r.baris[1].nominal, r.total, r.tersimpan, r.dihapus], [130000, 45000, 175000, 2, 0]);
  sama(barisData('Absen').length, 2);
  const idBudi = 'ABS-' + kemarin.replace(/-/g, '') + '-KRY-001';
  sama([absenSel(idBudi, 'Tanggal'), absenSel(idBudi, 'Karyawan'), absenSel(idBudi, 'Nominal'), absenSel(idBudi, 'Keterangan')], [kemarin, 'KRY-001', 130000, 'ramai']);
  pastikan(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(absenSel(idBudi, 'Dibuat')), 'waktu dibuat');
  // Tarif naik: absen lama tetap, simpan ulang tanpa perubahan jam mempertahankan nominal.
  ok(api('simpanKaryawan', token, { id: 'KRY-001', nama: 'Budi', tarifS1: 70000, tarifS2: 60000, tarifLembur: 10000 }));
  sama(ok(api('absenHarian', token, kemarin)).baris[0].nominal, 130000, 'tarif berubah tidak mengubah absen lama');
  const s2 = ok(api('simpanAbsen', token, kemarin, [{ karyawan: 'KRY-001', s1: 1, s2: 1, lembur: 2, keterangan: 'ramai sekali' }]));
  sama([s2.baris[0].nominal, s2.baris[0].keterangan, s2.baris[1].nominal], [130000, 'ramai sekali', 45000], 'nominal tetap; baris lain tidak tersentuh');
  sama(barisData('Absen').length, 2, 'upsert tidak menambah baris');
  // Jam berubah: nominal dihitung dari tarif terbaru.
  sama(ok(api('simpanAbsen', token, kemarin, [{ karyawan: 'KRY-001', s1: 1, s2: 1, lembur: 3 }])).baris[0].nominal, 70000 + 60000 + 30000);
  ok(api('simpanKaryawan', token, { id: 'KRY-001', nama: 'Budi', tarifS1: 50000, tarifS2: 60000, tarifLembur: 10000 })); // tarif kembali
  // Hari lain memakai tarif saat itu.
  const dua = geserUji(hari, -2);
  sama(ok(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 1 }])).baris[0].nominal, 50000);
  sama(barisData('Absen').length, 3);
  // Semua nol = hapus baris (sheet dipadatkan).
  const h = ok(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 0, s2: 0, lembur: 0 }]));
  sama([h.dihapus, h.tersimpan, h.total, h.baris[0].tersimpan], [1, 0, 0, false]);
  sama(barisData('Absen').length, 2);
  sama(P.sheet('Absen').getLastRow(), 3, 'tanpa baris kosong tersisa');
  // Baris nol untuk absen yang tidak ada = tidak berbuat apa-apa.
  sama(ok(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-002' }])).dihapus, 0);
  // Validasi: semua dicek dulu, tidak ada yang ditulis bila satu salah.
  const sebelum = JSON.stringify(barisData('Absen'));
  galat(api('simpanAbsen', token, geserUji(hari, 1), [{ karyawan: 'KRY-001', s1: 1 }]), 'VALIDASI'); // masa depan
  galat(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 1 }, { karyawan: 'KRY-002', lembur: 25 }]), 'VALIDASI');
  galat(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 1 }, { karyawan: 'KRY-002', lembur: -1 }]), 'VALIDASI');
  galat(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 1 }, { karyawan: 'KRY-404', s1: 1 }]), 'VALIDASI');
  galat(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 2 }]), 'VALIDASI');
  galat(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-001', s1: 1 }, { karyawan: 'KRY-001', s2: 1 }]), 'VALIDASI');
  galat(api('simpanAbsen', token, dua, []), 'VALIDASI');
  galat(api('simpanAbsen', token, '2026-02-30', [{ karyawan: 'KRY-001', s1: 1 }]), 'VALIDASI');
  galat(api('absenHarian', token, geserUji(hari, 1)), 'VALIDASI');
  sama(JSON.stringify(barisData('Absen')), sebelum, 'tidak ada yang tertulis');
  // Karyawan nonaktif: tidak muncul kecuali punya absen hari itu, dan tidak bisa absen baru.
  const siti = { id: 'KRY-002', nama: 'Siti Aminah', username: 'siti', tarifS1: 45000, tarifS2: 45000, tarifLembur: 8000 };
  ok(api('simpanKaryawan', token, Object.assign({}, siti, { aktif: false })));
  sama(ok(api('absenHarian', token, dua)).baris.map((x) => x.nama), ['Budi']);
  sama(ok(api('absenHarian', token, kemarin)).baris.map((x) => x.nama), ['Budi', 'Siti Aminah'], 'nonaktif tampil karena punya absen');
  galat(api('simpanAbsen', token, dua, [{ karyawan: 'KRY-002', s1: 1 }]), 'VALIDASI');
  // Karyawan yang sudah punya absen tidak dihapus, hanya dinonaktifkan.
  const x = ok(api('hapusKaryawan', token, 'KRY-002'));
  sama([x.dihapus, x.dinonaktifkan], [false, true]);
  pastikan(/dinonaktifkan/.test(x.pesan), x.pesan);
  const daftar = ok(api('listKaryawan', token));
  sama([daftar.baris.find((k) => k.id === 'KRY-002').aktif, daftar.adaAbsen], [false, true]);
  ok(api('simpanKaryawan', token, Object.assign({}, siti, { aktif: true })));
});

uji('[F17] Absen: usulan dari shift kasir (S1 sebelum 14:00, S2 sesudahnya, shift pagi panjang keduanya)', () => {
  const hari = hariIniUji();
  const tgl = geserUji(hari, -3);
  const tambahShift = (id, tanggal, jamBuka, jamTutup) => P.jalankan(`tambahObjek_(bacaHeader_(SHEET.SHIFT), [{ ID: '${id}', Kasir: 'siti', ` +
    `Buka: waktuDariTanggal_('${tanggal}', ${jamBuka}, 'Asia/Jakarta'), Tutup: waktuDariTanggal_('${tanggal}', ${jamTutup}, 'Asia/Jakarta'), Status: 'Tutup' }])`);
  sama(ok(api('absenHarian', token, tgl)).baris.map((b) => b.dariShift), [null, null], 'belum ada shift');
  tambahShift('SFT-F17-1', tgl, 8, 12);
  const a = ok(api('absenHarian', token, tgl));
  sama(a.baris.map((b) => [b.nama, b.dariShift]), [['Budi', null], ['Siti Aminah', { s1: 1, s2: 0 }]], 'Budi tak bertaut akun');
  tambahShift('SFT-F17-2', tgl, 15, 22);
  sama(ok(api('absenHarian', token, tgl)).baris[1].dariShift, { s1: 1, s2: 1 }, 'dua shift digabung');
  const tgl2 = geserUji(hari, -4);
  tambahShift('SFT-F17-3', tgl2, 9, 20);
  sama(ok(api('absenHarian', token, tgl2)).baris[1].dariShift, { s1: 1, s2: 1 }, 'shift pagi ditutup malam = S1 + S2');
  // Usulan tidak menulis apa pun.
  sama(barisData('Absen').filter((r) => r[1] === tgl || r[1] === tgl2).length, 0);
});

uji('[F17] Kasbon, kasbon kembali (tunai/potong gaji), bayar gaji: baris Kas berkelompok, laporan konsisten, bayar tidak dobel', () => {
  const hari = hariIniUji();
  const dari = geserUji(hari, -9);
  // Toko dari versi sebelum kolom Karyawan: dimigrasi otomatis saat Admin menulis kas karyawan.
  const sh = P.sheet('Kas');
  sh.data = sh.data.map((r) => r.slice(0, 11));
  pastikan(kolom('Kas', 'Karyawan') === -1, 'kolom Karyawan hilang');
  ok(api('listKas', token, { dari: geserUji(hari, -300) }));
  const e = ok(api('simpanKaryawan', token, { nama: 'Eni', tarifS1: 100000 }));
  sama(e.id, 'KRY-003');
  [4, 3, 2].forEach((n) => ok(api('simpanAbsen', token, geserUji(hari, -n), [{ karyawan: 'KRY-003', s1: 1 }])));
  const L0 = lapKeu(dari, hari);
  const dompetAkhir = (L) => L.dompet.map((d) => d.akhir);
  const dariEni = geserUji(hari, -4);

  // Validasi.
  galat(api('kasbon', token, { karyawan: 'KRY-003', jumlah: 0 }), 'VALIDASI');
  galat(api('kasbon', token, { karyawan: 'KRY-003', jumlah: 1000, dompet: 'Kantong' }), 'VALIDASI');
  galat(api('kasbon', token, { karyawan: 'KRY-003', jumlah: 1000, tanggal: geserUji(hari, 1) }), 'VALIDASI');
  galat(api('kasbon', token, { karyawan: 'KRY-404', jumlah: 1000 }), 'TIDAK_ADA');
  galat(api('kasbon', token, { jumlah: 1000 }), 'VALIDASI');
  galat(api('kasbonKembali', token, { karyawan: 'KRY-003', jumlah: 1 }), 'VALIDASI'); // belum punya kasbon
  galat(api('kasbonKembali', token, { karyawan: 'KRY-003', jumlah: 1, cara: 'CICIL' }), 'VALIDASI');
  sama(barisData('Kas').filter((r) => r[kolom('Kas', 'Karyawan')] === 'KRY-003').length, 0, 'penolakan tidak menulis');

  // Kasbon 100.000 tunai: kas turun, laba tetap, kasbon beredar.
  const kb = ok(api('kasbon', token, { karyawan: 'KRY-003', jumlah: 100000, keterangan: 'untuk berobat' }));
  sama([kb.entri.kategori, kb.entri.kelompok, kb.entri.jenis, kb.entri.dompet, kb.kasbonSaldo], ['Kasbon karyawan', 'KASBON', 'Keluar', 'Tunai', 100000]);
  sama([kasSel(kb.entri.id, 'Karyawan'), kasSel(kb.entri.id, 'Dompet'), kasSel(kb.entri.id, 'Status')], ['KRY-003', 'Tunai', '']);
  pastikan(/Kasbon Eni: untuk berobat/.test(kasSel(kb.entri.id, 'Keterangan')), 'keterangan memuat nama');
  const L1 = lapKeu(dari, hari);
  sama(L1.labaRugi.labaBersih, L0.labaRugi.labaBersih, 'kasbon bukan biaya');
  sama(L1.dompet[0].akhir, L0.dompet[0].akhir - 100000);
  sama(L1.ringkasan.kasbonBeredar, 100000);
  pastikan(L1.arusKas.kegiatan[0].baris.some((b) => b.label === 'Kasbon karyawan' && b.nilai === -100000), 'arus kas operasi');
  sama(L1.labaRugi.beban.some((b) => /Kasbon/.test(b.nama)), false);
  let rk = ok(api('rekapGaji', token, { dari: dariEni, sampai: hari }));
  let eni = rk.baris.find((b) => b.karyawan === 'KRY-003');
  sama([eni.s1, eni.gaji, eni.kasbon, eni.sisaGaji, eni.potongKasbon, eni.dibayarBersih], [3, 300000, 100000, 300000, 100000, 200000]);

  // Kembali tunai 20.000: kas naik, bukan pendapatan. Kembali melebihi saldo ditolak.
  galat(api('kasbonKembali', token, { karyawan: 'KRY-003', jumlah: 100001 }), 'VALIDASI');
  const kt = ok(api('kasbonKembali', token, { karyawan: 'KRY-003', jumlah: 20000, cara: 'TUNAI', dompet: 'Bank' }));
  sama([kt.entri.kelompok, kt.entri.jenis, kt.entri.dompet, kt.kasbonSaldo], ['KASBON_KEMBALI', 'Masuk', 'Bank', 80000]);
  const L2 = lapKeu(dari, hari);
  sama(L2.dompet[1].akhir, L1.dompet[1].akhir + 20000);
  sama([L2.labaRugi.labaBersih, L2.labaRugi.totalPendapatanLain], [L0.labaRugi.labaBersih, L0.labaRugi.totalPendapatanLain], 'bukan pendapatan');
  pastikan(L2.arusKas.kegiatan[0].baris.some((b) => b.label === 'Pengembalian kasbon' && b.nilai === 20000), 'arus kas masuk');

  // Kembali lewat potong gaji 10.000: tidak ada uang bergerak.
  const kg = ok(api('kasbonKembali', token, { karyawan: 'KRY-003', jumlah: 10000, cara: 'GAJI', dompet: 'Bank' }));
  sama([kg.entri.dompet, kg.entri.shift, kg.kasbonSaldo], ['Potong gaji', '', 70000], 'dompet diabaikan untuk cara GAJI');
  sama([kasSel(kg.entri.id, 'Dompet'), kasSel(kg.entri.id, 'Jenis'), kasSel(kg.entri.id, 'Kategori')], ['Potong gaji', 'Masuk', 'Kasbon dikembalikan']);
  const L3 = lapKeu(dari, hari);
  sama(dompetAkhir(L3), dompetAkhir(L2), 'potong gaji tidak menggeser dompet mana pun');
  sama([L3.ringkasan.kasMasuk, L3.ringkasan.kasKeluar, L3.labaRugi.labaBersih], [L2.ringkasan.kasMasuk, L2.ringkasan.kasKeluar, L2.labaRugi.labaBersih]);
  sama(L3.ringkasan.kasbonBeredar, 70000);
  pastikan(L3.pengeluaran.some((x) => x.id === kg.entri.id && x.dompet === 'Potong gaji'), 'tetap tampil di daftar kas');
  const ringkasKas = ok(api('listKas', token, { dari: hari, sampai: hari })).ringkas;
  const masukTunaiBank = barisData('Kas').filter((r) => r[kolom('Kas', 'Jenis')] === 'Masuk' && r[kolom('Kas', 'Status')] !== 'Batal' && r[kolom('Kas', 'Kategori')] !== 'Pindah uang' &&
    r[kolom('Kas', 'Dompet')] !== 'Potong gaji' && hariDari(r[kolom('Kas', 'Tanggal')]) === hari).reduce((t, r) => t + r[kolom('Kas', 'Jumlah')], 0);
  sama(ringkasKas.masuk, masukTunaiBank, 'ringkasan listKas tidak menghitung potong gaji');
  rk = ok(api('rekapGaji', token, { dari: dariEni, sampai: hari }));
  eni = rk.baris.find((b) => b.karyawan === 'KRY-003');
  sama([eni.sudahDibayar, eni.kasbon, eni.sisaGaji, eni.potongKasbon, eni.dibayarBersih], [10000, 70000, 290000, 70000, 220000]);
  const kasbonList = ok(api('saldoKasbon', token));
  sama(kasbonList.baris.find((b) => b.karyawan === 'KRY-003').saldo, 70000);
  sama(kasbonList.riwayat.filter((r) => r.karyawan === 'KRY-003').length, 3);

  // Bayar gaji periode: dua baris berpasangan, dihitung ulang di server.
  const gajiBelum0 = L3.ringkasan.gajiBelumDibayar;
  const p1 = ok(api('bayarGajiPeriode', token, { karyawan: 'KRY-003', dari: dariEni, sampai: hari, tanggal: hari, dompet: 'Bank' }));
  sama([p1.ditulis, p1.dibayar, p1.potongKasbon, p1.entri.length], [true, 220000, 70000, 2]);
  sama(p1.entri.map((x) => [x.kelompok, x.dompet, x.jumlah]), [['GAJI_BAYAR', 'Bank', 220000], ['KASBON_KEMBALI', 'Potong gaji', 70000]]);
  sama(kasSel(p1.entri[0].id, 'Ref'), kasSel(p1.entri[1].id, 'Ref'), 'berpasangan');
  pastikan(/@\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(kasSel(p1.entri[0].id, 'Ref')), 'Ref memuat periode');
  pastikan(/^Gaji Eni /.test(kasSel(p1.entri[0].id, 'Keterangan')), 'keterangan gaji');
  const L4 = lapKeu(dari, hari);
  sama(L4.dompet[1].akhir, L3.dompet[1].akhir - 220000, 'kas bank turun sebesar dibayar bersih');
  sama(L4.dompet[0].akhir, L3.dompet[0].akhir);
  sama(L4.labaRugi.labaBersih, L3.labaRugi.labaBersih, 'bayar gaji tidak mengubah laba');
  sama(L4.ringkasan.kasbonBeredar, 0);
  sama(L4.ringkasan.gajiBelumDibayar, gajiBelum0 - 290000, 'utang gaji Eni lunas (290.000 sesudah potongan 10.000 sebelumnya)');
  pastikan(L4.arusKas.kegiatan[0].baris.some((b) => b.label === 'Pembayaran gaji karyawan' && b.nilai <= -220000), 'arus kas bayar gaji');
  sama(L4.arusKas.kasAkhir, L4.arusKas.kasAwal + L4.arusKas.kenaikan);
  sama(L4.labaRugi.gajiAbsen, ok(api('rekapGaji', token, { dari: dari, sampai: hari })).total.gaji, 'laba rugi = total gaji rekap');

  // Panggilan kedua (klien basi): tidak menulis apa-apa.
  const jumlahKas = barisData('Kas').length;
  const p2 = ok(api('bayarGajiPeriode', token, { karyawan: 'KRY-003', dari: dariEni, sampai: hari, tanggal: hari, dompet: 'Bank' }));
  sama([p2.ditulis, p2.dibayar, p2.potongKasbon, p2.entri.length], [false, 0, 0, 0]);
  pastikan(/Tidak ada gaji/.test(p2.pesan), p2.pesan);
  sama(barisData('Kas').length, jumlahKas, 'tidak ada baris baru');
  rk = ok(api('rekapGaji', token, { dari: dariEni, sampai: hari }));
  eni = rk.baris.find((b) => b.karyawan === 'KRY-003');
  sama([eni.sudahDibayar, eni.sisaGaji, eni.potongKasbon, eni.dibayarBersih, eni.kasbon], [300000, 0, 0, 0, 0]);
  galat(api('bayarGajiPeriode', token, { karyawan: 'KRY-404', dari: dariEni, sampai: hari }), 'TIDAK_ADA');
  galat(api('bayarGajiPeriode', token, { karyawan: 'KRY-003', dari: hari, sampai: geserUji(hari, -1) }), 'VALIDASI');
  galat(api('bayarGajiPeriode', token, { karyawan: 'KRY-003', dari: dariEni, sampai: hari, dompet: 'Kantong' }), 'VALIDASI');

  // Pembatalan salah satu baris membatalkan pasangannya; gaji & kasbon kembali seperti semula.
  const b = ok(api('batalKas', token, p1.entri[0].id, 'salah dompet'));
  sama(b.ids.slice().sort(), p1.entri.map((x) => x.id).sort());
  rk = ok(api('rekapGaji', token, { dari: dariEni, sampai: hari }));
  eni = rk.baris.find((x) => x.karyawan === 'KRY-003');
  sama([eni.sudahDibayar, eni.kasbon, eni.dibayarBersih], [10000, 70000, 220000]);
  sama(dompetAkhir(lapKeu(dari, hari)), dompetAkhir(L3), 'kas kembali');
  // Bayar ulang setelah pembatalan.
  const p3 = ok(api('bayarGajiPeriode', token, { karyawan: 'KRY-003', dari: dariEni, sampai: hari }));
  sama([p3.ditulis, p3.dibayar, p3.potongKasbon, p3.entri[0].dompet], [true, 220000, 70000, 'Tunai'], 'bawaan dompet Tunai');
});

uji('[F17] Gaji dibayar sesudah periode berakhir tetap lunas untuk periodenya (tak bayar ganda); bayar manual; nonaktif', () => {
  const hari = hariIniUji();
  const sampai = geserUji(hari, -2);
  const dari = geserUji(hari, -4);
  const f = ok(api('simpanKaryawan', token, { nama: 'Fajar', tarifS1: 80000 }));
  ok(api('simpanAbsen', token, geserUji(hari, -3), [{ karyawan: f.id, s1: 1 }]));
  const bayar = () => ok(api('bayarGajiPeriode', token, { karyawan: f.id, dari: dari, sampai: sampai, tanggal: hari, dompet: 'Bank' }));
  sama([bayar().ditulis, bayar().ditulis], [true, false], 'tanggal bayar di luar periode tidak membuat bayar ganda');
  const r = ok(api('rekapGaji', token, { dari: dari, sampai: sampai })).baris.find((b) => b.karyawan === f.id);
  sama([r.gaji, r.sudahDibayar, r.dibayarBersih], [80000, 80000, 0]);
  const lebar = ok(api('rekapGaji', token, { dari: geserUji(hari, -9), sampai: hari })).baris.find((b) => b.karyawan === f.id);
  sama([lebar.sudahDibayar, lebar.dibayarBersih], [80000, 0], 'periode lain yang memuat akhir periode bayar juga lunas');
  // Bayar gaji manual (uang muka) tercatat sebagai GAJI_BAYAR di tanggal kas dan mengurangi sisa.
  const m = ok(api('bayarGaji', token, { karyawan: f.id, jumlah: 5000, dompet: 'Bank', keterangan: 'uang muka' }));
  sama([m.entri.kelompok, m.entri.dompet, m.entri.ref], ['GAJI_BAYAR', 'Bank', '']);
  sama(ok(api('rekapGaji', token, { dari: geserUji(hari, -9), sampai: hari })).baris.find((b) => b.karyawan === f.id).dibayarBersih, -5000, 'kelebihan bayar tampak negatif');
  const n = ok(api('bayarGajiPeriode', token, { karyawan: f.id, dari: geserUji(hari, -9), sampai: hari }));
  sama([n.ditulis, n.dibayar], [false, 0], 'kelebihan bayar tidak menulis baris');
  // Sudah punya kas: tidak dihapus, hanya dinonaktifkan; tidak bisa diberi kasbon.
  const x = ok(api('hapusKaryawan', token, f.id));
  sama([x.dihapus, x.dinonaktifkan], [false, true]);
  sama(ok(api('listKaryawan', token)).baris.find((k) => k.id === f.id).aktif, false);
  galat(api('kasbon', token, { karyawan: f.id, jumlah: 1000 }), 'VALIDASI');
});

uji('[F17] Rekap laci shift: kasbon tunai ikut laci Admin, potong gaji & dompet Bank tidak', () => {
  const hari = hariIniUji();
  pastikan(!ok(api('infoShift', token)).shift, 'Admin belum punya shift terbuka');
  const s = ok(api('bukaShift', token, { modalAwal: 100000 }));
  const g = ok(api('simpanKaryawan', token, { nama: 'Gita', tarifS1: 10000 }));
  const k1 = ok(api('kasbon', token, { karyawan: g.id, jumlah: 5000 }));
  sama(k1.entri.shift, s.id, 'kasbon tunai hari ini keluar dari laci shift');
  ok(api('kasbon', token, { karyawan: g.id, jumlah: 7000, dompet: 'Bank' }));
  ok(api('kasbonKembali', token, { karyawan: g.id, jumlah: 2000, cara: 'GAJI' }));
  let info = ok(api('infoShift', token)).shift;
  sama([info.kasKeluar, info.kasMasuk, info.kasSeharusnya], [5000, 0, 95000], 'Bank & potong gaji tidak mengubah laci');
  ok(api('kasbonKembali', token, { karyawan: g.id, jumlah: 1000, cara: 'TUNAI' }));
  info = ok(api('infoShift', token)).shift;
  sama([info.kasKeluar, info.kasMasuk, info.kasSeharusnya], [5000, 1000, 96000]);
  const mundur = ok(api('kasbon', token, { karyawan: g.id, jumlah: 3000, tanggal: geserUji(hari, -1) }));
  sama(mundur.entri.shift, '', 'bertanggal mundur tidak ikut laci');
  const tutup = ok(api('tutupShift', token, { kasFisik: 96000 }));
  sama([tutup.kasSeharusnya, tutup.selisih], [96000, 0]);
  sama(ok(api('saldoKasbon', token)).baris.find((b) => b.karyawan === g.id).saldo, 5000 + 7000 + 3000 - 2000 - 1000);
});

uji('[F17] Beranda "Perlu tindakan": gaji belum dibayar (info) menuju Karyawan, hilang setelah semua dibayar; kontrak laporan utuh', () => {
  const hari = hariIniUji();
  const dari = geserUji(hari, -9);
  const butir = () => ok(api('dashboard', token)).perhatian.find((x) => x.jenis === 'gaji');
  const p = butir();
  pastikan(p && p.tingkat === 'info' && p.tujuan === 'karyawan' && /^Gaji belum dibayar Rp /.test(p.judul), JSON.stringify(p));
  const rk = ok(api('rekapGaji', token, { dari: dari, sampai: hari }));
  rk.baris.filter((b) => b.dibayarBersih > 0).forEach((b) => ok(api('bayarGajiPeriode', token, { karyawan: b.karyawan, dari: dari, sampai: hari, dompet: 'Bank' })));
  sama(butir(), undefined, 'hilang setelah semua dibayar');
  const L = lapKeu(dari, hari);
  // Tinggal kelebihan: uang muka Fajar 5.000 dan potong gaji Gita 2.000 (belum ada gajinya) → utang gaji −7.000.
  sama(L.ringkasan.gajiBelumDibayar, -7000);
  pastikan(L.labaRugi.beban.some((b) => b.nama === 'Gaji karyawan (dari absen)'), 'beban gaji dari absen');
  sama(L.arusKas.kasAkhir, L.arusKas.kasAwal + L.arusKas.kenaikan);
  sama(L.arusKas.kegiatan.reduce((s, k) => s + k.total, 0), L.arusKas.kenaikan);
  sama(L.ringkasan.kasMasuk - L.ringkasan.kasKeluar, L.arusKas.kenaikan);
  sama(L.dompet.reduce((s, d) => s + d.akhir, 0), L.ringkasan.saldoKasAkhir);
  sama(L.rincian.reduce((s, r) => s + r.labaBersih, 0), L.labaRugi.labaBersih, 'rincian menjumlah ke laba');
  sama(L.labaRugi.totalBeban, L.labaRugi.beban.reduce((s, x) => s + x.nilai, 0) + L.labaRugi.potonganMdr);
  sama(Object.keys(L), ['periode', 'toko', 'ringkasan', 'labaRugi', 'arusKas', 'dompet', 'penjualanPerMetode', 'rincian', 'pengeluaran', 'catatan', 'neraca', 'jurnal', 'jurnalPenuh', 'persediaanFisik'], 'kontrak lama utuh');
  pastikan(L.catatan.some((c) => /absen/.test(c)), 'catatan gaji dari absen');
  ok(api('eksporLaporan', token, { dari: dari, sampai: hari })); // ekspor lama tetap jalan dengan kategori karyawan
});

uji('[F17] Semua API karyawan, absen, gaji & kasbon khusus Admin (Kasir AKSES_DITOLAK); kategori sistem tak bisa dipilih', () => {
  API_KARYAWAN_ADMIN.forEach(([f, ...a]) => { galat(api(f, tokenSiti, ...a), 'AKSES_DITOLAK'); });
  galat(api('catatKas', tokenSiti, { jenis: 'Keluar', kategori: 'Kasbon karyawan', jumlah: 1000 }), 'VALIDASI');
  galat(api('catatKas', token, { jenis: 'Keluar', kategori: 'Bayar gaji karyawan', jumlah: 1000 }), 'VALIDASI');
  const info = ok(api('infoShift', tokenSiti));
  pastikan(!info.kategoriKas.some((k) => /karyawan|Kasbon/.test(k.nama) && k.kelompok !== 'BEBAN'), 'kategori sistem tidak ditawarkan');
  pastikan(!JSON.stringify(info.kategori).includes('Kasbon'), 'bentuk lama pun tidak');
});

uji('[F18] Jurnal otomatis & neraca: seimbang setelah void & batal kas, konsisten dengan laporan, kontrak field baru, Kasir ditolak', () => {
  const hari = hariIniUji();
  // Saldo awal persediaan (kunci lain, termasuk saldo awal kas, tetap).
  const atur = ok(api('getPengaturan', token));
  sama(atur.saldoAwalPersediaan, 0, 'bawaan');
  galat(api('simpanPengaturan', token, Object.assign({}, atur, { saldoAwalPersediaan: -1 })), 'VALIDASI');
  const baru = ok(api('simpanPengaturan', token, Object.assign({}, atur, { saldoAwalPersediaan: 200000 })));
  sama([baru.saldoAwalPersediaan, baru.saldoAwalTunai, baru.tanggalMulaiKeuangan], [200000, atur.saldoAwalTunai, atur.tanggalMulaiKeuangan]);
  // Berbagai kejadian: penjualan (tunai, QRIS), void, belanja stok, aset, prive, modal, pindah uang, kas lalu dibatalkan.
  ok(api('simpanItem', token, { nama: 'Barang Uji F18', tipe: 'Barang', hargaJual: 10000, hargaBeli: 6000, stokAwal: 100, lacak: true }));
  const idBarang = ok(api('listItem', token, { q: 'Barang Uji F18' }))[0].id;
  const jual = (qty, metode) => ok(api('buatTransaksi', token, { items: [{ idItem: idBarang, qty }], metode, bayar: metode === 'Tunai' ? qty * 20000 : undefined }));
  jual(3, 'Tunai');
  const q = jual(2, 'QRIS');
  const dibatalkan = jual(4, 'Tunai');
  ok(api('voidTransaksi', token, dibatalkan.noNota, 'uji F18'));
  const kas = (jenis, kategori, jumlah, dompet) => ok(api('catatKas', token, { jenis, kategori, jumlah, dompet, keterangan: 'uji F18' }));
  kas('Keluar', 'Belanja stok & bahan', 45000, 'Tunai');
  kas('Keluar', 'Perlengkapan & peralatan', 35000, 'Bank');
  kas('Keluar', 'Ambil uang pemilik', 20000, 'Tunai');
  kas('Masuk', 'Tambahan modal', 60000, 'Bank');
  kas('Keluar', 'Listrik, air & internet', 15000, 'Bank');
  const salah = kas('Keluar', 'Sewa tempat', 99000, 'Tunai');
  ok(api('batalKas', token, salah.id, 'salah catat'));
  ok(api('pindahUang', token, { dari: 'Tunai', ke: 'Bank', jumlah: 12000 }));
  const pindahBatal = ok(api('pindahUang', token, { dari: 'Bank', ke: 'Tunai', jumlah: 8000 }));
  ok(api('batalKas', token, pindahBatal.ref, 'salah pindah'));
  ok(api('simpanCocokkan', token, [{ tanggal: hari, metode: 'QRIS', diterima: q.total - 500 }]));

  const periodik = [[geserUji(hari, -9), hari], [hari, hari], [geserUji(hari, -3), hari], [geserUji(hari, -60), hari]];
  periodik.forEach(([dari, sampai]) => {
    const L = lapKeu(dari, sampai);
    const pesan = ' (' + dari + '..' + sampai + ')';
    const N = L.neraca;
    sama([N.seimbang, N.selisih, N.tanggal], [true, 0, sampai], 'neraca seimbang' + pesan);
    sama(N.totalAset, N.totalKewajiban + N.totalModal, 'aset = kewajiban + modal' + pesan);
    // Konsistensi dengan laporan.
    const aset = (akun) => { const a = N.aset.find((x) => x.akun === akun); return a ? a.nilai : 0; };
    sama([aset('KAS_TUNAI'), aset('BANK')], L.dompet.map((d) => d.akhir), 'kas & bank = dompet' + pesan);
    const gaji = N.kewajiban.find((x) => x.akun === 'UTANG_GAJI');
    sama(gaji ? gaji.nilai : 0, L.ringkasan.gajiBelumDibayar, 'utang gaji' + pesan);
    sama(aset('KASBON'), L.ringkasan.kasbonBeredar, 'kasbon' + pesan);
    sama(N.modal[N.modal.length - 1].nilai, L.labaRugi.labaBersih, 'laba periode ini' + pesan);
    let laba = 0;
    L.jurnal.forEach((e) => {
      sama(e.baris.reduce((s, b) => s + b.d, 0), e.baris.reduce((s, b) => s + b.k, 0), 'entri seimbang ' + e.sumber + ' ' + e.ref);
      pastikan(e.tanggal >= dari && e.tanggal <= sampai, 'entri di luar periode ' + e.tanggal);
      e.baris.forEach((b) => { if (/^(PENJUALAN|HPP|BEBAN:|PDPT_LAIN:)/.test(b.akun)) laba += b.k - b.d; });
    });
    if (!L.jurnalPenuh) sama(laba, L.labaRugi.labaBersih, 'laba dari jurnal' + pesan);
  });

  const L = lapKeu(geserUji(hari, -9), hari);
  // Kontrak: field lama tetap, field baru ditambahkan.
  sama(Object.keys(L), ['periode', 'toko', 'ringkasan', 'labaRugi', 'arusKas', 'dompet', 'penjualanPerMetode', 'rincian', 'pengeluaran', 'catatan', 'neraca', 'jurnal', 'jurnalPenuh', 'persediaanFisik']);
  sama(Object.keys(L.neraca), ['tanggal', 'aset', 'totalAset', 'kewajiban', 'totalKewajiban', 'modal', 'totalModal', 'seimbang', 'selisih']);
  sama(L.neraca.aset.slice(0, 2).map((a) => a.akun), ['KAS_TUNAI', 'BANK']);
  sama(L.neraca.modal.map((m) => m.nama).filter((n) => n === 'Modal pemilik' || n === 'Laba periode ini'), ['Modal pemilik', 'Laba periode ini']);
  sama(Object.keys(L.jurnal[0]), ['tanggal', 'sumber', 'ref', 'keterangan', 'baris']);
  sama(Object.keys(L.jurnal[0].baris[0]), ['akun', 'nama', 'd', 'k']);
  sama(Object.keys(L.persediaanFisik), ['nilai', 'selisih']);
  pastikan(L.jurnal.every((e, i, arr) => i === 0 || arr[i - 1].tanggal <= e.tanggal), 'jurnal terurut tanggal');
  pastikan(!JSON.stringify(L.jurnal).includes('null') && typeof L.jurnal[0].tanggal === 'string', 'tidak ada Date/null di jurnal');
  // Saldo awal persediaan masuk neraca; void & kas batal tidak ada di jurnal.
  const sumber = (s) => L.jurnal.filter((e) => e.sumber === s);
  const saldoAwal = lapKeu(geserUji(hari, -10), hari).jurnal.find((e) => e.sumber === 'SALDO_AWAL'); // tanggalnya = tanggal mulai pembukuan
  sama(saldoAwal.baris.find((b) => b.akun === 'PERSEDIAAN').d, 200000);
  pastikan(!L.jurnal.some((e) => e.ref === salah.id || e.ref === dibatalkan.noNota), 'kas batal & nota void tidak dijurnal');
  sama(sumber('PINDAH').length, 1, 'pindah uang aktif satu entri, yang batal tidak ada');
  sama(sumber('MDR').map((e) => e.baris[0].d).reduce((a, b) => a + b, 0), L.labaRugi.potonganMdr, 'MDR dari cocokkan');
  pastikan(L.labaRugi.potonganMdr >= 500, 'potongan QRIS tercatat');
  // Persediaan: pembukuan (saldo awal + belanja − HPP) vs stok fisik; selisih = fisik − pembukuan.
  const buku = L.neraca.aset.find((a) => a.akun === 'PERSEDIAAN').nilai;
  const fisik = ok(api('ringkasPersediaan', token)).nilai;
  sama([L.persediaanFisik.nilai, L.persediaanFisik.selisih], [fisik, fisik - buku]);
  // Kasir ditolak (API tidak berubah: laporanKeuangan khusus Admin).
  galat(api('laporanKeuangan', tokenSiti, { dari: hari, sampai: hari }), 'AKSES_DITOLAK');
});

uji('[F19] Setor pajak penjualan: kategori kelompok PAJAK, bukan biaya, utang pajak turun, neraca seimbang', () => {
  const hari = hariIniUji();
  const info = ok(api('infoShift', token));
  pastikan(info.kategoriKas.some((k) => k.nama === 'Setor pajak penjualan' && k.jenis === 'Keluar' && k.kelompok === 'PAJAK'), 'kategori ditawarkan');
  const sebelum = lapKeu(geserUji(hari, -9), hari);
  const kas0 = sebelum.dompet[1].akhir;
  const setor = ok(api('catatKas', token, { jenis: 'Keluar', kategori: 'Setor pajak penjualan', jumlah: 1500, dompet: 'Bank', keterangan: 'uji F19' }));
  sama(setor.kelompok, 'PAJAK');
  const L = lapKeu(geserUji(hari, -9), hari);
  sama(L.labaRugi.labaBersih, sebelum.labaRugi.labaBersih, 'laba tidak berubah');
  sama(L.dompet[1].akhir, kas0 - 1500, 'kas bank berkurang');
  sama(L.ringkasan.pajakBelumDisetor, sebelum.ringkasan.pajakBelumDisetor - 1500, 'utang pajak turun');
  const pj = L.neraca.kewajiban.find((x) => x.akun === 'PAJAK');
  sama(pj ? pj.nilai : 0, L.ringkasan.pajakBelumDisetor, 'sama dengan neraca');
  sama([L.neraca.seimbang, L.neraca.selisih], [true, 0]);
  const operasi = L.arusKas.kegiatan.find((k) => k.kode === 'OPERASI');
  sama(operasi.baris.find((b) => b.label === 'Setor pajak penjualan').nilai, -1500);
  sama(L.jurnal.find((e) => e.ref === setor.id).baris.map((b) => b.akun), ['PAJAK', 'BANK']);
});

uji('Tes logika murni (jalankanTes) lulus semua', () => {
  const h = P.jalankan('jalankanTes()');
  pastikan(/ 0 gagal/.test(h), h);
});

console.log('\n' + lulus + ' lulus, ' + gagal.length + ' gagal');
process.exit(gagal.length ? 1 : 0);
