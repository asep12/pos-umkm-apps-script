/**
 * Karyawan.js — data karyawan, absen harian (S1, S2, lembur), rekap & pembayaran gaji, kasbon. Khusus Admin.
 * Perhitungan murni ada di Logika.js (rekapGaji_, ringkasanGaji_, usulanAbsenDariShift_, ...); file ini membaca sheet
 * sekali per panggilan dan menulis di dalam kunci. Pembayaran/kasbon ditulis sebagai baris Kas berkelompok
 * GAJI_BAYAR / KASBON / KASBON_KEMBALI, jadi bisa dibatalkan lewat batalKas dan ikut laporan keuangan.
 */

// ---------- Karyawan ----------

/** Daftar karyawan + akun pengguna yang bisa ditautkan. adaAbsen = toko ini sudah memakai absen. */
function listKaryawan(token) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const kar = bacaKaryawan_();
    const pengguna = petaPengguna_();
    const abs = bacaAbsen_(zonaWaktu_(bacaPengaturan_()));
    return {
      baris: kar.daftar.slice().sort(urutKaryawan_).map(function (k) { return karyawanUntukKlien_(k, pengguna); }),
      pengguna: Object.keys(pengguna).map(function (u) { return pengguna[u]; }).filter(function (p) { return p.aktif; })
        .map(function (p) { return { username: p.username, nama: p.nama, role: p.role }; }),
      adaAbsen: abs.baris.length > 0,
    };
  });
}

/** Tambah (tanpa id) atau ubah (dengan id) karyawan. Nama wajib & unik; akun pengguna opsional & hanya untuk satu karyawan. */
function simpanKaryawan(token, k) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const d = normalisasiKaryawan_(k);
    const pengguna = petaPengguna_();
    if (d.username && !pengguna[d.username]) throw galat_('VALIDASI', 'Akun pengguna "' + d.username + '" tidak ditemukan.');
    return denganKunci_(function () {
      pastikanSheet_(SHEET.KARYAWAN);
      const kar = bacaKaryawan_();
      const t = kar.tabel;
      const lama = d.id ? kar.peta[d.id] : null;
      if (d.id && !lama) throw galat_('TIDAK_ADA', 'Karyawan ' + d.id + ' tidak ditemukan.');
      const kunciNama = d.nama.toLowerCase();
      kar.daftar.forEach(function (x) {
        if (lama && x.id === lama.id) return;
        if (x.nama.toLowerCase() === kunciNama) throw galat_('VALIDASI', 'Sudah ada karyawan bernama "' + x.nama + '". Pakai nama yang berbeda.');
        if (d.username && x.username === d.username) throw galat_('VALIDASI', 'Akun "' + d.username + '" sudah tertaut ke karyawan ' + x.nama + '.');
      });
      const urutan = d.urutan !== null ? d.urutan
        : lama ? lama.urutan : kar.daftar.reduce(function (m, x) { return Math.max(m, x.urutan); }, 0) + 1;
      const nilai = {
        Nama: amanSel_(d.nama), Username: amanSel_(d.username), 'Tarif S1': d.tarifS1, 'Tarif S2': d.tarifS2,
        'Tarif Lembur': d.tarifLembur, Urutan: urutan, Aktif: d.aktif ? 'Ya' : 'Tidak',
      };
      let id;
      if (lama) {
        id = lama.id;
        tulisBaris_(t, lama.idx, keBaris_(t, nilai, t.baris[lama.idx]));
      } else {
        id = idKaryawanBerikut_(kar.daftar.map(function (x) { return x.id; }));
        tambahObjek_(t, [Object.assign({ ID: id }, nilai)]);
      }
      return karyawanUntukKlien_({
        id: id, nama: d.nama, username: d.username, tarifS1: d.tarifS1, tarifS2: d.tarifS2, tarifLembur: d.tarifLembur,
        urutan: urutan, aktif: d.aktif,
      }, pengguna);
    });
  });
}

/**
 * Hapus karyawan. Bila sudah dipakai absen atau kas (kasbon/gaji) hanya dinonaktifkan, supaya laporan lama tetap benar.
 * → {id, dihapus, dinonaktifkan, pesan}
 */
function hapusKaryawan(token, id) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const idKar = teksBersih_(id, 20, 'ID karyawan', true);
    const tz = zonaWaktu_(bacaPengaturan_());
    return denganKunci_(function () {
      const kar = bacaKaryawan_();
      const k = kar.peta[idKar];
      if (!k) throw galat_('TIDAK_ADA', 'Karyawan ' + idKar + ' tidak ditemukan.');
      const adaAbsen = bacaAbsen_(tz).baris.some(function (a) { return a.karyawan === idKar; });
      const adaKas = kasKaryawanSemua_(tz).some(function (e) { return e.karyawan === idKar; });
      if (adaAbsen || adaKas) {
        if (k.aktif) tulisSel_(kar.tabel, k.idx, 'Aktif', 'Tidak');
        return {
          id: idKar, dihapus: false, dinonaktifkan: true,
          pesan: k.nama + ' sudah punya catatan ' + (adaAbsen ? 'absen' : 'kasbon/gaji') + ', jadi tidak dihapus tetapi dinonaktifkan agar laporan lama tetap benar.',
        };
      }
      const jumlahLama = kar.tabel.baris.length;
      kar.tabel.baris.splice(k.idx, 1);
      tulisUlangTabel_(kar.tabel, jumlahLama);
      return { id: idKar, dihapus: true, dinonaktifkan: false, pesan: k.nama + ' dihapus.' };
    });
  });
}

// ---------- Absen ----------

/**
 * Absen satu hari untuk semua karyawan aktif (+ nonaktif yang punya absen hari itu).
 * baris[].dariShift = usulan dari shift kasir (karyawan bertautan akun) atau null; tarif dikirim agar nominal bisa dihitung di layar.
 */
function absenHarian(token, tanggal) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const tz = zonaWaktu_(bacaPengaturan_());
    const t = normalisasiTanggalAbsen_(tanggal, hariIni_(tz));
    return susunAbsenHarian_(t, bacaKaryawan_(), bacaAbsen_(tz), usulanShiftHari_(t, tz));
  });
}

/**
 * Simpan absen satu hari: [{karyawan, s1, s2, lembur, keterangan}]. Semua divalidasi dulu, lalu upsert/hapus dalam satu kunci.
 * Baris dengan S1 = S2 = lembur = 0 menghapus absen yang ada. Nominal dihitung dari tarif saat ini hanya bila jam berubah/baru.
 */
function simpanAbsen(token, tanggal, daftar) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const tz = zonaWaktu_(bacaPengaturan_());
    const a = normalisasiAbsenHarian_(tanggal, daftar, hariIni_(tz));
    return denganKunci_(function () {
      pastikanSheet_(SHEET.ABSEN);
      const kar = bacaKaryawan_();
      const abs = bacaAbsen_(tz);
      const lamaPeta = {};
      abs.baris.forEach(function (r) { if (r.tanggal === a.tanggal) lamaPeta[r.karyawan] = r; });
      const rencana = a.baris.map(function (b, i) {
        const k = kar.peta[b.karyawan];
        if (!k) throw galat_('VALIDASI', 'Baris ' + (i + 1) + ': karyawan ' + b.karyawan + ' tidak ditemukan.');
        const lama = lamaPeta[b.karyawan] || null;
        if (!lama && !k.aktif && (b.s1 || b.s2 || b.lembur)) throw galat_('VALIDASI', k.nama + ' sudah nonaktif. Aktifkan dulu di Data karyawan untuk mengisi absen.');
        return { b: b, k: k, lama: lama };
      });

      const t = abs.tabel;
      const jumlahLama = t.baris.length;
      const sekarang = formatWaktu_(new Date(), tz);
      const hapus = {};
      const baru = [];
      let ubah = false;
      let tersimpan = 0;
      let dihapus = 0;
      rencana.forEach(function (x) {
        const kosong = !x.b.s1 && !x.b.s2 && !x.b.lembur;
        if (x.lama) {
          if (kosong) {
            hapus[x.lama.idx] = true;
            dihapus++;
            return;
          }
          tersimpan++;
          const sama = x.lama.s1 === x.b.s1 && x.lama.s2 === x.b.s2 && x.lama.lembur === x.b.lembur;
          const nominal = sama ? x.lama.nominal : hitungNominalAbsen_(x.b, x.k);
          if (sama && x.lama.keterangan === x.b.keterangan) return; // tidak ada perubahan
          const row = t.baris[x.lama.idx];
          row[t.kol.S1] = x.b.s1;
          row[t.kol.S2] = x.b.s2;
          row[t.kol.Lembur] = x.b.lembur;
          row[t.kol.Nominal] = nominal;
          row[t.kol.Keterangan] = x.b.keterangan;
          row[t.kol.Diubah] = sekarang;
          ubah = true;
        } else if (!kosong) {
          tersimpan++;
          baru.push(keBaris_(t, {
            ID: 'ABS-' + a.tanggal.replace(/-/g, '') + '-' + x.k.id, Tanggal: a.tanggal, Karyawan: x.k.id, S1: x.b.s1, S2: x.b.s2,
            Lembur: x.b.lembur, Nominal: hitungNominalAbsen_(x.b, x.k), Keterangan: x.b.keterangan, Dibuat: sekarang, Diubah: sekarang,
          }));
        }
      });

      if (dihapus || ubah) {
        // Ada baris yang berubah/hilang: tulis ulang seluruh sheet (kecil) sambil memadatkan baris kosong.
        t.baris = t.baris.filter(function (r, i) { return !hapus[i] && String(r[t.kol.ID]).trim() !== ''; }).concat(baru);
        tulisUlangTabel_(t, jumlahLama);
      } else {
        tambahBaris_(t, baru.map(function (r) { return r.map(function (v) { return typeof v === 'string' ? amanSel_(v) : v; }); }));
      }
      const hasil = susunAbsenHarian_(a.tanggal, kar, bacaAbsen_(tz), usulanShiftHari_(a.tanggal, tz));
      hasil.tersimpan = tersimpan;
      hasil.dihapus = dihapus;
      return hasil;
    });
  });
}

// ---------- Rekap & pembayaran gaji ----------

/** Rekap gaji per karyawan, dari..sampai (bawaan: awal bulan s/d hari ini; maks 366 hari). Bentuk: lihat rekapGaji_ di Logika.js. */
function rekapGaji(token, rentang) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const tz = zonaWaktu_(bacaPengaturan_());
    const hari = hariIni_(tz);
    const f = rentang || {};
    const r = rentangLaporan_(f.dari || hari.slice(0, 8) + '01', f.sampai || hari, hari);
    const kar = bacaKaryawan_();
    const hasil = hitungRekapGaji_(r.dari, r.sampai, tz, kar);
    hasil.adaKaryawan = kar.daftar.length > 0;
    return hasil;
  });
}

/**
 * Bayar gaji satu karyawan untuk satu periode. Dihitung ulang di server di dalam kunci: jumlah yang ditulis selalu sisa terbaru,
 * jadi panggilan kedua (mis. klien basi) tidak membayar dua kali. Menulis maksimal dua baris Kas: bayar gaji (dibayarBersih, dari
 * dompet) dan potong kasbon (cara GAJI), berpasangan lewat Ref sehingga batalKas membatalkan keduanya.
 * input: {karyawan, dari, sampai, tanggal?, dompet?}
 */
function bayarGajiPeriode(token, input) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) {
    const tz = zonaWaktu_(bacaPengaturan_());
    const hari = hariIni_(tz);
    const p = normalisasiBayarPeriode_(input, hari);
    return denganKunci_(function () {
      const kar = bacaKaryawan_();
      const k = kar.peta[p.karyawan];
      if (!k) throw galat_('TIDAK_ADA', 'Karyawan ' + p.karyawan + ' tidak ditemukan.');
      const rekap = hitungRekapGaji_(p.dari, p.sampai, tz, kar);
      const b = rekap.baris.filter(function (x) { return x.karyawan === k.id; })[0];
      const bayar = b ? Math.max(0, b.dibayarBersih) : 0;
      const potong = b ? b.potongKasbon : 0;
      const hasil = {
        karyawan: k.id, nama: k.nama, dari: p.dari, sampai: p.sampai, tanggal: p.tanggal || hari,
        gaji: b ? b.gaji : 0, sisaGaji: b ? b.sisaGaji : 0, dibayar: bayar, potongKasbon: potong, ditulis: false, pesan: '', entri: [],
      };
      if (bayar <= 0 && potong <= 0) {
        hasil.pesan = 'Tidak ada gaji yang perlu dibayar untuk ' + k.nama + ' pada periode ini.';
        return hasil;
      }
      const ket = k.nama + ' ' + p.dari + ' s/d ' + p.sampai;
      const spec = [];
      if (bayar > 0) spec.push({ jenis: 'Keluar', kategori: KAT_BAYAR_GAJI, jumlah: bayar, dompet: p.dompet, karyawan: k.id, keterangan: 'Gaji ' + ket });
      if (potong > 0) spec.push({ jenis: 'Masuk', kategori: KAT_KASBON_KEMBALI, jumlah: potong, dompet: DOMPET_POTONG, karyawan: k.id, keterangan: 'Potong gaji untuk kasbon ' + ket });
      hasil.entri = tulisKasKaryawan_(sesi, tz, hari, p.tanggal, spec, p.dari + '..' + p.sampai);
      hasil.ditulis = true;
      hasil.pesan = 'Gaji ' + k.nama + ' dibayar ' + formatRupiahTeks_(bayar) + (potong > 0 ? ', kasbon dipotong ' + formatRupiahTeks_(potong) : '') + '.';
      return hasil;
    });
  });
}

/** Bayar gaji manual (sembarang jumlah, mis. uang muka). Untuk gaji sesuai absen pakai bayarGajiPeriode. */
function bayarGaji(token, input) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) { return prosesKasKaryawan_(sesi, input, 'gaji'); });
}

/** Beri kasbon: uang keluar, bukan biaya (piutang karyawan). input: {karyawan, jumlah, tanggal?, dompet?, keterangan?} */
function kasbon(token, input) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) { return prosesKasKaryawan_(sesi, input, 'kasbon'); });
}

/**
 * Kasbon dikembalikan. cara 'TUNAI' = uang masuk ke dompet; cara 'GAJI' = dipotong gaji (tidak ada uang bergerak).
 * Tidak boleh melebihi saldo kasbon.
 */
function kasbonKembali(token, input) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) { return prosesKasKaryawan_(sesi, input, 'kembali'); });
}

/** Saldo kasbon per karyawan + 40 catatan kasbon terakhir (yang batal ikut dengan status). */
function saldoKasbon(token) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const tz = zonaWaktu_(bacaPengaturan_());
    const kar = bacaKaryawan_();
    const kas = kasKaryawanSemua_(tz);
    const r = ringkasKasbon_(kar.daftar.slice().sort(urutKaryawan_), kas);
    const riwayat = kas.filter(function (e) { return e.kelompok === 'KASBON' || e.kelompok === 'KASBON_KEMBALI'; }).slice(0, 40)
      .map(function (e) {
        return {
          id: e.id, tanggal: e.tanggal, karyawan: e.karyawan, nama: kar.peta[e.karyawan] ? kar.peta[e.karyawan].nama : e.karyawan,
          kategori: e.kategori, kelompok: e.kelompok, jenis: e.jenis, dompet: e.dompet, jumlah: e.jumlah, keterangan: e.keterangan, status: e.status,
        };
      });
    return { baris: r.baris, total: r.total, riwayat: riwayat };
  });
}

// ---------- Internal ----------

function urutKaryawan_(a, b) {
  if (a.urutan !== b.urutan) return a.urutan - b.urutan;
  return a.nama < b.nama ? -1 : a.nama > b.nama ? 1 : 0;
}

function karyawanUntukKlien_(k, pengguna) {
  const akun = k.username && pengguna[k.username] ? pengguna[k.username] : null;
  return {
    id: k.id, nama: k.nama, username: k.username, namaAkun: akun ? akun.nama : '', tarifS1: k.tarifS1, tarifS2: k.tarifS2,
    tarifLembur: k.tarifLembur, urutan: k.urutan, aktif: k.aktif,
  };
}

/** Karyawan dari sheet (sheet belum ada = kosong; sheet dibuat saat pertama ditulis). */
function bacaKaryawan_() {
  const t = bacaTabelBilaAda_(SHEET.KARYAWAN);
  const hasil = { tabel: t, daftar: [], peta: {} };
  if (!t) return hasil;
  t.baris.forEach(function (r, i) {
    const id = String(r[t.kol.ID]).trim();
    if (!id) return;
    const k = {
      idx: i, id: id, nama: String(r[t.kol.Nama] || '').trim(), username: String(r[t.kol.Username] || '').trim().toLowerCase(),
      tarifS1: angka_(r[t.kol['Tarif S1']]), tarifS2: angka_(r[t.kol['Tarif S2']]), tarifLembur: angka_(r[t.kol['Tarif Lembur']]),
      urutan: angka_(r[t.kol.Urutan]), aktif: String(r[t.kol.Aktif]).trim() !== 'Tidak',
    };
    hasil.daftar.push(k);
    hasil.peta[id] = k;
  });
  return hasil;
}

/** Absen dari sheet: baris[i] = {idx, id, tanggal:'yyyy-MM-dd', karyawan, s1, s2, lembur, nominal, keterangan}. Sheet belum ada = kosong. */
function bacaAbsen_(tz) {
  const t = bacaTabelBilaAda_(SHEET.ABSEN);
  const hasil = { tabel: t, baris: [] };
  if (!t) return hasil;
  t.baris.forEach(function (r, i) {
    const id = String(r[t.kol.ID]).trim();
    const tanggal = tanggalCocokkan_(r[t.kol.Tanggal], tz);
    if (!id || !tanggal) return;
    hasil.baris.push({
      idx: i, id: id, tanggal: tanggal, karyawan: String(r[t.kol.Karyawan]).trim(), s1: angka_(r[t.kol.S1]), s2: angka_(r[t.kol.S2]),
      lembur: angka_(r[t.kol.Lembur]), nominal: angka_(r[t.kol.Nominal]), keterangan: String(r[t.kol.Keterangan] || ''),
    });
  });
  return hasil;
}

/** Semua entri kas milik karyawan (kasbon / gaji), terbaru dulu, termasuk yang Batal (status diberi tanda). */
function kasKaryawanSemua_(tz) {
  return kumpulkanKas_({ dari: '1970-01-01', sampai: '9999-12-31' }, tz, true).filter(function (e) { return e.karyawan; });
}

function hitungRekapGaji_(dari, sampai, tz, kar) {
  const k = kar || bacaKaryawan_();
  return rekapGaji_({
    karyawan: k.daftar.map(function (x) { return { id: x.id, nama: x.nama, aktif: x.aktif, urutan: x.urutan }; }),
    absen: bacaAbsen_(tz).baris,
    kas: kasKaryawanSemua_(tz),
  }, dari, sampai);
}

/** Usulan absen dari shift kasir pada `tanggal`: {username: {s1, s2}} (lihat usulanAbsenDariShift_ untuk aturannya). */
function usulanShiftHari_(tanggal, tz) {
  const t = bacaTabelBilaAda_(SHEET.SHIFT);
  if (!t) return {};
  const daftar = [];
  t.baris.forEach(function (r, i) {
    const s = shiftDariBaris_(t, r, i);
    if (!s.id || !(s.buka instanceof Date)) return;
    if (Utilities.formatDate(s.buka, tz, 'yyyy-MM-dd') !== tanggal) return;
    const tutup = s.tutup instanceof Date ? s.tutup : null;
    daftar.push({
      kasir: s.kasir, hariBuka: tanggal, jamBuka: Utilities.formatDate(s.buka, tz, 'HH:mm'),
      hariTutup: tutup ? Utilities.formatDate(tutup, tz, 'yyyy-MM-dd') : '', jamTutup: tutup ? Utilities.formatDate(tutup, tz, 'HH:mm') : '',
    });
  });
  return usulanAbsenDariShift_(daftar);
}

function susunAbsenHarian_(tanggal, kar, abs, usulan) {
  const lama = {};
  abs.baris.forEach(function (a) { if (a.tanggal === tanggal) lama[a.karyawan] = a; });
  let total = 0;
  const baris = kar.daftar.filter(function (k) { return k.aktif || lama[k.id]; }).sort(urutKaryawan_).map(function (k) {
    const a = lama[k.id];
    if (a) total += a.nominal;
    return {
      karyawan: k.id, nama: k.nama, aktif: k.aktif, s1: a ? a.s1 : 0, s2: a ? a.s2 : 0, lembur: a ? a.lembur : 0, nominal: a ? a.nominal : 0,
      keterangan: a ? a.keterangan : '', tersimpan: !!a, dariShift: k.username && usulan[k.username] ? usulan[k.username] : null,
      tertaut: !!k.username, tarif: { s1: k.tarifS1, s2: k.tarifS2, lembur: k.tarifLembur },
    };
  });
  return { tanggal: tanggal, baris: baris, total: total };
}

/**
 * Tulis baris Kas milik karyawan (panggil di dalam kunci). specs: [{jenis, kategori, jumlah, dompet, karyawan, keterangan}].
 * periode ('dari..sampai') memberi Ref 'IDpertama@periode' pada semua baris: pembayaran gaji dibebankan ke periode itu dan
 * batalKas membatalkan semuanya sekaligus. Hanya kas Tunai bertanggal sekarang yang ikut rekap laci shift Admin yang sedang terbuka.
 */
function tulisKasKaryawan_(sesi, tz, hari, tanggal, specs, periode) {
  const sekarang = new Date();
  const mundur = !!tanggal && tanggal < hari;
  const waktu = mundur ? waktuDariTanggal_(tanggal, 12, tz) : sekarang;
  const temu = cariShiftAktif_(sesi.u);
  const ids = specs.map(function () { return nomorUrut_('KAS_URUT', 'KAS', sekarang, tz); });
  const ref = periode ? ids[0] + '@' + periode : '';
  const baris = specs.map(function (s, i) {
    return {
      ID: ids[i], Tanggal: waktu, Jenis: s.jenis, Kategori: s.kategori, Jumlah: s.jumlah, Keterangan: amanSel_(s.keterangan.slice(0, 200)), User: sesi.u,
      Shift: temu && !mundur && s.dompet === 'Tunai' ? temu.shift.id : '', Dompet: s.dompet, Ref: amanSel_(ref), Karyawan: s.karyawan,
    };
  });
  tambahObjek_(tabelKasTulis_(), baris);
  return baris.map(function (b) {
    return {
      id: b.ID, tanggal: formatWaktu_(waktu, tz), jenis: b.Jenis, kategori: b.Kategori, kelompok: kelompokKas_(b.Jenis, b.Kategori),
      dompet: b.Dompet, jumlah: b.Jumlah, keterangan: String(b.Keterangan).replace(/^'/, ''), user: sesi.u, shift: b.Shift, status: 'Aktif',
      ref: ref, karyawan: b.Karyawan,
    };
  });
}

/** Kasbon / kasbon kembali / bayar gaji manual (satu baris Kas). tipe: 'kasbon' | 'kembali' | 'gaji'. */
function prosesKasKaryawan_(sesi, input, tipe) {
  const tz = zonaWaktu_(bacaPengaturan_());
  const hari = hariIni_(tz);
  const p = normalisasiKasKaryawan_(input, tipe, hari);
  return denganKunci_(function () {
    const k = bacaKaryawan_().peta[p.karyawan];
    if (!k) throw galat_('TIDAK_ADA', 'Karyawan ' + p.karyawan + ' tidak ditemukan.');
    if (tipe === 'kasbon' && !k.aktif) throw galat_('VALIDASI', k.nama + ' sudah nonaktif, tidak bisa diberi kasbon.');
    const saldoSebelum = ringkasKasbon_([k], kasKaryawanSemua_(tz)).baris[0];
    const sisa = saldoSebelum ? saldoSebelum.saldo : 0;
    if (tipe === 'kembali' && p.jumlah > sisa) {
      throw galat_('VALIDASI', 'Jumlah melebihi kasbon ' + k.nama + ' yang belum dikembalikan (' + formatRupiahTeks_(Math.max(0, sisa)) + ').');
    }
    const awal = { kasbon: 'Kasbon ', gaji: 'Gaji ', kembali: p.cara === 'GAJI' ? 'Kasbon dipotong dari gaji ' : 'Kasbon dikembalikan ' }[tipe];
    const spec = {
      jenis: tipe === 'kembali' ? 'Masuk' : 'Keluar',
      kategori: tipe === 'kasbon' ? KAT_KASBON : tipe === 'gaji' ? KAT_BAYAR_GAJI : KAT_KASBON_KEMBALI,
      jumlah: p.jumlah, dompet: p.dompet, karyawan: k.id, keterangan: awal + k.nama + (p.keterangan ? ': ' + p.keterangan : ''),
    };
    const entri = tulisKasKaryawan_(sesi, tz, hari, p.tanggal, [spec], '')[0];
    const saldoBaru = tipe === 'kasbon' ? sisa + p.jumlah : tipe === 'kembali' ? sisa - p.jumlah : sisa;
    return { karyawan: k.id, nama: k.nama, entri: entri, kasbonSaldo: saldoBaru };
  });
}

/** Gaji dari absen yang belum dibayar s/d hari ini (untuk "Perlu tindakan"); 0 bila toko belum memakai absen. */
function gajiBelumDibayarKini_(tz, hari) {
  const abs = bacaAbsen_(tz);
  if (!abs.baris.length) return 0;
  return Math.max(0, ringkasanGaji_(abs.baris, kasKaryawanSemua_(tz), hari, '').gajiBelumDibayar);
}
