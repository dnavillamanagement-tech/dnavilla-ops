/**
 * Setup.gs — jalankan setup() SEKALI dari editor Apps Script setelah menempel kode baru
 * (pilih fungsi "setup" di atas, lalu klik Run).
 * - Menyimpan ID spreadsheet ini di Script Properties
 * - Membuat sheet baru yang belum ada: LinenLog, InventoryCheck, InventoryStandard
 * - Menambah kolom baru di RoomStatus (Nama tamu, Foto area, Inventori)
 * - Mengaktifkan laundry (kalau CONFIG.LAUNDRY.ID diisi) dan memeriksa spreadsheet-nya
 * - Mengecek semua sheet & kolom
 * Data lama tidak diubah atau dihapus. Aman dijalankan berkali-kali.
 */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) props.setProperty('SPREADSHEET_ID', active.getId());
  if (!props.getProperty('SPREADSHEET_ID')) throw new Error('Buka Apps Script dari menu Extensions di spreadsheet DNA Villa, lalu jalankan setup() lagi.');
  SS_CACHE_ = null;
  var ss = ss_();
  var items = allItems_();
  var C = CONFIG.COLS;
  var vals = function (m) { return Object.keys(m).map(function (k) { return m[k]; }); };

  ensureSheet_(ss, CONFIG.SHEETS.STATUS, vals(C.STATUS));
  ensureSheet_(ss, CONFIG.SHEETS.LINEN, vals(C.LINEN));
  ensureSheet_(ss, CONFIG.SHEETS.INV, vals(C.INV).concat(items));
  ensureSheet_(ss, CONFIG.SHEETS.STD, vals(C.STD).concat(items));

  var folder = photoRootFolder_();
  readTable_(CONFIG.SHEETS.ARRIVALS, C.ARRIVALS, ['unit', 'guest', 'checkin', 'checkout']);
  readTable_(CONFIG.SHEETS.UNITS, C.UNITS, ['unit', 'bed', 'bath']);
  photoTable_();
  CacheService.getScriptCache().removeAll(['units', 'stays']);
  setupLaundry_();
  var day = buildDay_();
  Logger.log('OK. Spreadsheet: ' + ss.getName() + ' | Folder foto: ' + folder.getUrl());
  Logger.log('Hari ini ' + day.today + ': ' + day.checkins.length + ' check-in, ' + day.inhouse.length + ' in-house, ' + day.checkouts.length + ' check-out.');
  day.checkins.concat(day.checkouts).forEach(function (a) {
    if (!a.unitKnown) Logger.log('PERHATIAN: unit "' + a.unit + '" tidak ada di sheet Units.');
  });
}

/** Buat sheet kalau belum ada, dan tambahkan judul kolom yang belum ada di ujung kanan. */
function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    Logger.log('Sheet baru dibuat: ' + name);
  }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var current = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var add = headers.filter(function (h) { return current.indexOf(h.toLowerCase()) < 0; });
  if (add.length) {
    var start = current.filter(String).length ? sh.getLastColumn() + 1 : 1;
    if (sh.getMaxColumns() < start + add.length - 1) sh.insertColumnsAfter(sh.getMaxColumns(), start + add.length - 1 - sh.getMaxColumns());
    sh.getRange(1, start, 1, add.length).setValues([add]);
    Logger.log(name + ': kolom ditambahkan → ' + add.join(', '));
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#5d8c19').setFontColor('#ffffff');
  return sh;
}
