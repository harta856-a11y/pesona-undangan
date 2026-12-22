# Pesona Undangan — pemasangan admin pada Cloudflare Worker

Website saat ini menggunakan **Worker dengan static assets**, bukan Cloudflare Pages. Karena itu folder `functions/` tidak otomatis berjalan sebagai Pages Functions. Gunakan Worker API terpisah untuk menjaga website statis yang sudah aktif tetap aman.

## A. Database D1
1. Buat D1 database bernama `pesona-undangan-db`.
2. Jalankan seluruh `schema.sql` pada Console database.
3. Pastikan tabel `invitations`, `rsvps`, `wishes`, dan `login_attempts` muncul.

## B. Buat Worker API terpisah
1. Cloudflare Dashboard → **Compute → Workers & Pages**.
2. Klik **Create** / **Create application** → **Create Worker**.
3. Beri nama `pesona-undangan-api`.
4. Setelah Worker dibuat, buka **Edit code**.
5. Di GitHub branch `fitur-admin-d1-undangan`, buka file `cloudflare-worker.js`, salin seluruh isinya, lalu tempel menggantikan kode contoh di editor Worker.
6. Klik **Deploy**.

Worker ini hanya menangani API. Worker website statis yang sudah ada tidak perlu dihapus atau diganti.

## C. Pasang binding D1 pada Worker API
1. Buka Worker `pesona-undangan-api` → **Settings** → **Bindings**.
2. Tambahkan **D1 database**.
3. Variable name harus persis `DB`.
4. Pilih database `pesona-undangan-db`, lalu simpan.

## D. Pasang dua Secret pada Worker API
Pada Worker `pesona-undangan-api` → **Settings** → **Variables and Secrets**, tambahkan sebagai **Secret**:
- `ADMIN_PASSWORD`: kata sandi admin yang kuat.
- `SESSION_SECRET`: nilai acak rahasia minimal 32 karakter (disarankan 64 karakter).

Jangan kirim nilai rahasia ini melalui chat atau menyimpannya di GitHub. Gunakan password manager untuk menyimpannya.

## E. Arahkan hanya URL API ke Worker API
1. Buka Worker `pesona-undangan-api` → **Settings** → **Domains & Routes**.
2. Tambahkan route: `pesonaundangan.my.id/api/*`.
3. Pilih zone/domain `pesonaundangan.my.id`.
4. Simpan.

Route khusus `/api/*` membuat halaman statis tetap ditangani Worker website yang lama, sedangkan endpoint API ditangani Worker API baru. Pastikan route tidak memakai pola seluruh domain.

## F. Uji
Setelah semua binding, secret, dan route terpasang:
- Buka `https://pesonaundangan.my.id/admin.html`.
- Login menggunakan kata sandi admin.
- Buat undangan uji dengan slug unik.
- Buka URL undangan yang dihasilkan.
- Kirim satu RSVP dan satu ucapan uji.
- Pastikan data muncul pada laporan admin.

Jangan menggabungkan atau menghapus Worker website lama. Jika halaman website atau API tidak berjalan, hapus route `/api/*` dari Worker API untuk mengembalikan semua permintaan ke konfigurasi sebelumnya.

## Catatan keamanan
- Hanya satu akun admin yang tersedia melalui Secret `ADMIN_PASSWORD`.
- Tamu tidak perlu login untuk RSVP/ucapan.
- Ucapan baru berstatus pending dan harus disetujui admin sebelum tampil.
- Gunakan deployment dan uji alur lengkap sebelum menerima data klien sungguhan.
