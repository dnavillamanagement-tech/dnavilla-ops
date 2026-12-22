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
 * `ss` = spreadsheet lain (opsional); tanpa ini dipakai spreadsheet operasional.
 * t.col(name) = index kolom berdasarkan teks judul (untuk kolom item inventori).
 */
function readTable_(sheetName, colMap, required, ss) {
  var sh = ss ? ss.getSheetByName(sheetName) : sheet_(sheetName);
  if (!sh) throw new Error('Sheet "' + sheetName + '" tidak ditemukan.');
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
