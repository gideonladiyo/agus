// Daftarkan slash command ke Discord. Menimpa seluruh command global milik aplikasi ini.
import { commands } from "../src/commands.js";

const { DISCORD_APP_ID, DISCORD_TOKEN } = process.env;
if (!DISCORD_APP_ID || !DISCORD_TOKEN) {
  throw new Error("Isi DISCORD_APP_ID dan DISCORD_TOKEN di .dev.vars dulu.");
}

const response = await fetch(
  `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/commands`,
  {
    method: "PUT",
    headers: { Authorization: `Bot ${DISCORD_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
  },
);
if (!response.ok) throw new Error(`Discord ${response.status}: ${await response.text()}`);
console.log(`${(await response.json()).length} command terdaftar.`);
