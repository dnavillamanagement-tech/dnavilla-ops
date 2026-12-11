# DNA Villa — Operasional

Aplikasi HP untuk tim operasional: **Hari Ini** (check-in, in-house, check-out), **room control** dengan foto per area,
**linen & towel** (ganti setiap 3 hari dari check-in), **inventori** saat check-in dan check-out, dan **Riwayat** (unduh PDF / CSV).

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

## Mengubah daftar item inventori
Ubah `ITEMS` di `apps-script/Config.gs`, jalankan `sh tools/gabung.sh`, tempel ulang `SALIN-INI.gs`, jalankan `setup()`,
lalu Deploy → Manage deployments → Edit → New version.
