/**
 * Laundry.gs — pencatatan linen & towel yang dibawa vendor laundry.
 * Data disimpan di spreadsheet TERPISAH (dipakai akunting). ID-nya ada di Script Properties (LAUNDRY_ID),
 * tidak ditulis di repository ini. Harga tidak pernah dikirim ke aplikasi staf.
 *
 * Satu batch = unit (atau kompleks, kalau "Dicatat per" = Kompleks) + tanggal diserahkan ke vendor.
 * Sheet Kirim: 1 baris per batch. Sheet Verifikasi: 1 baris per penerimaan (1 nota), kolom kuning diisi akunting.
 */

var LAUNDRY_SS_ = null;
function laundryOn_() { return !!PropertiesService.getScriptProperties().getProperty('LAUNDRY_ID'); }

function laundrySs_() {
  if (LAUNDRY_SS_) return LAUNDRY_SS_;
  var id = PropertiesService.getScriptProperties().getProperty('LAUNDRY_ID');
  if (!id) throw new Error('Laundry belum diaktifkan. Jalankan setup() dari editor Apps Script.');
  try { LAUNDRY_SS_ = SpreadsheetApp.openById(id); } catch (e) { throw new Error('Spreadsheet laundry tidak bisa dibuka.'); }
  return LAUNDRY_SS_;
}

function laundryTable_(which, required) {
  var L = CONFIG.LAUNDRY;
  return readTable_(L.SHEETS[which], L.COLS[which], required, laundrySs_());
}
function kirimTable_() { return laundryTable_('KIRIM', ['id', 'date', 'time', 'place', 'asal', 'vendor', 'total', 'staff', 'left', 'detail', 'status']); }
function terimaTable_() { return laundryTable_('TERIMA', ['status', 'date', 'time', 'id', 'vendor', 'sent', 'total', 'left', 'staff', 'photo', 'due', 'extra', 'bill', 'diff']); }

/** Teks dari staf tidak boleh dibaca Google Sheet sebagai rumus. */
function text_(v) { v = String(v == null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }

function sheetDate_(key) { return Utilities.parseDate(key, CONFIG.TIMEZONE, 'yyyy-MM-dd'); }

function colLetter_(i) {
  var s = '';
  for (i = i + 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;
  return s;
}

function laundryQty_(t, r) {
  var o = {};
  CONFIG.LAUNDRY.ITEMS.forEach(function (n) { o[n] = Math.max(0, parseInt(r._raw[t.col(n)], 10) || 0); });
  return o;
}
function sumQty_(o) { return Object.keys(o).reduce(function (a, n) { return a + o[n]; }, 0); }

/* ---------- Unit, vendor, nama item di nota ---------- */

function laundryPlaces_() {
  var t = laundryTable_('UNIT', ['komplek', 'unit', 'vendor', 'per']);
  var out = [], byName = {};
  t.rows.forEach(function (r) {
    var unit = clean_(r.unit), komplek = clean_(r.komplek);
    if (!unit) return;
    var kol = clean_(r.per).toLowerCase() === 'kompleks';
    var name = kol ? 'Kompleks ' + komplek : unit;
    var p = byName[name.toLowerCase()];
    if (!p) {
      p = byName[name.toLowerCase()] = { name: name, komplek: komplek, kol: kol, vendor: clean_(r.vendor), units: [] };
      out.push(p);
    }
    p.units.push(unit);
  });
  return out;
}

function laundryVendors_() {
  var t = laundryTable_('NOTA', ['vendor']);
  var out = {};
  t.rows.forEach(function (r) {
    var m = {};
    CONFIG.LAUNDRY.ITEMS.forEach(function (n) { var i = t.col(n); if (i >= 0 && clean_(r._raw[i])) m[n] = clean_(r._raw[i]); });
    out[clean_(r.vendor)] = m;
  });
  return out;
}

/* ---------- Baca ---------- */

/** Semua batch beserta penerimaannya. */
function laundryBatches_() {
  var k = kirimTable_(), v = terimaTable_(), byId = {}, list = [];
  k.rows.forEach(function (r) {
    var id = clean_(r.id);
    if (!id) return;
    var b = {
      id: id, _row: r._row, day: dateKey_(r.date), time: clean_(r._disp.time), place: clean_(r.place),
      asal: clean_(r.asal) ? clean_(r.asal).split(/\s*,\s*/) : [], src: clean_(r.src), vendor: clean_(r.vendor),
      sent: laundryQty_(k, r), orang: clean_(r.orang), staff: clean_(r.staff), photo: !!clean_(r.photo), note: clean_(r.note), recs: []
    };
    byId[id] = b; list.push(b);
  });
  v.rows.forEach(function (r) {
    var b = byId[clean_(r.id)];
    if (b) b.recs.push({ day: dateKey_(r.date), time: clean_(r._disp.time), staff: clean_(r.staff), got: laundryQty_(v, r), rus: clean_(r.rus), note: clean_(r.note) });
  });
  return { kirim: k, terima: v, list: list, byId: byId };
}

/** Jumlah yang belum kembali per item (minus = lebih). upto = hitung hanya n penerimaan pertama. */
function laundryLeft_(b, upto) {
  var o = {}, recs = upto == null ? b.recs : b.recs.slice(0, upto);
  CONFIG.LAUNDRY.ITEMS.forEach(function (n) { o[n] = b.sent[n] - recs.reduce(function (a, r) { return a + r.got[n]; }, 0); });
  return o;
}
function laundryShort_(left) { return Object.keys(left).reduce(function (a, n) { return a + Math.max(0, left[n]); }, 0); }
function laundryText_(o) {
  return Object.keys(o).filter(function (n) { return o[n] > 0; }).map(function (n) { return n + ' ' + o[n]; }).join(', ');
}

function buildLaundry_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('laundry');
  var today = todayKey_();
  if (hit) { hit = JSON.parse(hit); if (hit.today === today) return hit; }
  var from = addDays_(today, -CONFIG.LAUNDRY.SHOW_DONE_DAYS);
  var out = {
    today: today, items: CONFIG.LAUNDRY.ITEMS, lateDays: CONFIG.LAUNDRY.LATE_DAYS, src: CONFIG.LAUNDRY.SRC,
    places: laundryPlaces_(), vendors: laundryVendors_(),
    list: laundryBatches_().list.filter(function (b) {
      var last = b.recs.length ? b.recs[b.recs.length - 1].day : b.day;
      return laundryShort_(laundryLeft_(b)) > 0 || last >= from;
    }).map(function (b) { delete b._row; return b; })
  };
  try { cache.put('laundry', JSON.stringify(out), CONFIG.CACHE_SECONDS); } catch (e) { /* terlalu besar untuk cache */ }
  return out;
}
function laundryFresh_() { CacheService.getScriptCache().remove('laundry'); return buildLaundry_(); }

/** Kegiatan laundry satu tanggal untuk Riwayat. */
function laundryHist_(day, u) {
  var ev = [];
  if (!laundryOn_()) return ev;
  laundryBatches_().list.forEach(function (b) {
    if (u && b.place.toLowerCase() !== u && !b.asal.some(function (x) { return x.toLowerCase() === u; })) return;
    var asal = b.asal.length ? 'dari ' + b.asal.join(', ') : '';
    if (b.day === day) ev.push({ k: 'laundry', unit: b.place, guest: '', act: 'Dikirim', total: sumQty_(b.sent), kurang: 0,
      detail: [laundryText_(b.sent), asal, b.vendor, b.orang ? 'diambil ' + b.orang : '', b.note].filter(String).join(' · '), staff: b.staff, time: b.time });
    b.recs.forEach(function (r, i) {
      if (r.day !== day) return;
      var left = laundryLeft_(b, i + 1), kur = laundryShort_(left);
      ev.push({ k: 'laundry', unit: b.place, guest: '', act: 'Diterima', total: sumQty_(r.got), kurang: kur,
        detail: ['kiriman ' + shortLabel_(b.day), kur ? 'Kurang: ' + laundryText_(left) : '', r.rus ? 'Rusak/noda: ' + r.rus : '', b.vendor, r.note].filter(String).join(' · '),
        staff: r.staff, time: r.time });
    });
  });
  return ev;
}

/* ---------- Simpan ---------- */

function checkQty_(src) {
  var o = {};
  CONFIG.LAUNDRY.ITEMS.forEach(function (n) {
    var c = Number(src && src[n] || 0);
    if (!(c >= 0 && c <= CONFIG.MAX_QTY && Math.floor(c) === c)) throw new Error('Jumlah "' + n + '" belum diisi dengan benar.');
    o[n] = c;
  });
  return o;
}
function checkPhotoUrl_(u) {
  u = String(u || '');
  if (u && !/^https:\/\/drive\.google\.com\/file\/d\/[-\w]{20,}\/view$/.test(u)) throw new Error('Foto tidak dikenal. Ambil ulang fotonya.');
  return u;
}
function findPlace_(name) {
  var n = String(name || '').toLowerCase();
  var p = laundryPlaces_().filter(function (x) { return x.name.toLowerCase() === n; })[0];
  if (!p) throw new Error('Unit ini tidak ada di sheet Unit laundry.');
  return p;
}

/** Kunci + cegah simpan dobel: permintaan dengan rid yang sama hanya ditulis sekali. */
function laundrySave_(req, fn) {
  var rid = String(req.rid || '');
  if (!/^[\w-]{8,60}$/.test(rid)) throw new Error('Permintaan tidak valid. Muat ulang halaman.');
  return withLock_(function () {
    var cache = CacheService.getScriptCache(), dup = !!cache.get('rid|' + rid);
    if (!dup) {
      fn();
      SpreadsheetApp.flush();
      cache.put('rid|' + rid, '1', 21600);
    }
    var out = laundryFresh_();
    out.dup = dup;
    return out;
  });
}

function apiLaundryPhoto_(req) {
  checkStaff_(req.staff);
  checkImage_(req);
  var p = findPlace_(req.place);
  var f = savePhotoFile_(todayKey_(), p.name, req.kind === 'nota' ? 'Nota laundry' : 'Kirim laundry', req.data, req.mime);
  return { url: f.url };
}

function apiLaundrySend_(req) {
  var staff = checkStaff_(req.staff), note = checkNote_(req.note);
  var qty = checkQty_(req.qty), photo = checkPhotoUrl_(req.photo);
  var orang = String(req.orang || '').trim().slice(0, CONFIG.MAX_STAFF);
  if (!sumQty_(qty)) throw new Error('Isi jumlah linen dan towel dulu');
  if (!orang) throw new Error('Tulis nama petugas vendor');
  var p = findPlace_(req.place), src = '', asal = [];
  if (p.kol) {
    src = CONFIG.LAUNDRY.KOL;
    asal = p.units.filter(function (u) { return Array.isArray(req.asal) && req.asal.indexOf(u) >= 0; });
    if (!asal.length) throw new Error('Tandai linen dari unit mana');
  } else {
    src = String(req.src || '');
    if (CONFIG.LAUNDRY.SRC.indexOf(src) < 0) throw new Error('Pilih asal linen');
  }
  return laundrySave_(req, function () {
    var B = laundryBatches_(), t = B.kirim, ix = t.idx, row, r;
    if (req.edit) {
      var old = B.byId[String(req.edit)];
      if (!old || old.place.toLowerCase() !== p.name.toLowerCase()) throw new Error('Kiriman tidak ditemukan. Muat ulang halaman.');
      if (old.recs.length) throw new Error('Kiriman ini sudah diterima, jadi tidak bisa diubah lagi.');
      r = old._row;
      row = t.rows.filter(function (x) { return x._row === r; })[0]._raw.slice();
      row[ix.staff] = text_(row[ix.staff]);
      note = [note.replace(/ ?\(diperbaiki [^)]*\)$/, ''), '(diperbaiki ' + staff.replace(/[()]/g, '') + ' ' + todayKey_() + ' ' + nowTime_() + ')'].filter(String).join(' ');
    } else {
      var day = todayKey_(), id = p.name + ' · ' + day, n = 1;
      while (B.byId[id]) id = p.name + ' · ' + day + ' (' + (++n) + ')';
      row = newRow_(t); r = t.sheet.getLastRow() + 1;
      row[ix.id] = id; row[ix.date] = sheetDate_(day); row[ix.time] = nowTime_();
      row[ix.place] = p.name; row[ix.vendor] = p.vendor; row[ix.staff] = text_(staff);
    }
    var total = sumQty_(qty);
    row[ix.asal] = asal.join(', ');
    if (ix.src >= 0) row[ix.src] = src;
    CONFIG.LAUNDRY.ITEMS.forEach(function (n) { row[t.col(n)] = qty[n]; });
    row[ix.total] = total; row[ix.left] = total; row[ix.detail] = '';
    if (ix.orang >= 0) row[ix.orang] = text_(orang);
    if (ix.photo >= 0 && (photo || !req.edit)) row[ix.photo] = photo;
    if (ix.note >= 0) row[ix.note] = text_(note);
    row[ix.status] = '';
    t.sheet.getRange(r, 1, 1, row.length).setValues([row]);
    var L = function (k) { return '$' + colLetter_(ix[k]) + r; };
    t.sheet.getRange(r, ix.status + 1).setFormula('=IF(' + L('left') + '=0,"Lengkap",IF(' + L('left') + '<' + L('total') + ',"Kurang",IF(TODAY()>' + L('date') + '+' + CONFIG.LAUNDRY.LATE_DAYS + ',"Terlambat","Di vendor")))');
    laundryFormat_(t, r);
  });
}

function apiLaundryReceive_(req) {
  var staff = checkStaff_(req.staff), note = checkNote_(req.note);
  var got = checkQty_(req.got), rus = checkQty_(req.rus), photo = checkPhotoUrl_(req.photo);
  if (!sumQty_(got)) throw new Error('Belum ada yang diterima.');
  if (!photo) throw new Error('Foto notanya dulu');
  CONFIG.LAUNDRY.ITEMS.forEach(function (n) { rus[n] = Math.min(rus[n], got[n]); });
  return laundrySave_(req, function () {
    var B = laundryBatches_(), b = B.byId[String(req.id || '')], t = B.terima, ix = t.idx, k = B.kirim;
    if (!b) throw new Error('Kiriman tidak ditemukan. Muat ulang halaman.');
    if (b.recs.length !== Number(req.n)) throw new Error('Penerimaan laundry ini baru saja diisi orang lain. Kembali lalu muat ulang.');
    if (!laundryShort_(laundryLeft_(b))) throw new Error('Laundry ini sudah lengkap.');
    b.recs.push({ got: got });
    var left = laundryLeft_(b), kurang = laundryShort_(left);
    var row = newRow_(t), r = t.sheet.getLastRow() + 1, set = function (key, v) { if (ix[key] >= 0) row[ix[key]] = v; };
    set('date', sheetDate_(todayKey_())); set('time', nowTime_()); set('id', b.id); set('asal', b.asal.join(', '));
    set('vendor', b.vendor); set('sentDay', sheetDate_(b.day)); set('sent', sumQty_(b.sent)); set('total', sumQty_(got));
    set('rus', laundryText_(rus)); set('note', text_(note)); set('staff', text_(staff)); set('photo', photo);
    CONFIG.LAUNDRY.ITEMS.forEach(function (n) { row[t.col(n)] = got[n]; });
    t.sheet.getRange(r, 1, 1, row.length).setValues([row]);
    laundryFormulas_(t, k, r);
    laundryFormat_(t, r);
    k.sheet.getRange(b._row, k.idx.left + 1).setValue(kurang);
    var extra = {}; Object.keys(left).forEach(function (n) { extra[n] = -left[n]; });
    k.sheet.getRange(b._row, k.idx.detail + 1).setValue([laundryText_(left), laundryText_(extra) ? 'Lebih: ' + laundryText_(extra) : ''].filter(String).join('; '));
  });
}

/** Rumus akunting di baris penerimaan. Harga dipilih dari baris Harga yang berlaku pada tanggal kirim. */
function laundryFormulas_(t, k, r) {
  var ix = t.idx, it = CONFIG.LAUNDRY.ITEMS, H = CONFIG.LAUNDRY.SHEETS.HARGA;
  var c = function (i) { return '$' + colLetter_(i) + r; }, L = function (key) { return c(ix[key]); };
  var qty = c(t.col(it[0])) + ':' + c(t.col(it[it.length - 1]));
  var last = colLetter_(1 + it.length);
  var cond = H + '!$A$2:$A=' + L('vendor') + ',' + H + '!$B$2:$B<=' + L('sentDay');
  var price = 'INDEX(SORT(FILTER(' + H + '!$C$2:$' + last + ',' + cond + '),FILTER(' + H + '!$B$2:$B,' + cond + '),FALSE),1,0)';
  var put = function (key, f) { t.sheet.getRange(r, ix[key] + 1).setFormula(f); };
  put('due', '=IFERROR(SUMPRODUCT(' + qty + ',' + price + '),0)');
  put('status', '=LET(p,' + price + ',k,IFERROR(SUMPRODUCT((' + qty + '>0)*(p="")),1),IF(k>0,"Harga belum ada",IF(' + L('bill') + '="","Belum dicek",IF(' +
    L('bill') + '=' + L('due') + '+' + L('extra') + ',"Cocok","Selisih"))))');
  put('diff', '=IF(OR(' + L('bill') + '="",' + L('status') + '="Harga belum ada"),"",' + L('bill') + '-' + L('due') + '-' + L('extra') + ')');
  var K = CONFIG.LAUNDRY.SHEETS.KIRIM, kc = function (key) { var x = '$' + colLetter_(k.idx[key]); return K + '!' + x + ':' + x; };
  put('left', '=IFERROR(INDEX(' + kc('left') + ',MATCH(' + L('id') + ',' + kc('id') + ',0)),"")');
}

function laundryFormat_(t, r) {
  t.sheet.getRange(r, t.idx.date + 1).setNumberFormat('yyyy-mm-dd');
  t.sheet.getRange(r, t.idx.time + 1).setNumberFormat('hh:mm');
  if (t.idx.sentDay >= 0) t.sheet.getRange(r, t.idx.sentDay + 1).setNumberFormat('yyyy-mm-dd');
}

/* ---------- Setup ---------- */

/** Dipanggil dari setup(). Hanya memeriksa; isi spreadsheet laundry tidak diubah. */
function setupLaundry_() {
  var props = PropertiesService.getScriptProperties();
  if (CONFIG.LAUNDRY.ID) props.setProperty('LAUNDRY_ID', CONFIG.LAUNDRY.ID);
  if (!laundryOn_()) { Logger.log('LAUNDRY: belum aktif (ID spreadsheet laundry belum diisi).'); return; }
  LAUNDRY_SS_ = null;
  var it = CONFIG.LAUNDRY.ITEMS;
  var k = kirimTable_(), v = terimaTable_(), h = laundryTable_('HARGA', ['vendor', 'from']), nota = laundryVendors_();
  it.forEach(function (n, i) {
    if (k.col(n) < 0) throw new Error('Sheet Kirim: kolom "' + n + '" tidak ada.');
    if (v.col(n) !== v.col(it[0]) + i) throw new Error('Sheet Verifikasi: urutan kolom item harus sama dengan di Config (' + n + ').');
    if (h.col(n) !== i + 2) throw new Error('Sheet Harga: kolom "' + n + '" harus di kolom ' + colLetter_(i + 2) + '.');
  });
  CacheService.getScriptCache().remove('laundry');
  var places = laundryPlaces_(), units = getUnits_(), known = {};
  places.forEach(function (p) {
    p.units.forEach(function (u) { known[u.toLowerCase()] = true; });
    if (!p.vendor || !nota[p.vendor]) Logger.log('PERHATIAN laundry: vendor untuk ' + p.name + ' belum benar.');
  });
  Object.keys(units).forEach(function (u) { if (!known[u]) Logger.log('PERHATIAN laundry: unit "' + units[u].name + '" belum ada di sheet Unit laundry.'); });
  Logger.log('LAUNDRY OK. Spreadsheet: ' + laundrySs_().getName() + ' | ' + places.length + ' unit/kompleks, ' + Object.keys(nota).length + ' vendor.');
}
