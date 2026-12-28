import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { CRON_PREDICTION, CRON_TEAM, createApp } from "../src/app.js";
import { commands } from "../src/commands.js";
import { parseCsv } from "../src/csv.js";
import { handlers } from "../src/handlers.js";
import { createScores, intensiveBattleScore } from "../src/scores.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const scores = createScores({
  ultimate: read("../../data/ult.csv"),
  advanced: read("../../data/adv.csv"),
});
const app = createApp(scores);
const GUILD = "1238540250494533692";

const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString("hex");
const env = {
  DISCORD_PUBLIC_KEY: publicKey,
  DISCORD_TOKEN: "discord-token",
  GITHUB_TOKEN: "github-token",
  GITHUB_REPO: "owner/repo",
  SEND_PREDICTION: "true",
};

const realFetch = globalThis.fetch;
let calls;
let routes;
beforeEach(() => {
  calls = [];
  routes = {};
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", body: init.body && JSON.parse(init.body) });
    const match = Object.keys(routes).find((part) => url.includes(part));
    return match ? routes[match]() : new Response("{}");
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function post(interaction, { tamper = false } = {}) {
  const body = JSON.stringify(interaction);
  const timestamp = "1700000000";
  const signed = new TextEncoder().encode(timestamp + body);
  const signature = Buffer.from(
    await crypto.subtle.sign("Ed25519", keys.privateKey, signed),
  ).toString("hex");
  const pending = [];
  const response = await app.fetch(
    new Request("https://bot.example/", {
      method: "POST",
      headers: { "x-signature-ed25519": signature, "x-signature-timestamp": timestamp },
      body: tamper ? `${body} ` : body,
    }),
    env,
    { waitUntil: (promise) => pending.push(promise) },
  );
  await Promise.all(pending);
  return response;
}

const interaction = (name, options = {}, guild_id = GUILD) => ({
  type: 2,
  application_id: "app",
  token: "tok",
  guild_id,
  member: { user: { username: "tester" } },
  data: { name, options: Object.entries(options).map(([key, value]) => ({ name: key, value })) },
});
const run = async (name, options) => (await (await post(interaction(name, options))).json()).data;
const edited = () => calls.find((call) => call.method === "PATCH").body;

test("signature: PING dijawab, body yang diubah ditolak", async () => {
  assert.deepEqual(await (await post({ type: 1 })).json(), { type: 1 });
  assert.equal((await post({ type: 1 }, { tamper: true })).status, 401);
  const unsigned = new Request("https://bot.example/", { method: "POST", body: "{}" });
  assert.equal((await app.fetch(unsigned, env, {})).status, 401);
});

test("server lain ditolak tanpa menjalankan command", async () => {
  const response = await post(interaction("wztest", {}, "1"));
  assert.equal((await response.json()).data.flags, 64);
  assert.equal(calls.length, 0);
});

test("setiap command terdaftar punya handler dan sebaliknya", () => {
  assert.deepEqual(commands.map((c) => c.name).sort(), Object.keys(handlers).sort());
  for (const { description, options } of commands) {
    for (const item of [{ description }, ...options]) {
      assert.ok(item.description.length <= 100, item.description);
    }
  }
});

test("skor", async () => {
  assert.equal((await run("ult", { difficulty: "knight", time: 0 })).embeds[0].description, "**92700**");
  assert.equal((await run("adv", { difficulty: "hell", time: 0 })).embeds[0].description, "**212180**");
  assert.equal(
    (await run("ulttotal", { knight: 0, chaos: 0, hell: 0 })).embeds[0].description,
    `**${92700 + 185401 + 370802}**`,
  );
  assert.match((await run("ult", { difficulty: "hell", time: 61 })).content, /60 seconds/);
  assert.match((await run("ult", { difficulty: "hell", time: -5 })).content, /gagal diproses/);
});

test("skor sama persis dengan bot Python", { skip: !process.env.PARITY_FILE }, () => {
  const expected = JSON.parse(readFileSync(process.env.PARITY_FILE, "utf8"));
  for (const [type, stage, time, value] of expected.scores) {
    assert.equal(scores.get(type, stage, time), value);
  }
  for (const [time, buff, value] of expected.ib) assert.equal(intensiveBattleScore(time, buff), value);
  assert.ok(expected.scores.length > 300 && expected.ib.length > 100);
});

test("comparetotal", async () => {
  const fields = (await run("comparetotal", { runs: "0 0 0 vs 1 1 1" })).embeds[0].fields;
  assert.match(fields[2].value, /^Left wins \*\*\+\d+\*\*$/);
  assert.equal((await run("comparetotal", { runs: "1 1 1 vs 1 1 1" })).embeds[0].fields[2].value, "Draw");
  assert.match((await run("comparetotal", { runs: "1 1 1" })).content, /^Format/);
  assert.match((await run("comparetotal", { runs: "1 1 vs 1 1 1" })).content, /3 numbers/);
  assert.match((await run("comparetotal", { runs: "a b c vs 1 1 1" })).content, /0 to 60/);
  assert.match((await run("comparetotal", { runs: "1 1 61 vs 1 1 1" })).content, /0 to 60/);
});

test("csv: kutip, koma, dan baris baru di dalam field", () => {
  assert.deepEqual(parseCsv('\ufeff"a","b"\r\n"x, ""y""","1\n2"\r\n'), [{ a: 'x, "y"', b: "1\n2" }]);
});

test("boss", async () => {
  const sheet =
    '"boss","slug","knight","chaos","hell","start_time","weakness","img_url"\n' +
    '"Luna","luna","1.000","2,000 + 800","","5.19","Final ice, damage","https://img/x.webp"\n';
  routes["export?format=csv&gid=1378072876"] = () => new Response(sheet);
  await post(interaction("boss", { name: " LUNA " }));
  const [embed] = edited().embeds;
  assert.equal(embed.title, "Luna");
  assert.deepEqual(embed.fields.map((f) => f.value), ["Final ice, damage", "5.19s", "1.000", "2,000 + 800", "-"]);
});

test("bossib", async () => {
  const sheet =
    "boss,slug,base_hp,buffed_hp,start_time,img_url\n" +
    'Moon Eater,mooneater,"80,000,000","120,000,000",3.30,https://img/x.webp\n';
  routes["export?format=csv&gid=215045662"] = () => new Response(sheet);
  await post(interaction("bossib", { name: "MoonEater" }));
  const [embed] = edited().embeds;
  assert.equal(embed.title, "Moon Eater");
  assert.deepEqual(embed.fields.map((f) => f.value), ["3.30s", "80,000,000", "120,000,000"]);
  calls = [];
  await post(interaction("bossib", { name: "list" }));
  assert.equal(edited().embeds[0].description, "- Moon Eater (mooneater)");
  calls = [];
  await post(interaction("bossib", { name: "luna" }));
  assert.match(edited().content, /\/bossib list/);
});

test("boss: sheet gagal dibuka tetap dibalas", async () => {
  routes["docs.google.com"] = () => new Response("", { status: 500 });
  await post(interaction("boss", { name: "luna" }));
  assert.match(edited().content, /gagal diproses/);
});

test("team", async () => {
  routes["ref=assets-team"] = () => Response.json({ images: { "fire meta": "fire_meta-1.png", f2p: "f2p-1.png" } });
  await post(interaction("team", { target: "Fire", mode: "META" }));
  assert.equal(
    edited().embeds[0].image.url,
    "https://raw.githubusercontent.com/owner/repo/assets-team/fire_meta-1.png",
  );
  calls = [];
  await post(interaction("team", { target: "f2p" }));
  assert.equal(edited().embeds[0].title, "F2P Team List");
  calls = [];
  await post(interaction("team", { target: "angin", mode: "meta" }));
  assert.match(edited().content, /tidak ditemukan/);
  calls = [];
  await post(interaction("team", { target: "fire" }));
  assert.match(edited().content, /^Usage/);
});

test("predwz", async () => {
  routes["ref=assets-prediction"] = () => Response.json({ text: "# Prediksi", images: ["a.png", "b.png"] });
  await post(interaction("predwz"));
  assert.equal(edited().content, "# Prediksi");
  assert.equal(edited().embeds.length, 2);
});

test("wztest render ulang tanpa mengirim ke channel", async () => {
  routes.dispatches = () => new Response(null, { status: 204 });
  await post(interaction("wztest"));
  const dispatch = calls.find((call) => call.url.endsWith("render-prediction.yml/dispatches"));
  assert.deepEqual(dispatch.body, { ref: "main", inputs: { send: "false" } });
});

test("cron memicu workflow yang benar dan cocok dengan wrangler.jsonc", async () => {
  routes.dispatches = () => new Response(null, { status: 204 });
  await app.scheduled({ cron: CRON_PREDICTION }, env);
  await app.scheduled({ cron: CRON_PREDICTION }, { ...env, SEND_PREDICTION: "false" });
  await app.scheduled({ cron: CRON_TEAM }, env);
  assert.deepEqual(calls.map((call) => call.body.inputs), [{ send: "true" }, { send: "false" }, {}]);
  assert.match(calls[2].url, /render-team\.yml/);
  const config = read("../wrangler.jsonc");
  for (const cron of [CRON_PREDICTION, CRON_TEAM]) assert.ok(config.includes(`"${cron}"`));
});

test("cron: gagal memicu workflow masuk log Discord", async () => {
  routes.dispatches = () => new Response("nope", { status: 401 });
  await assert.rejects(app.scheduled({ cron: CRON_TEAM }, env));
  assert.match(calls.at(-1).body.content, /Gagal memicu render-team\.yml/);
});
