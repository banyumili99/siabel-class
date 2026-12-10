# Workspace AI Guru (BYOK & Mode Siap Pakai)

Paket ini mempertahankan seluruh menu & fitur **BYOK** yang sudah ada sekaligus menambahkan **Mode Siap Pakai** (dengan batas minimal 30x generate/bulan dan simulasi top-up +25x) bagi guru yang tidak ingin mengisi API key sendiri.

## Cara Menjalankan
1. Jalankan `npm start` (memerlukan Node.js v18+).
2. Buka `http://localhost:3000`.
3. Untuk Mode Siap Pakai lewat backend, atur variabel lingkungan `MANAGED_API_KEY` di server sebelum menjalankan `npm start`.
