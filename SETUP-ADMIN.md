# Pesona Undangan — sistem admin dan RSVP

Implementasi tahap awal untuk banyak undangan dengan satu akun admin. Pelanggan tidak memiliki akun; admin mengelola semua undangan.

## File baru
- `admin.html`: login dan dashboard admin.
- `undangan.html`: halaman undangan publik dinamis.
- `functions/api/[[path]].js`: API Pages Functions (login, pengelolaan undangan, RSVP, ucapan).
- `schema.sql`: skema Cloudflare D1.

## Konfigurasi Cloudflare (wajib sebelum digunakan)
1. Di Cloudflare Dashboard buka **Workers & Pages** → proyek Pages Pesona Undangan.
2. Buka **Settings → Bindings → Add → D1 database**.
3. Isi **Variable name** persis `DB`, lalu pilih database D1. Jika belum ada, buat database baru bernama `pesona-undangan-db`.
4. Buka database D1 → Console, lalu jalankan seluruh isi file `schema.sql` dari repositori ini.
5. Di proyek Pages buka **Settings → Variables and Secrets**. Tambahkan dua **Secret** (bukan plain text):
   - `ADMIN_PASSWORD`: kata sandi admin kuat yang hanya Anda ketahui.
   - `SESSION_SECRET`: string acak rahasia minimal 32 karakter (disarankan 64 karakter atau lebih).
   Jangan kirim atau menaruh kedua nilai ini di GitHub, chat, atau file HTML.
6. Pastikan binding dan secrets diatur untuk **Production**. Atur Preview juga hanya jika ingin menguji deployment preview.
7. Deploy ulang proyek setelah binding dan secrets dibuat. Pages Functions memerlukan deployment Git yang menyertakan folder `functions`; Direct Upload tidak mendukung Functions.

## Cara pakai setelah deployment dan konfigurasi
- Buka `https://pesonaundangan.my.id/admin.html` lalu login.
- Pilih **Buat Undangan**, isi slug (huruf kecil, angka, tanda hubung), data pasangan, acara, foto/galeri URL, musik URL, rekening, dan WhatsApp.
- Simpan. Tautan publik akan berbentuk `https://pesonaundangan.my.id/undangan.html?slug=nama-pasangan`.
- Tombol **Laporan** menampilkan RSVP dan ucapan. Ucapan tamu baru berstatus pending sampai disetujui admin.
- Status undangan dapat diubah menjadi nonaktif. Penghapusan undangan juga menghapus RSVP dan ucapan terkait.

## Catatan penting
- Jangan aktifkan/umumkan URL admin sebelum secrets dan database disiapkan.
- Foto, galeri, dan musik saat ini dimasukkan sebagai URL HTTPS; gunakan URL file yang memang boleh ditampilkan secara publik.
- File lama `generator-undangan.html` dipertahankan untuk sementara agar tidak mengubah pengalaman website yang sudah ada. Setelah sistem admin terpasang dan diuji, tombol generator publik perlu diarahkan ke admin atau dihapus dari homepage.
- Ini adalah tahap awal. Sebelum dipakai untuk klien sungguhan, uji seluruh alur di deployment Preview: login, membuat undangan, RSVP, ucapan, moderasi, nonaktif, dan hapus. Tambahkan perlindungan anti-spam tambahan bila volume tamu meningkat.
