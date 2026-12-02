/**
 * Resep.js — resep menu dan HPP menu. Resep boleh ditulis per kali masak (mis. untuk 10 porsi);
 * semua perhitungan (HPP, potong stok) memakai qty per porsi = Qty / Porsi.
 */

function getResep(token, idMenu) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const it = bacaItem_();
    const menu = it.peta[String(idMenu)];
    if (!menu) throw galat_('TIDAK_ADA', 'Menu tidak ditemukan.');
    const rs = bacaResep_();
    const baris = rs.peta[menu.id] || [];
    return { baris: detailResep_(baris, it.peta), porsi: rs.porsi[menu.id] || 1, hpp: hitungHppMenu_(baris, it.peta) };
  });
}

function simpanResep(token, idMenu, baris, porsi) {
  return jalankan_(token, ROLE.ADMIN, function (sesi) {
    return prosesSimpanResep_(sesi, String(idMenu || ''), baris, porsi);
  });
}

// ---------- Internal ----------

/**
 * Peta idMenu -> [{idBahan, qty (per porsi), qtyMasak}] + porsi {idMenu: n}, langsung dari sheet.
 * Kolom Porsi boleh belum ada (toko lama) atau kosong = 1.
 */
function bacaResep_() {
  const t = bacaTabel_(SHEET.RESEP);
  const peta = {};
  const porsi = {};
  const kolPorsi = t.kol.Porsi;
  t.baris.forEach(function (r) {
    const idMenu = String(r[t.kol['ID Menu']]).trim();
    if (!idMenu) return;
    const p = kolPorsi === undefined ? 1 : Math.max(1, Math.floor(angka_(r[kolPorsi]) || 1));
    const qtyMasak = angka_(r[t.kol.Qty]);
    if (!peta[idMenu]) peta[idMenu] = [];
    porsi[idMenu] = p;
    peta[idMenu].push({ idBahan: String(r[t.kol['ID Bahan']]).trim(), qty: qtyPerPorsi_(qtyMasak, p), qtyMasak: qtyMasak });
  });
  return { tabel: t, peta: peta, porsi: porsi };
}

/** Peta resep dari cache berversi 'resep' (naik saat resep berubah). Hanya untuk tampilan. */
function petaResepCache_() {
  return denganCache_('resep', function () { return bacaResep_().peta; });
}

function detailResep_(baris, petaItem) {
  return baris.map(function (r) {
    const b = petaItem[r.idBahan] || { nama: '(item hilang: ' + r.idBahan + ')', satuan: '', hargaBeli: 0 };
    const qtyMasak = r.qtyMasak === undefined ? r.qty : r.qtyMasak;
    return {
      idBahan: r.idBahan, nama: b.nama, satuan: b.satuan, qty: qtyMasak, qtyPorsi: bulatQty_(r.qty),
      hargaBeli: b.hargaBeli, biaya: bulatUang_(b.hargaBeli * qtyMasak),
    };
  });
}

function prosesSimpanResep_(sesi, idMenu, baris, porsiInput) {
  const porsi = normalisasiPorsi_(porsiInput);
  return denganKunci_(function () {
    const it = bacaItem_();
    // Qty dari klien = jumlah untuk satu kali masak; perhitungan memakai qty per porsi.
    const bersih = normalisasiResep_(idMenu, baris, it.peta).map(function (b) {
      return { idBahan: b.idBahan, qtyMasak: b.qty, qty: qtyPerPorsi_(b.qty, porsi) };
    });
    let rs = bacaResep_();
    if (!('Porsi' in rs.tabel.kol)) {
      siapkanSheet_(SpreadsheetApp.getActive(), SHEET.RESEP); // migrasi: tambah kolom Porsi
      rs = bacaResep_();
    }
    const t = rs.tabel;
    const kolMenu = t.kol['ID Menu'];

    // Tulis ulang seluruh Resep: buang baris menu ini (dan baris kosong), lalu tambahkan yang baru.
    const sisa = t.baris.filter(function (r) {
      const id = String(r[kolMenu]).trim();
      return id && id !== idMenu;
    });
    const baru = bersih.map(function (b) {
      return keBaris_(t, { 'ID Menu': idMenu, 'ID Bahan': b.idBahan, Qty: b.qtyMasak, Porsi: porsi });
    });
    gantiIsiTabel_(t, sisa.concat(baru));

    const menu = it.peta[idMenu];
    const hpp = hitungHppMenu_(bersih, it.peta);
    // Resep dikosongkan: HPP terakhir dipertahankan sebagai harga beli manual.
    if (bersih.length && hpp !== menu.hargaBeli) {
      tulisSel_(it.tabel, menu.idx, 'Harga Beli', hpp);
      catatHarga_([{ id: idMenu, hbLama: menu.hargaBeli, hbBaru: hpp, hjLama: menu.hargaJual, hjBaru: menu.hargaJual }], new Date(), sesi.u);
    }
    naikkanVersi_('item');
    naikkanVersi_('resep');
    return { baris: detailResep_(bersih, it.peta), porsi: porsi, hpp: bersih.length ? hpp : menu.hargaBeli };
  });
}
