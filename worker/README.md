# Agus di Cloudflare Worker

- **Worker** membalas slash command dan memegang jadwal.
- **GitHub Actions** merender gambar dengan `render_assets.py`, menyimpannya di branch `assets-team` dan `assets-prediction`, dan mengirim prediksi ke channel.

| Jadwal (WIB) | Yang terjadi |
|---|---|
| Senin 04.00 | Update sheet, render prediksi, kirim ke semua channel di `WZ_PREDICT_CHANNEL_ID` |
| Tiap hari 01.00 | Render ulang gambar `/team` |

Habis update tim di sheet: GitHub > Actions > **Render team images** > **Run workflow**.

## Pasang

1. Commit dan push ke `main`. Workflow baru bisa dijalankan setelah ada di `main`.
2. GitHub > repo Settings > Secrets and variables > Actions, isi dengan nilai yang dipakai bot sekarang:
   `DISCORD_TOKEN`, `HUAXU_BASE_URL`, `HUAXU_API_KEY`, `WZ_APPS_SCRIPT_URL`, `WZ_PREDICT_CHANNEL_ID`
   (format `channel_id:role_id`, pisahkan dengan koma).
3. GitHub > Actions, jalankan **Render team images** dan **Render Warzone and PPC prediction**.
   Biarkan `send` tidak dicentang. Setelah hijau, branch `assets-team` dan `assets-prediction` akan muncul.
4. Buat fine-grained personal access token di GitHub, khusus repo ini:
   **Actions: Read and write**, **Contents: Read-only**. Kalau token ini kedaluwarsa, jadwal dan gambar ikut berhenti.
5. Salin **Public Key** dari Discord Developer Portal > General Information ke `DISCORD_PUBLIC_KEY` di `wrangler.jsonc`.
   Nilai ini memang publik, aman di-commit.
6. Dari folder `worker/`:

   ```
   npm install
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put DISCORD_TOKEN
   npx wrangler secret put GITHUB_TOKEN
   ```

## Pindah dari bot lama

1. Discord Developer Portal > General Information > **Interactions Endpoint URL**: isi URL Worker, lalu Save.
   Discord mengetes URL-nya saat itu juga. Mulai sekarang slash command masuk ke Worker.
2. Coba `/ult`, `/boss list`, `/team meta`, dan `/predwz`.
3. Matikan bot lama, ubah `SEND_PREDICTION` jadi `"true"` di `wrangler.jsonc`, lalu `npx wrangler deploy`.
   Kalau bot lama masih nyala, prediksi hari Senin terkirim dobel.

Untuk balik ke bot lama: kosongkan Interactions Endpoint URL, kembalikan `SEND_PREDICTION` ke `"false"`, deploy, lalu nyalakan `bot.py`.

## Mengubah command

Definisi ada di `src/commands.js`, isinya di `src/handlers.js`. Command dari bot lama sudah terdaftar di Discord,
jadi `npm run register` hanya perlu dijalankan kalau definisinya berubah (salin `.dev.vars.example` ke `.dev.vars` dulu).

Tes: `npm test`
