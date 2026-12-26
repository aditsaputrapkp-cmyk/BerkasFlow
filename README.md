# BerkasFlow

Studio konversi berkas tanpa akun. Frontend memakai React, TypeScript, Vite, dan Ant Design. Konversi lokal berjalan di browser. FastAPI menangani konversi Office dan notebook yang memerlukan server.

## Cara menggunakan BerkasFlow

1. Buka **Olah Berkas**. Pilih berkas sendiri atau klik **Berkas contoh**.
2. Pilih **Format tujuan**. Jika pilihan memakai modul, buka **Modul Offline** dan unduh modul yang diminta.
3. Klik **Konversi berkas**, tunggu hasilnya, lalu klik **Unduh hasil**. Jika hasilnya ZIP, buka arsipnya untuk melihat semua berkas.

**Kalau ingin memakai BerkasFlow tanpa internet**, unduh modul saat masih online dan tunggu sampai statusnya **Terpasang**. Untuk PDF hasil pindai, pasang **PDF Tools** dan **OCR Tools**. Operasi berstatus **Perlu server** membutuhkan koneksi ke FastAPI. Jika unduhan modul gagal, sambungkan internet dan klik **Unduh** lagi.

Buka **Panduan** di area Olah Berkas untuk contoh rentang halaman, batas jumlah berkas, dan cara mengatasi kesalahan.

## Jalankan frontend

Gunakan Node.js 24 sesuai `.nvmrc`. Jalankan perintah dari folder yang berisi `package.json`.

```bash
npm ci
npm run dev
```

Buka [http://localhost:5173](http://localhost:5173). Untuk menguji unduhan modul dan penggunaan offline, jalankan build produksi.

```bash
npm run build
npm run preview
```

Buka [http://localhost:4173](http://localhost:4173). Folder `dist/` dibuat saat build dan diabaikan oleh Git. Kalau build sudah tersedia, kamu juga bisa menyajikannya dengan `python -m http.server 4173 --bind 127.0.0.1 --directory dist`.

## Jalankan FastAPI

Untuk mempertahankan tata letak dokumen dan slide, instal LibreOffice Writer dan Impress. Pastikan perintah `soffice` ada di PATH. Jika tidak, isi variabel lingkungan `BERKASFLOW_SOFFICE` dengan path lengkap ke executable LibreOffice, misalnya `C:\Program Files\LibreOffice\program\soffice.exe` di Windows.

```bash
python -m venv .venv
```

Aktifkan lingkungan virtual dengan `source .venv/bin/activate` di macOS/Linux atau `.\.venv\Scripts\Activate.ps1` di PowerShell.

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port 8000
```

Periksa [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health) untuk melihat operasi yang dilayani. Di BerkasFlow, buka **Preferensi**, masukkan `http://127.0.0.1:8000`, aktifkan **Mode server**, dan tunggu status **Server siap digunakan**. Saat menjalankan operasi server, konfirmasi pengiriman berkas di dialog.

Di [BerkasFlow publik](https://berkasflow.vercel.app), konversi server otomatis menggunakan `https://berkasflow-api.vercel.app`. Pengguna cukup mengonfirmasi pengiriman berkas saat diminta.

Untuk instalasi lain, frontend membaca `VITE_API_URL` saat build sebagai alamat awal. Mode server tetap perlu diaktifkan di browser. Tanpa LibreOffice, API memakai perender bawaan untuk ekspor PDF dari DOCX dan PPTX.

## Peta format dan catatan hasil

| Masukan | Keluaran atau tindakan | Mesin |
| --- | --- | --- |
| DOCX | TXT | Office Tools |
| DOCX | PDF, README.md | FastAPI |
| Markdown (.md, .markdown) | DOCX, PDF | FastAPI |
| PPTX | TXT, DOCX (teks slide) | Office Tools |
| PPTX | PNG, JPG, PDF, ZIP berisi PDF dan PNG | FastAPI |
| PDF | PNG, JPG, README.md, DOCX teks, gabung 2–12, pisah, putar, kompres | PDF Tools |
| PDF hasil pindai | DOCX teks melalui OCR | PDF Tools + OCR Tools |
| PNG, JPG, WebP | Konversi silang, ubah dimensi, kompres, tingkatkan HD hingga 3× | Image Tools bawaan |
| PNG, JPG, WebP | Gabung 1–12 gambar ke PDF | PDF Tools |
| PNG, JPG, WebP | DOCX teks melalui OCR | OCR Tools |
| IPYNB | Markdown | Notebook Tools |
| IPYNB | PDF | FastAPI |
| CSV | JSON atau XLSX | Data Tools |
| JSON | CSV | Data Tools |
| XLSX | CSV per lembar kerja | Data Tools |

- Batas masukan 10 MB total. Batas hasil 40 MB. Gambar lokal dibatasi hingga 16 megapiksel. Paket Office dibatasi hingga 100 MB isi hasil ekstraksi. Jika kompresi menghasilkan berkas yang lebih besar pada dimensi yang sama, aplikasi mengembalikan gambar semula.
- Rentang kosong memilih semua halaman atau slide. Masukkan `3,1-2` untuk memilih halaman ketiga, lalu pertama dan kedua. Rotasi mempertahankan urutan semua halaman. Gunakan tombol naik/turun untuk mengubah urutan penggabungan.
- Ekspor yang menghasilkan beberapa berkas akan dibundel sebagai ZIP. Paket presentasi selalu ZIP. Pilihan pisah PDF dapat membuat satu berkas per halaman atau satu PDF dari gabungan halaman yang dipilih.
- TXT, Markdown, dan DOCX dari PDF mengutamakan isi teks. Tata letak, tabel bergaya, dan media tertanam mungkin berubah. Notebook mengekspor catatan, sumber kode, dan output teks tersimpan. PDF notebook menyajikan isi tersebut sebagai teks. Kode notebook tidak dijalankan. XLSX memakai nilai sel tersimpan, termasuk hasil formula yang tersedia. JSON ke CSV menerima array objek.
- Ekspor Markdown mempertahankan judul, daftar, kutipan, kode, dan tabel dasar. Gambar ditulis sebagai teks alternatif. DOCX dari PPTX menyimpan teks yang bisa diedit per slide. Untuk tata letak slide, pilih PDF atau gambar.
- Browser menyimpan preferensi dan aset aplikasi. Hasil konversi tersedia selama sesi halaman dan dapat disimpan lewat tombol unduh. FastAPI memakai direktori sementara saat menjalankan LibreOffice dan membersihkannya setelah pekerjaan selesai.

**Kompres PDF** menyediakan mode pertahankan teks dan mode pindai. Mode pindai menyimpan halaman sebagai gambar jika ukurannya berhasil diperkecil. Jika hasil kedua mode tidak lebih kecil, BerkasFlow mengembalikan PDF asli. **Buat arsip ZIP** mengemas hingga 12 berkas dengan format yang didukung tanpa mengubah isinya. **Tingkatkan HD** memperbesar gambar dan mempertajam tepi hingga batas 16 megapiksel.

## Commit, push, dan deploy

### 1. Push ke GitHub

Buat repository GitHub yang kosong. Cek isi commit di terminal sebelum push.

```bash
git status --short
git diff --cached --stat
git commit -m "Siapkan BerkasFlow untuk deploy"
git remote add origin https://github.com/NAMA-AKUN/berkasflow.git
git push -u origin main
```

Jika status menunjukkan berkas yang belum masuk staging, gunakan `git add` untuk berkas yang ingin disertakan. Jika repository sudah punya `origin`, cek URL-nya dengan `git remote -v`. Setelah push, buka tab **Actions** untuk melihat hasil build dan pengujian. Folder `node_modules/`, `dist/`, `.venv/`, dan `public/engine/` dibuat lokal atau saat build. Simpan `.env` di luar commit dan gunakan `.env.example` sebagai contoh.

### 2. Deploy frontend ke Netlify

1. Impor repository GitHub di Netlify dan pilih branch `main`.
2. Gunakan folder yang berisi `netlify.toml` sebagai root build. Konfigurasinya sudah menetapkan `npm run build` dan folder publikasi `dist`. Versi Node diambil dari `.nvmrc`.
3. Deploy frontend. Setelah situs dibuka lewat HTTPS, coba satu konversi, unduh satu modul, lalu muat ulang situs saat offline untuk memastikan aset tersimpan.

Konversi gambar dan modul offline bisa digunakan tanpa API. Untuk operasi yang memerlukan server, lanjutkan ke langkah berikutnya. [Konfigurasi Netlify](https://docs.netlify.com/build/configure-builds/file-based-configuration/) · [Versi Node di Netlify](https://docs.netlify.com/build/configure-builds/manage-dependencies/#node-js-and-javascript)

### 3. Deploy API untuk fitur server

Gunakan host yang mendukung container Docker dan HTTPS. Build dari folder `backend/`. Image memasang LibreOffice Writer dan Impress, berjalan sebagai pengguna non-root, dan memakai `PORT` dari host jika tersedia. Default-nya `8000`.

```bash
docker build -t berkasflow-api ./backend
docker run --rm -p 8000:8000 -e BERKASFLOW_ORIGINS=https://berkasflow.example berkasflow-api
```

Isi `BERKASFLOW_ORIGINS` dengan origin HTTPS frontend yang sebenarnya, tanpa path atau garis miring di akhir. Jika ada beberapa domain, pisahkan dengan koma. Cek `/health` di URL API dan pastikan daftar operasi yang dibutuhkan muncul.

Masukkan URL HTTPS API di **Preferensi → Alamat API**, atau set `VITE_API_URL` pada environment build Netlify agar alamatnya terisi saat pengguna pertama kali membuka aplikasi. Build ulang frontend jika nilai tersebut berubah. Pengguna mengaktifkan **Mode server** untuk fitur yang memerlukannya.

Jika memakai penyedia lain, sajikan hasil build dari root HTTPS. Pertahankan tipe MIME JavaScript untuk `sw.js` dan `.mjs`, `application/wasm` untuk `.wasm`, serta `application/manifest+json` untuk manifest. Pakai `Cache-Control: no-cache` bagi HTML, `sw.js`, dan `modules.json`. Berkas `.traineddata` harus disajikan sebagai aset biner.

Untuk layanan publik, sesuaikan batas request dan timeout pada reverse proxy. PyMuPDF didistribusikan dengan AGPL atau lisensi komersial. Tinjau lisensi dependensi sebelum distribusi backend.

## Jalankan pengujian

```bash
python -m pip install -r tests/requirements.txt
python tests/backend_test.py
npx playwright install chromium
```

Jalankan frontend produksi dan API di dua terminal, seperti di atas. Di terminal ketiga:

```bash
npm test
python tests/verify_outputs.py PATH_DARI_OUTPUT_DIR
```

Untuk menguji modul dan konversi lokal tanpa FastAPI, jalankan `npm run test:offline` dengan preview produksi aktif. Periksa isi hasilnya dengan `python tests/verify_outputs.py PATH_DARI_OUTPUT_DIR --offline`. Gunakan folder yang tercetak pada baris `OUTPUT_DIR`.

Pengujian browser memasang modul melalui UI, mengonversi berkas melalui UI, menyimpan hasil, memuat ulang aplikasi tanpa jaringan, dan memeriksa Drawer HP. Script Python membuka kembali hasil unduhan untuk memverifikasi teks, halaman dan rotasi, gambar, isi arsip, serta lembar kerja. Contoh bisa dibuat ulang dengan `python scripts/examples.py`.

`BERKASFLOW_WEB`, `BERKASFLOW_API`, dan `CHROMIUM_PATH` bersifat opsional untuk pengujian browser. Default web dan API masing-masing `http://localhost:4173` dan `http://localhost:8000`.

GitHub Actions menjalankan pengujian offline beserta pemeriksaan isi unduhan. Job API membangun image Docker dan menguji tujuh operasi server, termasuk hasil PDF, gambar, Markdown, dan paket ZIP.

## Susunan proyek

- `src/studio.tsx`, `src/style.css` — antarmuka, navigasi, dan alur konversi.
- `src/catalog.ts`, `src/run.ts` — peta operasi, validasi, dan pemanggilan mesin.
- `src/images.ts`, `src/pdf.ts`, `src/data.ts`, `src/notebook.ts`, `src/office.ts`, `src/ocr.ts` — mesin lokal.
- `scripts/pwa.mjs`, `src/cache.ts` — service worker, katalog modul, dan pengelolaan cache.
- `backend/` — FastAPI, dependensi, dan Dockerfile.
- `public/contoh/`, `tests/` — input contoh dan pengujian isi keluaran.
