# DNA Villa — Operasional

Aplikasi HP untuk tim operasional: **Hari Ini** (check-in, in-house, check-out), **room control** dengan foto per area,
**linen & towel** (ganti setiap 3 hari dari check-in), **inventori** saat check-in dan check-out, **laundry** ke vendor (kirim, terima, selisih), dan **Riwayat** (unduh PDF / CSV).

- Tampilan: halaman statis di GitHub Pages (`index.html`, `app.js`, `style.css`, `config.js`). Tidak perlu login.
- Data: Google Sheet DNA Villa, lewat Apps Script yang dipasang sebagai Web app (alamatnya di `config.js`).
- Kode Apps Script ada di `apps-script/`. File `SALIN-INI.gs` adalah gabungan semuanya untuk ditempel ke editor Apps Script
  (dibuat dengan `sh tools/gabung.sh`).

## Sheet yang dipakai
| Sheet | Diisi oleh | Satu baris = |
|---|---|---|
| Arrivals | Tim reservasi | 1 booking (wajib ada tanggal check-in & check-out) |
| Units | Admin | 1 unit (jumlah kamar tidur & kamar mandi) |
| RoomStatus | Aplikasi | 1 kali simpan status kamar |
| RoomPhotos | Aplikasi | 1 foto area |
| LinenLog | Aplikasi | 1 kegiatan linen (Sudah diganti / Diminta tamu / Tidak diganti) |
| InventoryCheck | Aplikasi | 1 kali hitung inventori (1 kolom per item) |
| InventoryStandard | Otomatis dari hitungan pertama, boleh dikoreksi | 1 unit |

`setup()` membuat sheet & kolom yang belum ada. Data lama tidak diubah.

## Laundry linen & towel
Data laundry disimpan di spreadsheet terpisah milik akunting. ID-nya **tidak ditulis di repository ini** (publik):
isi `CONFIG.LAUNDRY.ID` langsung di editor Apps Script, lalu jalankan `setup()`; ID disimpan di Script Property `LAUNDRY_ID`.
Selama ID belum diisi, menu Laundry tidak tampil di aplikasi. Harga tidak pernah dikirim ke aplikasi staf.

| Sheet | Diisi oleh | Satu baris = |
|---|---|---|
| Kirim | Aplikasi | 1 kiriman (unit atau kompleks kolektif + tanggal diserahkan) |
| Verifikasi | Aplikasi; kolom kuning oleh akunting | 1 penerimaan / 1 nota |
| Harga | Akunting | harga per vendor mulai tanggal tertentu (harga berubah = tambah baris baru) |
| Unit | Admin | unit, vendor, dan dicatat per Unit / Kompleks |
| NamaNota | Admin | nama item di nota tiap vendor |
| Rekap | Rumus | ringkasan bulanan per vendor |

## Mengubah daftar item inventori
Ubah `ITEMS` di `apps-script/Config.gs`, jalankan `sh tools/gabung.sh`, tempel ulang `SALIN-INI.gs`, jalankan `setup()`,
lalu Deploy → Manage deployments → Edit → New version.
