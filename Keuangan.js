/**
 * Keuangan.js — laporan keuangan (laba rugi, arus kas, dompet), pindah uang, batal kas, dan cocokkan uang masuk
 * penjualan QRIS/Transfer. Khusus Admin. Perhitungan murni ada di Logika.js (hitungLaporanKeuangan_, susunCocokkan_);
 * file ini hanya membaca sheet sekali per panggilan dan menulis di dalam kunci.
 */

/** Laporan keuangan dari..sampai (maks 366 hari). Bentuk hasil: lihat docs/API.md (hitungLaporanKeuangan_). */
function laporanKeuangan(token, rentang) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const atur = bacaPengaturan_();
    const tz = zonaWaktu_(atur);
    const f = rentang || {};
    const r = rentangLaporan_(f.dari, f.sampai, hariIni_(tz));
    const keu = keuanganDariPengaturan_(atur);
    // Kas awal butuh seluruh riwayat sejak tanggal mulai pembukuan (atau sejak awal bila kosong).
    let bacaDari = keu.tanggalMulaiKeuangan || '1970-01-01';
    if (bacaDari > r.sampai) bacaDari = r.sampai;
    const luas = { dari: bacaDari, sampai: r.sampai };
    // Detail (HPP) dibaca sejak awal pembukuan: jurnal & neraca butuh HPP seluruh riwayat untuk saldo persediaan dan laba ditahan.
    const jual = kumpulkanPenjualan_(luas, tz, { detailDari: luas.dari });
    const toko = infoToko_(atur);
    return hitungLaporanKeuangan_({
      toko: { nama: toko.nama, alamat: toko.alamat, telepon: toko.telepon },
      mulai: keu.tanggalMulaiKeuangan,
      saldoAwal: { Tunai: keu.saldoAwalTunai, Bank: keu.saldoAwalBank, Persediaan: keu.saldoAwalPersediaan },
      trx: jual.trx,
      detail: jual.detail,
      kas: kumpulkanKas_(luas, tz, true),
      cocokkan: bacaCocokkan_(tz).entri,
      absen: bacaAbsen_(tz).baris,
      persediaanFisik: hitungPersediaan_(daftarItemCache_()).nilai, // stok saat ini × harga beli, pembanding saldo persediaan pembukuan
    }, r.dari, r.sampai);
  });
}

/**
 * Pindah uang antar dompet: dua baris Kas (Keluar di dompet asal, Masuk di dompet tujuan), kategori sistem "Pindah uang",
 * kelompok PINDAH, Ref sama. Tidak memengaruhi laba maupun total kas.
 * input: {dari:'Tunai'|'Bank', ke, jumlah, tanggal?, keterangan?}
 */
function pindahUang(token, input) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) {
    const toko = infoToko_(bacaPengaturan_());
    const tz = toko.zonaWaktu;
    const hari = hariIni_(tz);
    const p = normalisasiPindahUang_(input, hari);
    return denganKunci_(function () {
      const sekarang = new Date();
      const waktu = p.tanggal && p.tanggal < hari ? waktuDariTanggal_(p.tanggal, 12, tz) : sekarang;
      const idKeluar = nomorUrut_('KAS_URUT', 'KAS', sekarang, tz);
      const idMasuk = nomorUrut_('KAS_URUT', 'KAS', sekarang, tz);
      const ket = p.keterangan || 'Pindah uang ' + p.dari + ' ke ' + p.ke;
      const dasar = { Tanggal: waktu, Kategori: KATEGORI_PINDAH_UANG, Jumlah: p.jumlah, Keterangan: amanSel_(ket), User: sesi.u, Shift: '', Ref: idKeluar };
      tambahObjek_(tabelKasTulis_(), [
        Object.assign({ ID: idKeluar, Jenis: 'Keluar', Dompet: p.dari }, dasar),
        Object.assign({ ID: idMasuk, Jenis: 'Masuk', Dompet: p.ke }, dasar),
      ]);
      const entri = function (id, jenis, dompet) {
        return {
          id: id, tanggal: formatWaktu_(waktu, tz), jenis: jenis, kategori: KATEGORI_PINDAH_UANG, kelompok: 'PINDAH', dompet: dompet,
          jumlah: p.jumlah, keterangan: ket, user: sesi.u, shift: '', status: 'Aktif', ref: idKeluar,
        };
      };
      return { ref: idKeluar, dari: p.dari, ke: p.ke, jumlah: p.jumlah, baris: [entri(idKeluar, 'Keluar', p.dari), entri(idMasuk, 'Masuk', p.ke)] };
    });
  });
}

/**
 * Batalkan entri kas (tidak dihapus): Status 'Batal', alasan ditambahkan ke Keterangan. Pasangan pindah uang ikut batal.
 * Rekap shift yang sudah ditutup (snapshot di sheet Shift) tidak berubah.
 */
function batalKas(token, id, alasan) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) {
    const idKas = teksBersih_(id, 40, 'ID kas', true);
    const sebab = teksBersih_(alasan, 150, 'Alasan', true);
    return denganKunci_(function () {
      tabelKasTulis_(); // migrasi kolom Status bila toko lama
      const t = bacaTabel_(SHEET.KAS);
      const sel = function (r, nama) { return String(selKas_(t, r, nama)).trim(); };
      const idx = t.baris.findIndex(function (r) { return String(r[t.kol.ID]).trim() === idKas; });
      if (idx === -1) throw galat_('TIDAK_ADA', 'Entri kas ' + idKas + ' tidak ditemukan.');
      if (sel(t.baris[idx], 'Status') === 'Batal') throw galat_('VALIDASI', 'Entri kas ' + idKas + ' sudah dibatalkan.');
      const ref = sel(t.baris[idx], 'Ref');
      const sasaran = [];
      t.baris.forEach(function (r, i) {
        if (i === idx || (ref && sel(r, 'Ref') === ref)) sasaran.push(i);
      });
      const catatan = 'Batal: ' + sebab + ' (oleh ' + sesi.u + ')';
      const ids = [];
      sasaran.forEach(function (i) {
        const lama = String(t.baris[i][t.kol.Keterangan] || '');
        // Satu panggilan tulis per baris sasaran (maks 2 baris: entri dan pasangannya).
        tulisBaris_(t, i, keBaris_(t, { Status: 'Batal', Keterangan: amanSel_(lama ? lama + ' | ' + catatan : catatan) }, t.baris[i]));
        ids.push(String(t.baris[i][t.kol.ID]).trim());
      });
      return { id: idKas, ids: ids, status: 'Batal' };
    });
  });
}

/**
 * Daftar penjualan non-tunai per hari × metode untuk dicocokkan dengan uang yang benar-benar masuk.
 * filter: {dari?, sampai?} (bawaan 31 hari terakhir). `belum` = jumlah baris berstatus 'belum' atau 'berubah'.
 */
function daftarCocokkan(token, filter) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const f = filter || {};
    const tz = zonaWaktu_(bacaPengaturan_());
    const hari = hariIni_(tz);
    const sampai = f.sampai ? String(f.sampai) : hari;
    const dari = f.dari ? String(f.dari) : validTanggal_(sampai) ? geserHari_(sampai, -30) : sampai;
    const r = rentangLaporan_(dari, sampai, hari);
    const jual = kumpulkanPenjualan_(r, tz, { detailDari: '9999-12-31' });
    const baris = susunCocokkan_(agregatPenjualanNonTunai_(jual.trx), bacaCocokkan_(tz).entri);
    return {
      baris: baris,
      belum: baris.filter(function (b) { return b.status !== 'cocok'; }).length,
      totalPotongan: baris.reduce(function (s, b) { return s + (b.potongan || 0); }, 0),
      rentang: r,
    };
  });
}

/**
 * Simpan uang yang benar-benar diterima per hari × metode: [{tanggal, metode, diterima}].
 * Semua baris divalidasi dulu (0 ≤ diterima ≤ penjualan hari itu), baru ditulis (upsert), semuanya atau tidak sama sekali.
 */
function simpanCocokkan(token, daftar) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) {
    const tz = zonaWaktu_(bacaPengaturan_());
    const hari = hariIni_(tz);
    const item = normalisasiCocokkan_(daftar, hari);
    const tanggal = item.map(function (b) { return b.tanggal; }).sort();
    const r = rentangLaporan_(tanggal[0], tanggal[tanggal.length - 1], hari);
    return denganKunci_(function () {
      const jual = kumpulkanPenjualan_(r, tz, { detailDari: '9999-12-31' });
      const penjualan = {};
      agregatPenjualanNonTunai_(jual.trx).forEach(function (a) { penjualan[a.tanggal + '|' + a.metode] = a.penjualan; });
      const bersih = item.map(function (b, i) {
        const p = penjualan[b.tanggal + '|' + b.metode];
        const no = 'Baris ' + (i + 1) + ': ';
        if (!p) throw galat_('VALIDASI', no + 'tidak ada penjualan ' + b.metode + ' pada ' + b.tanggal + '.');
        if (b.diterima > p) throw galat_('VALIDASI', no + 'uang diterima (' + formatRupiahTeks_(b.diterima) + ') melebihi penjualan (' + formatRupiahTeks_(p) + ').');
        return { tanggal: b.tanggal, metode: b.metode, penjualan: p, diterima: b.diterima, potongan: p - b.diterima };
      });

      pastikanSheet_(SHEET.COCOKKAN);
      const t = bacaTabel_(SHEET.COCOKKAN);
      const posisi = {};
      t.baris.forEach(function (row, i) {
        const k = tanggalCocokkan_(row[t.kol.Tanggal], tz) + '|' + String(row[t.kol.Metode]).trim();
        if (k !== '|') posisi[k] = i;
      });
      const dicatat = formatWaktu_(new Date(), tz);
      const baru = [];
      let diubah = false;
      bersih.forEach(function (b) {
        const nilai = { Tanggal: b.tanggal, Metode: b.metode, Penjualan: b.penjualan, Diterima: b.diterima, Potongan: b.potongan, User: sesi.u, Dicatat: dicatat };
        const i = posisi[b.tanggal + '|' + b.metode];
        if (i === undefined) {
          baru.push(Object.keys(nilai).reduce(function (o, k) { o[k] = typeof nilai[k] === 'string' ? amanSel_(nilai[k]) : nilai[k]; return o; }, {}));
        } else {
          // Nilai mentah (tanpa apostrof): tulisSemuaBaris_ melindungi teks sekali.
          Object.keys(nilai).forEach(function (k) { t.baris[i][t.kol[k]] = nilai[k]; });
          diubah = true;
        }
      });
      if (diubah) tulisSemuaBaris_(t);
      tambahObjek_(t, baru);
      return { tersimpan: bersih.length, baris: bersih, totalPotongan: bersih.reduce(function (s, b) { return s + b.potongan; }, 0) };
    });
  });
}

// ---------- Internal ----------

/** Jumlah baris hari × metode non-tunai yang belum/berubah dicocokkan dalam 31 hari terakhir (untuk "Perlu tindakan"). */
function jumlahBelumCocok_(tz, hari) {
  const r = { dari: geserHari_(hari, -30), sampai: hari };
  const jual = kumpulkanPenjualan_(r, tz, { detailDari: '9999-12-31' });
  return susunCocokkan_(agregatPenjualanNonTunai_(jual.trx), bacaCocokkan_(tz).entri)
    .filter(function (b) { return b.status !== 'cocok'; }).length;
}

function tanggalCocokkan_(v, tz) {
  return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').trim().slice(0, 10);
}

/** Isi sheet Cocokkan (kecil, dibaca penuh); sheet belum ada (toko lama) = kosong. */
function bacaCocokkan_(tz) {
  const t = bacaTabelBilaAda_(SHEET.COCOKKAN);
  const entri = [];
  if (t) {
    t.baris.forEach(function (r) {
      const tanggal = tanggalCocokkan_(r[t.kol.Tanggal], tz);
      if (!tanggal) return;
      entri.push({ tanggal: tanggal, metode: String(r[t.kol.Metode]).trim(), penjualan: angka_(r[t.kol.Penjualan]), diterima: angka_(r[t.kol.Diterima]) });
    });
  }
  return { tabel: t, entri: entri };
}
