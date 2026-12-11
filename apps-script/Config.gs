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
