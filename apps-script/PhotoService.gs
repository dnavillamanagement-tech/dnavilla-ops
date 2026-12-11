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
