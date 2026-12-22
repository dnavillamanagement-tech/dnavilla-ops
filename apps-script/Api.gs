/**
 * Api.gs — Apps Script dipakai sebagai "server data" (JSON API) untuk aplikasi di GitHub Pages.
 * GET  ?a=day            → data hari ini (check-in, in-house, check-out)
 * GET  ?a=hist&d=&u=     → riwayat satu tanggal
 * GET  ?a=laundry        → kiriman laundry yang belum kembali + yang baru selesai
 * GET  ?a=thumbs&ids=    → foto mini
 * POST {a: 'saveStatus' | 'uploadPhoto' | 'deletePhoto' | 'saveLinen' | 'uploadInvPhoto' | 'saveInv'
 *       | 'laundryPhoto' | 'laundrySend' | 'laundryReceive', ...}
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
      case 'laundry': return buildLaundry_();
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
      case 'laundryPhoto': return apiLaundryPhoto_(req);
      case 'laundrySend': return apiLaundrySend_(req);
      case 'laundryReceive': return apiLaundryReceive_(req);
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
    items: CONFIG.ITEMS, statuses: CONFIG.STATUSES, laundryOn: laundryOn_(),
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
  // Masalah di spreadsheet laundry tidak boleh menghentikan Riwayat yang lain.
  try { ev = ev.concat(laundryHist_(day, u)); } catch (e) { console.error(e && e.stack || e); }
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
