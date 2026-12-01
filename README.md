# POS Kasir UMKM (Multi-File)

Aplikasi kasir UMKM siap pakai dengan struktur multi-file yang bersih agar mudah di-upload ke hosting statis (GitHub Pages, Vercel, Netlify, Cloudflare Pages) maupun dikembangkan lebih lanjut dengan PostgreSQL / Supabase.

## Struktur Folder

```text
pos-kasir-umkm-project/
├── index.html
├── README.md
├── assets/
│   ├── css/
│   │   └── styles.css
│   └── js/
│       └── app.js
└── supabase/
    ├── config.example.js
    └── schema.sql
```

## Cara Menjalankan & Upload

1. **Jalankan secara lokal (gratis & cepat):**
   - Buka folder proyek di VS Code dan jalankan ekstensi *Live Server*, atau jalankan server statis sederhana:
     ```bash
     python3 -m http.server 8080
     ```
   - Buka `http://localhost:8080` di browser.
2. **Upload ke Hosting Gratis:**
   - Upload seluruh isi folder proyek ke GitHub Pages, Netlify Drop, atau Vercel.
3. **Akun Admin Default:**
   - Email: `admin@umkm.id`
   - Kata Sandi: `admin123`
4. **Migrasi Database ke PostgreSQL / Supabase:**
   - Jalankan `supabase/schema.sql` di SQL Editor Supabase dan sesuaikan konfigurasi proyek.
