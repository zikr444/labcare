# LabCare · Polimedia PSDKU Medan

Portal pelaporan komputer Lab Desain Grafis. Proyek ini memakai Next.js 16, React 19, serta Supabase (Postgres lewat PostgREST) sebagai database. Semua font, ilustrasi dan QR diproses tanpa layanan gambar eksternal.

## Jalankan di laptop

Gunakan Node.js 22 atau lebih baru dengan npm. Buat proyek Supabase, jalankan `supabase-schema.sql` sekali di SQL Editor, lalu salin `.env.example` menjadi `.env.local` dan isi `SUPABASE_URL` serta `SUPABASE_SERVICE_ROLE_KEY` (kunci rahasia server, jangan pernah diberi awalan `NEXT_PUBLIC_`). Ekstrak ZIP, buka terminal di folder yang memuat package.json, kemudian jalankan perintah berikut.

```sh
npm ci
npm run teknisi -- tek-lab "Teknisi Lab"
npm run dev
```

Simpan ID, kata sandi acak dan kode pemulihan teknisi dari terminal secara pribadi. Perintah akun hanya diperlukan sekali per teknisi. Jangan membagikan layar terminal saat membuat akun. Setiap teknisi sebaiknya memakai akunnya sendiri.

Buka [localhost:3000](http://localhost:3000). Untuk membuat akun mahasiswa, tekan **Daftar mahasiswa**. Gunakan ID unik dan kata sandi 12–128 karakter. Simpan kode pemulihan. Setelah masuk, peran akun menentukan portal yang muncul.

1. Sebagai mahasiswa, pilih komputer dan kirim laporan. Cek nomor tiket pada **Laporan saya**.
2. Di jendela privat browser, masuk sebagai teknisi. Cari tiket, pilih **Tangani**, tulis tindakan dan simpan status.
3. Cek **Detail** tiket dari akun pelapor. Halaman memperbarui data otomatis setiap 30 detik saat aktif, kecuali saat dialog terbuka.
4. Menu akun di kanan atas menyediakan **Ubah kata sandi** dan **Keluar**. Mahasiswa dan teknisi memakai formulir login yang sama.

**Lupa kata sandi?** Gunakan ID pengguna dan kode pemulihan sekali pakai. Kode baru menggantikan kode lama. Mengganti kata sandi juga mencabut semua sesi akun. Tidak ada pengiriman email. Jika kata sandi dan kode hilang sekaligus, pemulihan mandiri tidak tersedia.

## Operasional

- Mahasiswa dapat mendaftar, melihat status 20 PC, melapor, membaca tiket milik sendiri, menguji monitor dan mengikuti panduan PC lambat. Status PC bersama tidak memuat identitas atau keterangan pribadi pelapor.
- Teknisi melihat antrean berdasarkan prioritas, mencatat tindakan, memperbarui status, melihat riwayat, mengekspor CSV sesuai filter, serta mencetak kode QR tiap unit. Tiket selesai tidak dapat diedit lagi lewat portal.
- Tautan QR memakai alamat halaman saat dicetak. Cetak dari alamat HTTPS yang bisa dibuka oleh HP mahasiswa. Alamat localhost pada QR merujuk ke perangkat pemindai.
- Identitas pendaftar mahasiswa belum diverifikasi ke daftar kampus. Batasi akses dengan jaringan atau gerbang login kampus jika diperlukan. Akun teknisi hanya dibuat dari terminal server dengan ID berawalan tek-.
- Database baru kosong (tabel `lc_*`). Tiket dan akun versi lama belum dimigrasikan. Tidak ada akun atau kata sandi bawaan; kunci API hanya dari environment server.

## Menjalankan versi produksi (Vercel + Supabase)

Database tinggal di Supabase, jadi aplikasi bisa jalan serverless di Vercel tanpa volume permanen.

1. Jalankan `supabase-schema.sql` di SQL Editor proyek Supabase. Tabel `lc_users`, `lc_sessions`, `lc_limits`, `lc_tickets`, `lc_events` memakai RLS aktif tanpa policy publik; hanya `service_role` yang bisa mengakses.
2. Di Vercel, impor repository ini (framework Next.js terdeteksi otomatis), lalu isi Environment Variables: `LABCARE_ORIGIN` (URL HTTPS produksi tanpa path), `SUPABASE_URL`, dan `SUPABASE_SERVICE_ROLE_KEY`. Kunci service_role rahasia: hanya di server, jangan pernah `NEXT_PUBLIC_`.
3. Deploy. Akun teknisi dibuat dari komputer sendiri dengan env yang sama: salin `.env.example` menjadi `.env.local`, isi nilainya, lalu `npm ci && npm run teknisi -- tek-lab "Teknisi Lab"`.
4. Cadangan database memakai fasilitas backup Supabase.

Untuk server Node.js sendiri tetap bisa: isi env yang sama, lalu `npm ci && npm run build && npm start` di belakang reverse proxy HTTPS.

## Perlindungan dan batasan

Kata sandi diproses dengan scrypt dan salt acak per akun. Server menyimpan hash token sesi dan kode pemulihan. Cookie sesi menggunakan HttpOnly, SameSite=Strict dan Secure pada HTTPS. Sesi berlaku maksimal delapan jam dan berakhir setelah 30 menit tanpa aktivitas API selain sinkronisasi otomatis. Keluar setelah memakai komputer bersama.

API membatasi percobaan login dan pendaftaran, memeriksa origin, format JSON, ukuran masukan, peran, dan kepemilikan. Akses database lewat PostgREST dengan kunci service_role di server; operasi atomik (batas percobaan, lapor, servis, ganti kredensial, sesi login) memakai fungsi RPC Postgres. Setiap perubahan tiket dicatat dalam transaksi beserta versi tiket. Kebijakan skrip halaman memakai nonce. Uji otomatis memakai database palsu di memori dengan antarmuka yang sama dan dua identitas mahasiswa terpisah. Pengujian belum meliputi audit keamanan independen, uji beban, dan konfigurasi infrastruktur kampus.

## Struktur

- `app/page.jsx` memuat data sesi awal di server dan merender `components/LabCareClient.jsx` (kedua portal & alur tiket).
- `app/api/lab/route.js` menerima permintaan POST.
- `server/` berisi aturan akses, autentikasi dan klien Supabase (PostgREST).
- `proxy.js` menerapkan kebijakan skrip untuk halaman utama.
- `components/` berisi formulir login, tes monitor, QR, dan komponen pendukung.
- `test/labcare.test.mjs` berisi uji fungsi dan izin.
- `LABCARE_PREVIEW=1` hanya untuk membangun simulasi statis privat. Biarkan tidak terisi untuk menjalankan server asli. Simulasi memakai data latihan di browser dan tidak dapat mengakses database Supabase.
