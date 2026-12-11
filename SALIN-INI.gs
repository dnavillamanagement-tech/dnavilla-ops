/* DNA Villa Operasional — Apps Script API (gabungan otomatis dari folder apps-script/).
   Tempel SELURUH isi file ini ke satu file .gs di editor Apps Script. */

/* ===== Config.gs ===== */
/**
 * Config.gs — semua pengaturan aplikasi ada di sini.
 * ID spreadsheet TIDAK ditulis di sini (repository ini publik).
 * setup() menyimpannya otomatis di Script Properties.
 */
var CONFIG = {
  TIMEZONE: 'Asia/Makassar',
  PHOTO_FOLDER_NAME: 'Foto Kamar DNA Villa',

  SHEETS: {
    ARRIVALS: 'Arrivals',
    STATUS: 'RoomStatus',
    UNITS: 'Units',
    PHOTOS: 'RoomPhotos',
    LINEN: 'LinenLog',
    INV: 'InventoryCheck',
    STD: 'InventoryStandard'
  },

  // Nama kolom = teks di baris judul (baris 1). Urutan kolom boleh berubah.
  COLS: {
    ARRIVALS: {
      folio: 'Folio', unit: 'Unit', guest: 'Nama tamu', pax: 'Jumlah tamu',
      checkin: 'Tanggal check-in', checkout: 'Tanggal check-out',
      time: 'Jam check-in perkiraan', channel: 'Channel', note: 'Catatan booking',
      req: 'Permintaan khusus', pay: 'Status pembayaran', resv: 'Status reservasi'
    },
    STATUS: {
      date: 'Tanggal', unit: 'Unit', status: 'Status kamar', note: 'Catatan kondisi',
      staff: 'Nama staf', time: 'Waktu update',
      guest: 'Nama tamu', photos: 'Foto area', inv: 'Inventori'
    },
    UNITS: { unit: 'Unit', bed: 'Jumlah kamar tidur', bath: 'Jumlah kamar mandi' },
    PHOTOS: {
      date: 'Tanggal', unit: 'Unit', area: 'Area', staff: 'Nama staf',
      time: 'Waktu upload', file: 'File foto'
    },
    LINEN: {
      date: 'Tanggal', time: 'Waktu', unit: 'Unit', guest: 'Nama tamu',
      ci: 'Tanggal check-in', co: 'Tanggal check-out', slot: 'Jadwal ganti',
      type: 'Kegiatan', why: 'Alasan / keterangan', staff: 'Nama staf'
    },
    INV: {
      date: 'Tanggal', time: 'Waktu', unit: 'Unit', guest: 'Nama tamu', kind: 'Jenis cek',
      result: 'Hasil', short: 'Kurang', broken: 'Rusak', note: 'Catatan', photos: 'Foto',
      staff: 'Nama staf'
    },
    STD: { unit: 'Unit', from: 'Dibuat dari', updated: 'Terakhir diubah' }
  },

  // Daftar item inventori (kolom per item di InventoryCheck & InventoryStandard).
  // Menambah item: tambahkan di sini, lalu jalankan setup() lagi.
  ITEMS: [
    ['Alat makan', ['Piring makan', 'Piring kecil', 'Mangkuk', 'Gelas minum', 'Gelas wine', 'Mug',
      'Sendok makan', 'Garpu', 'Pisau makan', 'Sendok teh']],
    ['Alat masak', ['Wajan', 'Panci', 'Spatula', 'Pisau dapur', 'Talenan', 'Gunting dapur',
      'Pembuka botol/kaleng', 'Toaster', 'Saringan']],
    ['Lainnya', ['Hair dryer']]
  ],

  STATUSES: ['Siap', 'Belum siap', 'Ada masalah'],
  DEFAULT_STATUS: 'Belum siap',
  LINEN_TYPES: ['Sudah diganti', 'Diminta tamu', 'Tidak diganti'],
  LINEN_EVERY_DAYS: 3,
  INV_KINDS: { IN: 'Check-in', OUT: 'Check-out', FIRST: 'Hitungan pertama' },
  SELF_CHECKIN_FROM: '22:00',

  HIDDEN_RESERVATION: ['cancelled', 'canceled', 'cancel', 'batal'],
  PAID_VALUES: ['paid', 'lunas'],

  MAX_STAFF: 40,
  MAX_NOTE: 500,
  MAX_QTY: 999,
  MAX_PHOTO_BYTES: 5 * 1024 * 1024,
  CACHE_SECONDS: 60
};

function allItems_() {
  var out = [];
  CONFIG.ITEMS.forEach(function (c) { out = out.concat(c[1]); });
  return out;
}

/* ===== DataService.gs ===== */
/**
 * DataService.gs — membaca & menulis Google Sheet.
 * Setiap sheet dibaca sekali (getValues) lalu diolah di memori.
 */

var DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
var MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

var SS_CACHE_ = null;
function ss_() {
  if (SS_CACHE_) return SS_CACHE_;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  try {
    SS_CACHE_ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  } catch (e) { SS_CACHE_ = null; }
  if (!SS_CACHE_) throw new Error('Spreadsheet tidak bisa dibuka. Jalankan setup() sekali dari editor Apps Script.');
  return SS_CACHE_;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Sheet "' + name + '" tidak ditemukan. Jalankan setup() sekali dari editor Apps Script.');
  return sh;
}

/* ---------- Tanggal ---------- */

function todayKey_() { return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd'); }
function nowTime_() { return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HH:mm'); }

function dayLabel_(key) {
  var p = key.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return DAYS_ID[d.getUTCDay()] + ', ' + p[2] + ' ' + MONTHS_ID[p[1] - 1] + ' ' + p[0];
}
function shortLabel_(key) {
  var p = key.split('-').map(Number);
  return p[2] + ' ' + MONTHS_ID[p[1] - 1];
}
function addDays_(key, n) {
  var p = key.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
}

/** Isi sel tanggal (Date atau teks) jadi yyyy-MM-dd. */
function dateKey_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v)) return Utilities.formatDate(v, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  var s = String(v == null ? '' : v).trim();
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/); // dd/mm/yyyy
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return s;
}
function isDateKey_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }

function clean_(v) { return String(v == null ? '' : v).trim(); }

/**
 * Membaca satu sheet: baris-baris sebagai objek dengan kunci dari colMap.
 * `required` = kunci kolom yang wajib ada. Kolom opsional yang tidak ada diisi ''.
 * t.col(name) = index kolom berdasarkan teks judul (untuk kolom item inventori).
 */
function readTable_(sheetName, colMap, required) {
  var sh = sheet_(sheetName);
  var range = sh.getDataRange();
  var values = range.getValues();
  var display = range.getDisplayValues();
  if (!values.length) throw new Error('Sheet "' + sheetName + '" kosong (tidak ada baris judul).');

  var header = values[0].map(function (h) { return clean_(h).toLowerCase(); });
  var idx = {}, missing = [];
  Object.keys(colMap).forEach(function (k) {
    var i = header.indexOf(colMap[k].toLowerCase());
    idx[k] = i;
    if (i < 0 && required.indexOf(k) >= 0) missing.push(colMap[k]);
  });
  if (missing.length) {
    throw new Error('Kolom tidak ditemukan di sheet "' + sheetName + '": ' + missing.join(', ') +
      '. Jalankan setup() atau periksa judul kolom di baris 1.');
  }
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var o = { _row: r + 1, _disp: {}, _raw: values[r] };
    var empty = true;
    Object.keys(idx).forEach(function (k) {
      var i = idx[k];
      o[k] = i >= 0 ? values[r][i] : '';
      o._disp[k] = i >= 0 ? display[r][i] : '';
      if (clean_(o[k]) !== '') empty = false;
    });
    if (!empty) rows.push(o);
  }
  return {
    sheet: sh, idx: idx, rows: rows, width: values[0].length,
    col: function (name) { return header.indexOf(String(name).toLowerCase()); }
  };
}

/** Tulis satu baris di bawah data terakhir + format tanggal & jam. */
function writeRow_(t, row) {
  var sh = t.sheet;
  var r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, row.length).setValues([row]);
  if (t.idx.date >= 0) sh.getRange(r, t.idx.date + 1).setNumberFormat('yyyy-mm-dd');
  if (t.idx.time >= 0) sh.getRange(r, t.idx.time + 1).setNumberFormat('hh:mm');
  return r;
}

function newRow_(t) { return new Array(t.width).fill(''); }

/* ---------- Units ---------- */

function getUnits_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('units');
  if (hit) return JSON.parse(hit);
  var t = readTable_(CONFIG.SHEETS.UNITS, CONFIG.COLS.UNITS, ['unit', 'bed', 'bath']);
  var map = {};
  t.rows.forEach(function (r) {
    var name = clean_(r.unit);
    if (!name) return;
    map[name.toLowerCase()] = {
      name: name,
      bed: Math.max(0, parseInt(r.bed, 10) || 0),
      bath: Math.max(0, parseInt(r.bath, 10) || 0)
    };
  });
  cache.put('units', JSON.stringify(map), CONFIG.CACHE_SECONDS);
  return map;
}

/** Area villa yang wajib difoto. */
function areasFor_(unitInfo) {
  var b = unitInfo || { bed: 1, bath: 1 };
  var a = [{ id: 'entrance', label: 'Villa entrance' }, { id: 'pool', label: 'Area kolam' }];
  for (var i = 1; i <= b.bed; i++) a.push({ id: 'bed' + i, label: 'Kamar tidur ' + i });
  for (var j = 1; j <= b.bath; j++) a.push({ id: 'bath' + j, label: 'Kamar mandi ' + j });
  a.push({ id: 'living', label: 'Living room' }, { id: 'kitchen', label: 'Kitchen' });
  return a;
}

/* ---------- Arrivals: semua booking aktif (di-cache 1 menit) ---------- */

function getStays_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('stays');
  if (hit) return JSON.parse(hit);
  var t = readTable_(CONFIG.SHEETS.ARRIVALS, CONFIG.COLS.ARRIVALS, ['unit', 'guest', 'checkin', 'checkout']);
  var units = getUnits_();
  var list = [];
  t.rows.forEach(function (r) {
    var unit = clean_(r.unit);
    var ci = dateKey_(r.checkin);
    if (!unit || !isDateKey_(ci)) return;
    if (CONFIG.HIDDEN_RESERVATION.indexOf(clean_(r.resv).toLowerCase()) >= 0) return;
    var co = dateKey_(r.checkout);
    var info = units[unit.toLowerCase()];
    var pay = clean_(r.pay);
    list.push({
      key: unit.toLowerCase() + '|' + ci,
      unit: unit,
      guest: clean_(r.guest),
      pax: clean_(r._disp.pax),
      time: clean_(r._disp.time),
      channel: clean_(r.channel),
      folio: clean_(r._disp.folio),
      note: clean_(r.note),
      req: clean_(r.req),
      pay: pay,
      paid: CONFIG.PAID_VALUES.indexOf(pay.toLowerCase()) >= 0,
      ci: ci,
      co: isDateKey_(co) ? co : '',
      unitKnown: !!info,
      bed: info ? info.bed : 1,
      bath: info ? info.bath : 1
    });
  });
  cache.put('stays', JSON.stringify(list), CONFIG.CACHE_SECONDS);
  return list;
}

function sortByTime_(list) {
  return list.sort(function (a, b) {
    var ta = a.time || '99:99', tb = b.time || '99:99';
    var na = ta.length < 5 ? '0' + ta : ta, nb = tb.length < 5 ? '0' + tb : tb;
    if (na !== nb) return na < nb ? -1 : 1;
    return a.unit.localeCompare(b.unit);
  });
}

/* ---------- RoomStatus (baris paling bawah = terbaru) ---------- */

function statusTable_() {
  return readTable_(CONFIG.SHEETS.STATUS, CONFIG.COLS.STATUS, ['date', 'unit', 'status', 'note', 'staff', 'time']);
}

function getStatusByDate_(day) {
  var map = {};
  statusTable_().rows.forEach(function (r) {
    if (dateKey_(r.date) !== day) return;
    var unit = clean_(r.unit);
    if (!unit) return;
    map[unit.toLowerCase()] = {
      status: clean_(r.status) || CONFIG.DEFAULT_STATUS,
      note: clean_(r.note),
      staff: clean_(r.staff),
      time: clean_(r._disp.time)
    };
  });
  return map;
}

function appendStatus_(day, a, status, note, staff, photosText, invText) {
  var t = statusTable_();
  var row = newRow_(t);
  row[t.idx.date] = Utilities.parseDate(day, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  row[t.idx.unit] = a.unit;
  row[t.idx.status] = status;
  row[t.idx.note] = note;
  row[t.idx.staff] = staff;
  row[t.idx.time] = nowTime_();
  if (t.idx.guest >= 0) row[t.idx.guest] = a.guest;
  if (t.idx.photos >= 0) row[t.idx.photos] = photosText;
  if (t.idx.inv >= 0) row[t.idx.inv] = invText;
  writeRow_(t, row);
}

/* ---------- RoomPhotos ---------- */

function fileIdFromUrl_(s) {
  var m = String(s || '').match(/[-\w]{25,}/);
  return m ? m[0] : '';
}

function photoTable_() {
  return readTable_(CONFIG.SHEETS.PHOTOS, CONFIG.COLS.PHOTOS, ['date', 'unit', 'area', 'staff', 'time', 'file']);
}

function getPhotosByDate_(day, stays) {
  var byUnit = {}, areaIdByUnit = {};
  stays.forEach(function (a) {
    var m = {};
    areasFor_({ bed: a.bed, bath: a.bath }).forEach(function (ar) { m[ar.label.toLowerCase()] = ar.id; });
    areaIdByUnit[a.unit.toLowerCase()] = m;
  });
  photoTable_().rows.forEach(function (r) {
    if (dateKey_(r.date) !== day) return;
    var u = clean_(r.unit).toLowerCase();
    if (!areaIdByUnit[u]) return;
    var id = fileIdFromUrl_(r.file);
    if (!id) return;
    (byUnit[u] = byUnit[u] || []).push({
      id: id,
      slot: areaIdByUnit[u][clean_(r.area).toLowerCase()] || '',
      area: clean_(r.area),
      staff: clean_(r.staff),
      time: clean_(r._disp.time)
    });
  });
  return byUnit;
}

function appendPhoto_(day, unit, areaLabel, staff, fileUrl) {
  var t = photoTable_();
  var row = newRow_(t);
  row[t.idx.date] = Utilities.parseDate(day, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  row[t.idx.unit] = unit;
  row[t.idx.area] = areaLabel;
  row[t.idx.staff] = staff;
  row[t.idx.time] = nowTime_();
  row[t.idx.file] = fileUrl;
  writeRow_(t, row);
}

function deletePhotoRow_(day, fileId) {
  var t = photoTable_();
  for (var i = t.rows.length - 1; i >= 0; i--) {
    var r = t.rows[i];
    if (dateKey_(r.date) === day && fileIdFromUrl_(r.file) === fileId) {
      t.sheet.deleteRow(r._row);
      return true;
    }
  }
  return false;
}

/* ---------- LinenLog ---------- */

function linenTable_() {
  return readTable_(CONFIG.SHEETS.LINEN, CONFIG.COLS.LINEN, ['date', 'time', 'unit', 'ci', 'type', 'staff']);
}

/** Jadwal ganti: hari ke-3, 6, 9 ... dari check-in, sebelum tanggal check-out. */
function linenDue_(stay) {
  var out = [];
  if (!stay.co) return out;
  for (var n = CONFIG.LINEN_EVERY_DAYS, d = addDays_(stay.ci, n); d < stay.co; n += CONFIG.LINEN_EVERY_DAYS, d = addDays_(stay.ci, n)) {
    out.push({ d: d, n: n });
  }
  return out;
}

function linenSlotLabel_(stay, day) {
  var due = linenDue_(stay).filter(function (x) { return x.d === day; })[0];
  return due ? shortLabel_(due.d) + ' (hari ke-' + due.n + ')' : 'Di luar jadwal';
}

function appendLinen_(stay, type, why, staff) {
  var t = linenTable_();
  var row = newRow_(t);
  var day = todayKey_();
  row[t.idx.date] = Utilities.parseDate(day, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  row[t.idx.time] = nowTime_();
  row[t.idx.unit] = stay.unit;
  if (t.idx.guest >= 0) row[t.idx.guest] = stay.guest;
  row[t.idx.ci] = Utilities.parseDate(stay.ci, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  if (t.idx.co >= 0 && stay.co) row[t.idx.co] = Utilities.parseDate(stay.co, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  if (t.idx.slot >= 0) row[t.idx.slot] = linenSlotLabel_(stay, day);
  row[t.idx.type] = type;
  if (t.idx.why >= 0) row[t.idx.why] = why;
  row[t.idx.staff] = staff;
  var r = writeRow_(t, row);
  t.sheet.getRange(r, t.idx.ci + 1).setNumberFormat('yyyy-mm-dd');
  if (t.idx.co >= 0) t.sheet.getRange(r, t.idx.co + 1).setNumberFormat('yyyy-mm-dd');
}

/* ---------- Inventori ---------- */

function invTable_() {
  return readTable_(CONFIG.SHEETS.INV, CONFIG.COLS.INV, ['date', 'time', 'unit', 'kind', 'result', 'staff']);
}
function stdTable_() {
  return readTable_(CONFIG.SHEETS.STD, CONFIG.COLS.STD, ['unit']);
}

function countsFromRow_(t, r) {
  var o = {};
  allItems_().forEach(function (n) {
    var i = t.col(n);
    var v = i >= 0 ? r._raw[i] : '';
    o[n] = v === '' || v === null ? null : Math.max(0, parseInt(v, 10) || 0);
  });
  return o;
}

function getStandards_() {
  var t = stdTable_();
  var map = {};
  t.rows.forEach(function (r) {
    var u = clean_(r.unit);
    if (u) map[u.toLowerCase()] = { row: r._row, counts: countsFromRow_(t, r) };
  });
  return map;
}

/** Semua hitungan inventori, dikelompokkan: { 'unit|tanggal|jenis': hitungan terakhir }. */
function getInvChecks_(filterFn) {
  var t = invTable_();
  var list = [];
  t.rows.forEach(function (r) {
    var o = {
      date: dateKey_(r.date), time: clean_(r._disp.time), unit: clean_(r.unit),
      guest: clean_(r.guest), kind: clean_(r.kind), result: clean_(r.result),
      short: clean_(r.short), broken: clean_(r.broken), note: clean_(r.note),
      photos: clean_(r.photos), staff: clean_(r.staff), counts: countsFromRow_(t, r)
    };
    if (!filterFn || filterFn(o)) list.push(o);
  });
  return list;
}

/** Bandingkan hitungan dengan pembanding → {short:[], extra:[], broken:[]}. */
function compare_(counts, ref, broken) {
  var res = { short: [], extra: [], broken: [] };
  allItems_().forEach(function (n) {
    var c = counts[n], r = ref ? ref[n] : null;
    if (r != null && c != null && c < r) res.short.push(n + ' ' + (r - c));
    if (r != null && c != null && c > r) res.extra.push(n + ' ' + (c - r));
    if (broken && broken[n]) res.broken.push(n + ' ' + broken[n]);
  });
  return res;
}

function appendInv_(stay, kind, counts, broken, note, photoUrls, staff, ref) {
  var t = invTable_();
  var row = newRow_(t);
  var cmp = compare_(counts, ref, broken);
  var diff = cmp.short.length || cmp.broken.length || cmp.extra.length;
  var result = kind === CONFIG.INV_KINDS.FIRST ? 'Jadi standar unit'
    : diff ? 'Ada selisih' : ref ? 'Lengkap' : 'Belum ada pembanding';
  row[t.idx.date] = Utilities.parseDate(todayKey_(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  row[t.idx.time] = nowTime_();
  row[t.idx.unit] = stay.unit;
  if (t.idx.guest >= 0) row[t.idx.guest] = stay.guest;
  row[t.idx.kind] = kind;
  row[t.idx.result] = result;
  if (t.idx.short >= 0) row[t.idx.short] = cmp.short.join(', ') + (cmp.extra.length ? (cmp.short.length ? '; ' : '') + 'Lebih: ' + cmp.extra.join(', ') : '');
  if (t.idx.broken >= 0) row[t.idx.broken] = cmp.broken.join(', ');
  if (t.idx.note >= 0) row[t.idx.note] = note;
  if (t.idx.photos >= 0) row[t.idx.photos] = photoUrls.join('\n');
  row[t.idx.staff] = staff;
  allItems_().forEach(function (n) {
    var i = t.col(n);
    if (i >= 0) row[i] = counts[n];
  });
  writeRow_(t, row);
  return { result: result, cmp: cmp };
}

function setStandard_(unit, counts, from) {
  var t = stdTable_();
  var existing = null;
  t.rows.forEach(function (r) { if (clean_(r.unit).toLowerCase() === unit.toLowerCase()) existing = r; });
  var row = existing ? existing._raw.slice() : newRow_(t);
  while (row.length < t.width) row.push('');
  row[t.idx.unit] = unit;
  if (t.idx.from >= 0) row[t.idx.from] = from;
  if (t.idx.updated >= 0) row[t.idx.updated] = todayKey_();
  allItems_().forEach(function (n) {
    var i = t.col(n);
    if (i >= 0) row[i] = counts[n];
  });
  if (existing) t.sheet.getRange(existing._row, 1, 1, row.length).setValues([row]);
  else writeRow_(t, row);
}

/* ===== PhotoService.gs ===== */
/**
 * PhotoService.gs — menyimpan foto ke Google Drive.
 * Struktur folder: Foto Kamar DNA Villa / yyyy-MM-dd / Nama unit / file.jpg
 */

function photoRootFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* folder dihapus: buat lagi */ }
  }
  var it = DriveApp.getFoldersByName(CONFIG.PHOTO_FOLDER_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.PHOTO_FOLDER_NAME);
  try { folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { }
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

function subFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f; // abaikan folder yang sudah dibuang ke Trash
  }
  return parent.createFolder(name);
}

/* ---------- Foto mini (thumbnail) ----------
 * Foto mini dikirim langsung dari server sebagai data gambar, jadi tidak bergantung
 * pada link Drive (yang tampil "?" di HP yang tidak login Google).
 */
var THUMB_CACHE_SECONDS = 21600; // 6 jam (batas maksimal CacheService)

function cacheThumb_(fileId, dataUrl) {
  if (dataUrl && dataUrl.length < 100000) {
    CacheService.getScriptCache().put('th|' + fileId, dataUrl, THUMB_CACHE_SECONDS);
  }
}

/** ID foto yang tercatat di RoomPhotos hari ini (hanya foto ini yang boleh diminta). */
function todayPhotoIds_(today) {
  var t = photoTable_();
  var ok = {};
  t.rows.forEach(function (r) {
    if (dateKey_(r.date) === today) {
      var id = fileIdFromUrl_(r.file);
      if (id) ok[id] = true;
    }
  });
  return ok;
}

/** Ambil foto mini: dari cache dulu, kalau tidak ada dari thumbnail Google Drive. */
function getThumbs_(ids) {
  var cache = CacheService.getScriptCache();
  var hit = cache.getAll(ids.map(function (id) { return 'th|' + id; }));
  var out = {};
  var fetched = 0;
  ids.forEach(function (id) {
    var v = hit['th|' + id];
    if (v) { out[id] = v; return; }
    if (fetched >= 20) return; // batasi waktu per panggilan
    fetched++;
    try {
      var b = DriveApp.getFileById(id).getThumbnail();
      if (b) {
        var url = 'data:' + (b.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(b.getBytes());
        out[id] = url;
        cacheThumb_(id, url);
      }
    } catch (e) { /* file tidak ada / thumbnail belum siap */ }
  });
  return out;
}

/** Simpan foto (base64) ke Drive, kembalikan {id, url}. */
function savePhotoFile_(today, unit, areaLabel, base64, mime) {
  var bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.MAX_PHOTO_BYTES) {
    throw new Error('Ukuran foto terlalu besar (maks ' + Math.round(CONFIG.MAX_PHOTO_BYTES / 1048576) + ' MB).');
  }
  var ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
  var stamp = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HHmmss');
  var name = unit + ' - ' + areaLabel + ' - ' + stamp + '.' + ext;
  var folder = subFolder_(subFolder_(photoRootFolder_(), today), unit);
  var file = folder.createFile(Utilities.newBlob(bytes, mime, name));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { }
  return { id: file.getId(), url: 'https://drive.google.com/file/d/' + file.getId() + '/view' };
}

function trashPhotoFile_(fileId) {
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* file sudah tidak ada */ }
}

/* ===== Api.gs ===== */
/**
 * Api.gs — Apps Script dipakai sebagai "server data" (JSON API) untuk aplikasi di GitHub Pages.
 * GET  ?a=day            → data hari ini (check-in, in-house, check-out)
 * GET  ?a=hist&d=&u=     → riwayat satu tanggal
 * GET  ?a=thumbs&ids=    → foto mini
 * POST {a: 'saveStatus' | 'uploadPhoto' | 'deletePhoto' | 'saveLinen' | 'uploadInvPhoto' | 'saveInv', ...}
 * Semua isian diperiksa ulang di sini sebelum ditulis ke sheet.
 */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function run_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    console.error(e && e.stack || e);
    return { ok: false, error: (e && e.message) ? e.message : String(e) };
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Server sedang sibuk, coba simpan lagi sebentar.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  return json_(run_(function () {
    switch (p.a) {
      case 'day': return buildDay_();
      case 'hist': return buildHist_(String(p.d || ''), String(p.u || ''));
      case 'thumbs': return apiThumbs_(String(p.ids || '').split(','));
      case 'ping': return { time: nowTime_(), today: todayKey_() };
      default: return { app: 'DNA Villa Operasional API', today: todayKey_() };
    }
  }));
}

function doPost(e) {
  return json_(run_(function () {
    var req;
    try { req = JSON.parse(e.postData.contents); } catch (x) { throw new Error('Permintaan tidak valid.'); }
    switch (req && req.a) {
      case 'saveStatus': return apiSaveStatus_(req);
      case 'uploadPhoto': return apiUploadPhoto_(req);
      case 'deletePhoto': return apiDeletePhoto_(req);
      case 'saveLinen': return apiSaveLinen_(req);
      case 'uploadInvPhoto': return apiUploadInvPhoto_(req);
      case 'saveInv': return apiSaveInv_(req);
      default: throw new Error('Perintah tidak dikenal.');
    }
  }));
}

/* ================= Data hari ini ================= */

function hhmm_(t) {
  var m = String(t || '').match(/^(\d{1,2})[:.](\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

function lists_(today) {
  var stays = getStays_();
  return {
    stays: stays,
    checkins: sortByTime_(stays.filter(function (s) { return s.ci === today; })),
    checkouts: stays.filter(function (s) { return s.co === today; }).sort(function (a, b) { return a.unit.localeCompare(b.unit); }),
    inhouse: stays.filter(function (s) { return s.ci < today && s.co && s.co > today; }).sort(function (a, b) { return a.unit.localeCompare(b.unit); })
  };
}

function isInKind_(k) { return k === CONFIG.INV_KINDS.IN || k === CONFIG.INV_KINDS.FIRST; }

function lastWhere_(list, fn) {
  for (var i = list.length - 1; i >= 0; i--) if (fn(list[i])) return list[i];
  return null;
}

/** Pembanding untuk cek check-out: hitungan saat check-in tamu ini, kalau tidak ada pakai standar unit. */
function outRef_(stay, checks, std) {
  var u = stay.unit.toLowerCase();
  var c = lastWhere_(checks, function (x) { return x.unit.toLowerCase() === u && x.date === stay.ci && isInKind_(x.kind); });
  if (c) return { counts: c.counts, from: 'Hitungan saat check-in ' + shortLabel_(stay.ci) };
  if (std[u]) return { counts: std[u].counts, from: 'Standar unit' };
  return null;
}

function buildDay_() {
  var today = todayKey_();
  var L = lists_(today);
  var status = getStatusByDate_(today);
  var photos = getPhotosByDate_(today, L.checkins);
  var units = {};
  L.checkins.concat(L.checkouts).forEach(function (s) { units[s.unit.toLowerCase()] = true; });
  var checks = getInvChecks_(function (o) { return units[o.unit.toLowerCase()]; });
  var std = getStandards_();
  var stdOut = {};

  var checkins = L.checkins.map(function (s) {
    var u = s.unit.toLowerCase();
    var inv = lastWhere_(checks, function (x) { return x.unit.toLowerCase() === u && x.date === today && isInKind_(x.kind); });
    if (std[u]) stdOut[u] = std[u].counts;
    s.state = status[u] || { status: CONFIG.DEFAULT_STATUS, note: '', staff: '', time: '' };
    s.areas = areasFor_({ bed: s.bed, bath: s.bath });
    s.photos = photos[u] || [];
    s.inv = inv ? { kind: inv.kind, result: inv.result, short: inv.short, broken: inv.broken, staff: inv.staff, time: inv.time, counts: inv.counts } : null;
    s.hasStd = !!std[u];
    s.turnover = L.checkouts.some(function (o) { return o.unit.toLowerCase() === u; });
    s.selfCI = !!hhmm_(s.time) && hhmm_(s.time) >= CONFIG.SELF_CHECKIN_FROM;
    return s;
  });

  var checkouts = L.checkouts.map(function (s) {
    var u = s.unit.toLowerCase();
    var inv = lastWhere_(checks, function (x) { return x.unit.toLowerCase() === u && x.date === today && x.kind === CONFIG.INV_KINDS.OUT; });
    s.inv = inv ? { result: inv.result, short: inv.short, broken: inv.broken, note: inv.note, staff: inv.staff, time: inv.time, counts: inv.counts } : null;
    s.ref = outRef_(s, checks, std);
    s.checkinToday = L.checkins.some(function (o) { return o.unit.toLowerCase() === u; });
    return s;
  });

  var linen = linenTable_().rows;
  var inhouse = L.inhouse.map(function (s) {
    var u = s.unit.toLowerCase();
    s.due = linenDue_(s).map(function (x) { return x.d; });
    s.logs = linen.filter(function (r) {
      return clean_(r.unit).toLowerCase() === u && dateKey_(r.ci) === s.ci;
    }).map(function (r) {
      return { d: dateKey_(r.date), time: clean_(r._disp.time), type: clean_(r.type), why: clean_(r.why), staff: clean_(r.staff) };
    });
    return s;
  });

  return {
    today: today, todayLabel: dayLabel_(today),
    items: CONFIG.ITEMS, statuses: CONFIG.STATUSES,
    checkins: checkins, checkouts: checkouts, inhouse: inhouse, std: stdOut,
    units: (function (m) { return Object.keys(m).map(function (k) { return m[k].name; }).sort(); })(getUnits_())
  };
}

/* ================= Riwayat ================= */

function buildHist_(day, unit) {
  if (!isDateKey_(day)) day = todayKey_();
  var u = unit.trim().toLowerCase();
  var keep = function (rUnit) { return !u || clean_(rUnit).toLowerCase() === u; };
  var ev = [];
  statusTable_().rows.forEach(function (r) {
    if (dateKey_(r.date) !== day || !keep(r.unit)) return;
    ev.push({ k: 'room', unit: clean_(r.unit), guest: clean_(r.guest), status: clean_(r.status), note: clean_(r.note),
      photos: clean_(r._disp.photos), inv: clean_(r.inv), staff: clean_(r.staff), time: clean_(r._disp.time) });
  });
  linenTable_().rows.forEach(function (r) {
    if (dateKey_(r.date) !== day || !keep(r.unit)) return;
    ev.push({ k: 'linen', unit: clean_(r.unit), guest: clean_(r.guest), type: clean_(r.type), why: clean_(r.why),
      slot: clean_(r.slot), staff: clean_(r.staff), time: clean_(r._disp.time) });
  });
  getInvChecks_(function (o) { return o.date === day && keep(o.unit); }).forEach(function (o) {
    ev.push({ k: 'inv', unit: o.unit, guest: o.guest, kind: o.kind, result: o.result, short: o.short, broken: o.broken,
      note: o.note, photos: o.photos ? o.photos.split(/\s+/).filter(String) : [], staff: o.staff, time: o.time, counts: o.counts });
  });
  ev.sort(function (a, b) { return hhmm_(a.time) < hhmm_(b.time) ? -1 : hhmm_(a.time) > hhmm_(b.time) ? 1 : 0; });
  return { day: day, dayLabel: dayLabel_(day), today: todayKey_(), events: ev, items: allItems_() };
}

/* ================= Simpan ================= */

function checkStaff_(staff) {
  staff = String(staff || '').trim();
  if (!staff) throw new Error('Tulis nama Anda dulu');
  if (staff.length > CONFIG.MAX_STAFF) throw new Error('Nama staf terlalu panjang (maks ' + CONFIG.MAX_STAFF + ' huruf).');
  return staff;
}
function checkNote_(note) {
  note = String(note || '').trim();
  if (note.length > CONFIG.MAX_NOTE) throw new Error('Catatan terlalu panjang (maks ' + CONFIG.MAX_NOTE + ' huruf).');
  return note;
}
function findIn_(list, key, what) {
  for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
  throw new Error('Tamu ini tidak ada di daftar ' + what + ' hari ini. Muat ulang halaman.');
}
function checkImage_(req) {
  if (!/^image\/(jpeg|png|webp)$/.test(String(req.mime || ''))) throw new Error('File harus berupa foto (JPG/PNG).');
  if (!req.data || typeof req.data !== 'string') throw new Error('Foto kosong.');
}

function apiSaveStatus_(req) {
  var staff = checkStaff_(req.staff);
  var status = String(req.status || '').trim();
  if (CONFIG.STATUSES.indexOf(status) < 0) throw new Error('Pilih kondisi kamar dulu');
  var note = checkNote_(req.note);
  return withLock_(function () {
    var day = buildDay_();
    var a = findIn_(day.checkins, req.key, 'check-in');
    var done = a.areas.filter(function (ar) {
      return a.photos.some(function (p) { return p.slot === ar.id; });
    }).length;
    if (status === 'Siap') {
      if (done < a.areas.length) throw new Error('Belum bisa Siap: area baru ' + done + '/' + a.areas.length + ' berfoto');
      if (!a.inv) throw new Error('Belum bisa Siap: inventori belum dihitung');
    }
    var invText = a.inv ? (a.inv.kind === CONFIG.INV_KINDS.FIRST ? 'Hitungan pertama ' : 'Dihitung ') + a.inv.time : 'Belum dihitung';
    appendStatus_(day.today, a, status, note, staff, done + '/' + a.areas.length, invText);
    return buildDay_();
  });
}

function apiUploadPhoto_(req) {
  var staff = checkStaff_(req.staff);
  checkImage_(req);
  var today = todayKey_();
  var a = findIn_(lists_(today).checkins, req.key, 'check-in');
  var area = null;
  areasFor_({ bed: a.bed, bath: a.bath }).forEach(function (ar) { if (ar.id === req.slot) area = ar; });
  if (!area) throw new Error('Area foto tidak dikenal.');
  var f = savePhotoFile_(today, a.unit, area.label, req.data, req.mime);
  withLock_(function () { appendPhoto_(today, a.unit, area.label, staff, f.url); });
  if (typeof req.thumb === 'string' && /^[A-Za-z0-9+\/=]+$/.test(req.thumb)) {
    cacheThumb_(f.id, 'data:image/jpeg;base64,' + req.thumb);
  }
  return { id: f.id, slot: area.id, area: area.label, staff: staff, time: nowTime_() };
}

function apiThumbs_(ids) {
  var allowed = todayPhotoIds_(todayKey_());
  ids = ids.slice(0, 60).map(String).filter(function (id) { return allowed[id] === true; });
  return ids.length ? getThumbs_(ids) : {};
}

function apiDeletePhoto_(req) {
  var id = String(req.id || '');
  if (!/^[-\w]{20,}$/.test(id)) throw new Error('Foto tidak dikenal.');
  var found = withLock_(function () { return deletePhotoRow_(todayKey_(), id); });
  if (!found) throw new Error('Foto tidak ditemukan (mungkin sudah dihapus). Muat ulang halaman.');
  trashPhotoFile_(id);
  CacheService.getScriptCache().remove('th|' + id);
  return true;
}

function apiSaveLinen_(req) {
  var staff = checkStaff_(req.staff);
  var type = String(req.type || '');
  if (CONFIG.LINEN_TYPES.indexOf(type) < 0) throw new Error('Pilihan linen tidak dikenal.');
  var why = checkNote_(req.why);
  if (type === 'Tidak diganti' && !why) throw new Error('Pilih alasan tidak diganti');
  return withLock_(function () {
    var s = findIn_(lists_(todayKey_()).inhouse, req.key, 'in-house');
    appendLinen_(s, type, why, staff);
    return buildDay_();
  });
}

function apiUploadInvPhoto_(req) {
  checkStaff_(req.staff);
  checkImage_(req);
  var today = todayKey_();
  var L = lists_(today);
  var s = findIn_(L.checkins.concat(L.checkouts), req.key, 'check-in / check-out');
  var item = String(req.item || '');
  if (allItems_().indexOf(item) < 0) throw new Error('Item tidak dikenal.');
  var f = savePhotoFile_(today, s.unit, 'Inventori - ' + item.replace(/\//g, '-'), req.data, req.mime);
  return { url: f.url };
}

function apiSaveInv_(req) {
  var staff = checkStaff_(req.staff);
  var note = checkNote_(req.note);
  var mode = req.mode === 'out' ? 'out' : 'in';
  var counts = {}, broken = {};
  allItems_().forEach(function (n) {
    var c = Number(req.counts && req.counts[n]);
    if (!(c >= 0 && c <= CONFIG.MAX_QTY && Math.floor(c) === c)) throw new Error('Jumlah "' + n + '" belum diisi dengan benar.');
    counts[n] = c;
    var b = Number(req.broken && req.broken[n]) || 0;
    if (mode === 'out' && b > 0) broken[n] = Math.min(Math.floor(b), CONFIG.MAX_QTY);
  });
  var photos = (Array.isArray(req.photos) ? req.photos : []).map(String)
    .filter(function (u) { return /^https:\/\/drive\.google\.com\/file\/d\/[-\w]{20,}\/view$/.test(u); }).slice(0, 30);

  return withLock_(function () {
    var today = todayKey_();
    var L = lists_(today);
    var std = getStandards_();
    if (mode === 'in') {
      var s = findIn_(L.checkins, req.key, 'check-in');
      var st = std[s.unit.toLowerCase()];
      if (!st) {
        appendInv_(s, CONFIG.INV_KINDS.FIRST, counts, {}, note, photos, staff, null);
        setStandard_(s.unit, counts, 'Hitungan pertama, ' + staff);
      } else {
        appendInv_(s, CONFIG.INV_KINDS.IN, counts, {}, note, photos, staff, st.counts);
      }
    } else {
      var o = findIn_(L.checkouts, req.key, 'check-out');
      var units = {}; units[o.unit.toLowerCase()] = true;
      var ref = outRef_(o, getInvChecks_(function (x) { return units[x.unit.toLowerCase()]; }), std);
      appendInv_(o, CONFIG.INV_KINDS.OUT, counts, broken, note, photos, staff, ref ? ref.counts : null);
    }
    return buildDay_();
  });
}

/* ===== Setup.gs ===== */
/**
 * Setup.gs — jalankan setup() SEKALI dari editor Apps Script setelah menempel kode baru
 * (pilih fungsi "setup" di atas, lalu klik Run).
 * - Menyimpan ID spreadsheet ini di Script Properties
 * - Membuat sheet baru yang belum ada: LinenLog, InventoryCheck, InventoryStandard
 * - Menambah kolom baru di RoomStatus (Nama tamu, Foto area, Inventori)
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
