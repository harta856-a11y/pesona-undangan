PESONA UNDANGAN — PAKET WEBSITE AWAL

1. Ekstrak ZIP ke folder di laptop.
2. Buka index.html di browser untuk pratinjau.
3. Edit index.html: ganti nomor WhatsApp contoh 6281234567890 dengan nomor bisnis (format internasional tanpa +).
4. Edit contoh-undangan.html: nama pasangan, tanggal, lokasi, dan tautan Google Maps.
5. Buat repository GitHub bernama pesona-undangan dan unggah index.html, contoh-undangan.html, style.css.
6. Cloudflare Dashboard > Workers & Pages > Create > Pages > Connect to Git. Pilih repository dan deploy sebagai situs HTML statis (build command kosong; ikuti nilai output directory yang diminta dashboard).
7. Uji alamat *.pages.dev. Jika sudah benar, Pages > Custom domains > Set up a custom domain > masukkan pesonaundangan.my.id.
8. Ikuti instruksi DNS/nameserver Cloudflare dan registrar persis seperti yang ditampilkan. Jangan hapus record email/DNS lain tanpa memeriksa dampaknya.

Paket ini merupakan website statis awal; belum ada dashboard admin, database RSVP, pembayaran, atau generator otomatis.
Dokumentasi: https://developers.cloudflare.com/pages/
