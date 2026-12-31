![Halal Formosa](../../public/logo-raw/logo.png)

**Halal Formosa** · halalformosa.com · Instagram @halalformosa · TikTok @halalformosa · Facebook halalformosa · LINE @975schpu

---

# Halal Formosa × FORMMIT: konsep kolaborasi

Versi 0.1 (draf untuk didiskusikan), 31 Desember 2026

## Gagasan

**Mahasiswa Muslim Indonesia yang baru tiba di Taiwan menemukan komunitas dan makanan halal di satu tempat.**

FORMMIT (Forum Mahasiswa Muslim Indonesia di Taiwan) membawa orang, kegiatan, dan pembelajaran. Halal Formosa membawa fitur scan, peta, dan halaman komunitas di aplikasi. Ini satu kemitraan, tanpa tingkatan dan tanpa biaya. Masing-masing tetap punya situs, aplikasi, dan anggota sendiri.

## Yang sudah ada

Komunitas **FORMMIT – Forum Mahasiswa Muslim Indonesia di Taiwan** sudah ada di aplikasi Halal Formosa, terverifikasi sejak 17 Desember 2026, lengkap dengan logo, deskripsi, tautan situs, dan Facebook (paket gratis). Halaman ini masih dikelola oleh tim Halal Formosa dan belum berisi kiriman, acara, atau kursus. Kolaborasi ini dimulai dengan menyerahkan pengelolaannya kepada pengurus FORMMIT dan mengisinya bersama.

## Peran masing-masing

| | FORMMIT | Halal Formosa |
|---|---|---|
| Komunitas | Mengelola halaman komunitas FORMMIT di aplikasi | Menyerahkan pengelolaan halaman yang sudah terverifikasi |
| Acara | Memasang kajian, silaturahmi, dan kegiatan relawan | Menampilkannya kepada pengguna aplikasi |
| Berita | Mengizinkan artikelnya ditampilkan, dengan tautan ke sumber | Mencantumkan "Dari FORMMIT" di setiap artikel |
| Kursus | Mengizinkan tiga kursusnya didaftarkan | Menautkan ke halaman kursus di formmit.or.id |
| Mahasiswa baru | Membagikan aplikasi dalam materi penyambutan | Menyusun panduan "Baru di Taiwan" bersama FORMMIT |
| Tempat | Anggota menambahkan tempat halal dan tempat salat | Memberi kredit kepada kontributor, sama seperti pengguna lain |
| Publikasi | Mencantumkan Halal Formosa di halaman Collaboration | Menampilkan FORMMIT sebagai mitra komunitas |

## Tahapan

**Tahap 1: tanpa kode baru.** Pengurus FORMMIT mengambil alih halaman komunitasnya dan mengisi acara serta kiriman, lalu promosi bersama, dan panduan "Baru di Taiwan".

**Tahap 2: halaman komunitas mengikuti situs FORMMIT.** Server kami membaca API publik FORMMIT sekali sehari, lalu menampilkan artikel dan daftar kursus di halaman komunitas FORMMIT. Yang baru terbit di situs ikut muncul di aplikasi tanpa diketik ulang. Saat ini ada tiga kursus dan dua artikel, yang terbaru tanggal 18 Januari 2026. Acara tidak ada di situs, jadi tetap diisi oleh pengurus.

**Tahap 3: kursus di "Belajar tentang Islam".** Kursus FORMMIT juga tampil di bagian belajar aplikasi, dengan tautan ke situs mereka. Bergantung pada fitur kursus komunitas yang masih pratinjau dan belum dirilis.

## Yang bisa kami baca dari formmit.or.id

Situs ini memakai WordPress. API publiknya menjawab permintaan baca-saja pada 31 Desember 2026 tanpa kunci: `https://formmit.or.id/wp-json/wp/v2/`

| Konten | Bisa dibaca | Isinya |
|---|---|---|
| Berita (`posts`) | Ya, teks lengkap | 2 artikel |
| Halaman (`pages`) | Ya | 28, sebagian besar halaman akun dan pembayaran |
| Media (`attachment`) | Ya | 26 berkas |
| Kursus (`courses`) | Judul, deskripsi, tautan | 3: Salat, Puasa, Pengantar Halal |
| Pelajaran (`lesson`) | Hanya judul dan tautan | 85 pelajaran, semua isinya kosong di API |
| RSS (`/feed/`) | Ya | Cadangan untuk berita |
| Acara | Tidak | Daftar acara tidak ditemukan |
| Tempat halal, tempat salat | Tidak | Tidak ditemukan |
| Waktu salat | Tidak perlu | Halaman mereka memakai layanan AlAdhan; kami sudah punya sendiri |
| Al-Quran | Tidak perlu | Halaman mereka memakai alquran.cloud dan quran.com |

Jadi sambungan API berguna untuk **berita dan daftar kursus**. Acara harus diisi langsung di aplikasi, dan tidak ada data tempat yang bisa diimpor.

API yang terbuka bukan berarti izin. Kami tidak mengimpor apa pun sebelum FORMMIT setuju secara tertulis.

## Ketentuan

- Tidak ada data pribadi yang dipertukarkan. Kami tidak membaca daftar anggota atau akun pengguna FORMMIT.
- Hanya baca. Tidak ada pihak yang menulis ke situs atau database pihak lain.
- Konten tetap milik FORMMIT, ditampilkan dengan kredit dan tautan. Masing-masing pihak boleh berhenti kapan saja.
- Materi Al-Quran, hadis, dan terjemahan hanya disertakan jika FORMMIT berhak meneruskannya.
- Kursus maupun pencantuman FORMMIT tidak kami sebut sebagai sertifikasi halal.

## Biaya dan model usaha

- **Biaya:** tidak ada rencana layanan atau langganan baru. Tahap 1 hanya butuh waktu penyiapan. Tahap 2 menambah beberapa permintaan kecil per hari.
- **Pengguna (B2C):** fitur komunitas, acara, berita, dan ibadah tetap gratis. Manfaat bagi kami adalah pengguna baru dari Indonesia sejak mereka tiba.
- **Bisnis (B2B):** tidak ada uang yang berpindah antara FORMMIT dan Halal Formosa. Komunitas yang makin aktif dapat membuat aplikasi lebih bermanfaat bagi usaha halal. Sponsor apa pun diatur dalam perjanjian tertulis terpisah.

## Pertanyaan untuk FORMMIT

1. Siapa narahubungnya, dan siapa yang akan mengambil alih pengelolaan halaman komunitas?
2. Bolehkah artikel dan daftar kursus FORMMIT kami tampilkan di aplikasi, dengan kredit?
3. Seberapa sering FORMMIT berencana menerbitkan berita dan acara?
4. Apakah video atau teks kursus buatan FORMMIT sendiri?
5. Apakah FORMMIT menginginkan MoU yang ditandatangani? Halaman Collaboration mencantumkan mitra beserta nomor MoU dan masa berlakunya.

---

<sub>Konsep kolaborasi Halal Formosa × FORMMIT · draf v0.1 · 31 Desember 2026 · Sumber: halaman dan API WordPress publik formmit.or.id · Untuk didiskusikan, bukan perjanjian yang ditandatangani</sub>
