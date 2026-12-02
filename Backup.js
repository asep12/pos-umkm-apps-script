/**
 * Backup.js — backup otomatis harian Spreadsheet toko ke Google Drive pemilik.
 * Berjalan sebagai pemilik (Web App "execute as USER_DEPLOYING"), jadi folder & file backup milik pemilik.
 * Butuh scope Drive + script.scriptapp: pemilik wajib menjalankan menu "POS > Izinkan & tes backup" sekali.
 * ScriptProperties: BACKUP_AKTIF, BACKUP_SIMPAN, BACKUP_FOLDER_ID, BACKUP_TRIGGER_UID,
 *   BACKUP_TERAKHIR (teks waktu), BACKUP_GALAT_TERAKHIR.
 */

function awalanBackup_() { return 'Backup POS '; }
function backupSimpanDefault_() { return 14; }

function bersihkanNama_(teks) {
  return String(teks || '').replace(/[\\\/:*?"<>|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Toko';
}

function normalisasiSimpanBackup_(v) {
  const n = Math.floor(Number(v));
  if (!isFinite(n) || n < 3 || n > 60) throw galat_('VALIDASI', 'Jumlah backup yang disimpan harus 3–60.');
  return n;
}

function simpanBackupSaatIni_() {
  const n = Math.floor(Number(props_().getProperty('BACKUP_SIMPAN')));
  return n >= 3 && n <= 60 ? n : backupSimpanDefault_();
}

/** Ubah galat izin Google menjadi pesan bisnis yang menuntun pemilik. */
function galatIzinBackup_(e) {
  if (e && e.bisnis) return e;
  const pesan = String((e && e.message) || e);
  if (/authori[sz]|permission|izin/i.test(pesan)) {
    return galat_('IZIN', 'Izin Drive belum diberikan. Pemilik: buka Spreadsheet, menu POS › Izinkan & tes backup, lalu setujui izin sekali.');
  }
  console.error('Galat backup: ' + (e && e.stack ? e.stack : e));
  return galat_('SERVER', 'Backup gagal. Silakan coba lagi.');
}

/** Semua trigger milik handler ini (termasuk yatim) — dipakai saat pasang/hapus agar tidak menggandakan. */
function semuaTriggerBackup_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'jalankanBackupTerjadwal'; });
}

function pasangTriggerBackup_(tz) {
  semuaTriggerBackup_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  const t = ScriptApp.newTrigger('jalankanBackupTerjadwal').timeBased().everyDays(1).atHour(23).inTimezone(tz).create();
  props_().setProperty('BACKUP_TRIGGER_UID', String(t.getUniqueId()));
  props_().setProperty('BACKUP_AKTIF', 'Ya');
}

function copotTriggerBackup_() {
  semuaTriggerBackup_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  props_().deleteProperty('BACKUP_TRIGGER_UID');
  props_().setProperty('BACKUP_AKTIF', 'Tidak');
}

function folderBackup_(namaToko) {
  const id = props_().getProperty('BACKUP_FOLDER_ID');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) {
      // Folder terhapus/tak terjangkau: buat baru di bawah.
    }
  }
  const baru = DriveApp.createFolder('Backup POS – ' + bersihkanNama_(namaToko));
  props_().setProperty('BACKUP_FOLDER_ID', baru.getId());
  return baru;
}

/** File backup buatan fitur ini di folder (awalan nama cocok), terbaru dulu. */
function berkasBackup_(folder) {
  const awalan = awalanBackup_();
  const daftar = [];
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (String(f.getName()).indexOf(awalan) === 0 && !f.isTrashed()) daftar.push(f);
  }
  daftar.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  return daftar;
}

/** Buat satu backup lalu putar (buang yang tertua ke sampah). Melempar galat bila gagal. */
function buatBackup_() {
  const atur = bacaPengaturanSegar_();
  const tz = zonaWaktu_(atur);
  const sekarang = new Date();
  const nama = awalanBackup_() + bersihkanNama_(atur.NAMA_USAHA) + ' ' + Utilities.formatDate(sekarang, tz, 'yyyy-MM-dd HH.mm');
  const folder = folderBackup_(atur.NAMA_USAHA);
  // Dalam kunci: salinan tidak boleh memotret transaksi yang setengah tertulis.
  denganKunci_(function () {
    DriveApp.getFileById(SpreadsheetApp.getActive().getId()).makeCopy(nama, folder);
  });
  props_().setProperty('BACKUP_TERAKHIR', formatWaktu_(sekarang, tz));
  props_().deleteProperty('BACKUP_GALAT_TERAKHIR');
  berkasBackup_(folder).slice(simpanBackupSaatIni_()).forEach(function (f) { f.setTrashed(true); });
  return { nama: nama, folderUrl: folder.getUrl() };
}

function catatGalatBackup_(e) {
  const pesan = String((e && e.message) || e).slice(0, 300);
  props_().setProperty('BACKUP_GALAT_TERAKHIR', formatWaktu_(new Date(), zonaWaktu_(bacaPengaturanSegar_())) + ' — ' + pesan);
}

/**
 * Handler trigger harian. Namanya publik (tanpa "_") agar bisa dipasang sebagai trigger, sehingga ikut
 * terlihat oleh google.script.run: hanya berjalan bila event membawa triggerUid yang tercatat.
 */
function jalankanBackupTerjadwal(e) {
  try {
    const uid = props_().getProperty('BACKUP_TRIGGER_UID');
    if (!e || !uid || String(e.triggerUid) !== uid) return;
    if (props_().getProperty('BACKUP_AKTIF') !== 'Ya') return;
    buatBackup_();
  } catch (g) {
    try { catatGalatBackup_(g); } catch (h) { console.error('Galat backup terjadwal: ' + h); }
  }
}

/** Menu Spreadsheet: jalankan satu backup agar pemilik memberi izin scope baru. */
function izinkanDanTesBackup() {
  const ui = pastikanDariSpreadsheet_();
  try {
    const h = buatBackup_();
    ui.alert('Backup berhasil', 'File "' + h.nama + '" dibuat. Backup otomatis kini bisa diaktifkan dari layar Admin.', ui.ButtonSet.OK);
  } catch (e) {
    try { catatGalatBackup_(e); } catch (h) { /* abaikan */ }
    ui.alert('Backup gagal', String((e && e.message) || e), ui.ButtonSet.OK);
  }
}

function ringkasanBackup_() {
  const tz = zonaWaktu_(bacaPengaturanSegar_());
  const info = {
    aktif: props_().getProperty('BACKUP_AKTIF') === 'Ya',
    simpan: simpanBackupSaatIni_(),
    terakhir: props_().getProperty('BACKUP_TERAKHIR') || '',
    galatTerakhir: props_().getProperty('BACKUP_GALAT_TERAKHIR') || '',
    folderUrl: '',
    daftar: [],
    perluIzin: false,
  };
  const id = props_().getProperty('BACKUP_FOLDER_ID');
  if (!id) return info;
  try {
    const folder = DriveApp.getFolderById(id);
    info.folderUrl = folder.getUrl();
    info.daftar = berkasBackup_(folder).slice(0, 5).map(function (f) {
      return { nama: f.getName(), waktu: formatWaktu_(f.getDateCreated(), tz), url: f.getUrl() };
    });
  } catch (e) {
    info.perluIzin = galatIzinBackup_(e).kode === 'IZIN';
  }
  return info;
}

function infoBackup(token) {
  return jalankan_(token, ROLE.ADMIN, function () {
    return ringkasanBackup_();
  });
}

function aturBackup(token, input) {
  return jalankan_(token, ROLE.ADMIN, function () {
    const d = input || {};
    const kosong = d.simpan === undefined || d.simpan === null || d.simpan === '';
    const simpan = kosong ? simpanBackupSaatIni_() : normalisasiSimpanBackup_(d.simpan);
    try {
      props_().setProperty('BACKUP_SIMPAN', String(simpan));
      if (d.aktif) pasangTriggerBackup_(zonaWaktu_(bacaPengaturanSegar_()));
      else copotTriggerBackup_();
    } catch (e) {
      throw galatIzinBackup_(e);
    }
    return ringkasanBackup_();
  });
}

function backupSekarang(token) {
  return jalankan_(token, ROLE.ADMIN, function () {
    try {
      buatBackup_();
    } catch (e) {
      const g = galatIzinBackup_(e);
      try { catatGalatBackup_(g); } catch (h) { /* abaikan */ }
      throw g;
    }
    return ringkasanBackup_();
  });
}
