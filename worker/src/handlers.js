import { parseCsv } from "./csv.js";
import { assetUrl, getManifest, runWorkflow } from "./github.js";
import { intensiveBattleScore } from "./scores.js";

const RED = 0xe74c3c;
const BLUE = 0x3498db;
// Pakai export, bukan gviz: gviz mengosongkan sel teks di kolom angka, misalnya HP "22,000,000 + 8,800,000".
const SHEET_CSV =
  "https://docs.google.com/spreadsheets/d/1z_L4MEGv5q89OFkuN2RNI1gjajddD3_NG169_f0RNrA/export?format=csv&gid=";
const PPC_BOSS_GID = "1378072876";
const IB_BOSS_GID = "215045662";
const BOSS_LIST_IMAGE =
  "https://assets.huaxu.app/browse/glb/image/uifubenchallengemapboss/bosssingleimghard.png";

export const ERROR_MESSAGE =
  "Perintahnya gagal diproses. Cek formatnya di `/help`. Kalau sudah benar, coba ulang beberapa menit lagi.";

const text = (content) => ({ content });
const embed = (data) => ({ embeds: [data] });
const capitalize = (value) => value[0].toUpperCase() + value.slice(1);

const HELP_FIELDS = [
  ["/ult <difficulty> <time>", "Ultimate PPC score for one difficulty. Time is in seconds, 60 at most."],
  ["/ulttotal <knight> <chaos> <hell>", "Ultimate PPC total from your three clear times."],
  ["/adv <difficulty> <time>", "Advanced PPC score for one difficulty."],
  ["/advtotal <knight> <chaos> <hell>", "Advanced PPC total from your three clear times."],
  ["/comparetotal <runs> vs <runs>", "Which side has the higher Ultimate PPC total, and by how much. Write each run as Knight Chaos Hell, like `8 9 10 vs 9 9 9`."],
  ["/ib <timer> <buff>", "Intensive Battle score for a clear time with the 15.5% or 25% buff."],
  ["/boss <slug|list>", "PPC boss HP, weakness, and start time. `/boss list` gives you the slugs."],
  ["/bossib <slug|list>", "Intensive Battle boss HP (base and buffed) and start time. `/bossib list` gives you the slugs."],
  ["/team <element> <mode> or /team <meta|f2p>", "Team image for one element, like `/team fire meta`. `/team meta` and `/team f2p` show the full list."],
  ["/predwz", "Warzone and PPC prediction from the JP server, updated Mondays around 04:00 WIB."],
];

function help() {
  return embed({
    title: "Agus commands",
    color: RED,
    fields: HELP_FIELDS.map(([name, value]) => ({ name, value })),
  });
}

const score = (type) => ({ difficulty, time }, { scores }) => {
  if (time > 60) return text("Timer must be 60 seconds or less.");
  const stage = capitalize(difficulty);
  return embed({
    title: `${capitalize(type)} ${stage} score at ${time}s`,
    description: `**${scores.get(type, stage, time)}**`,
    color: RED,
  });
};

const total = (type) => ({ knight, chaos, hell }, { scores }) => {
  if (Math.max(knight, chaos, hell) > 60) return text("Each timer must be 60 seconds or less.");
  return embed({
    title: `${capitalize(type)} PPC total`,
    description: `**${scores.total(type, knight, chaos, hell)}**`,
    color: RED,
  });
};

function parseRuns(values, scores) {
  const lines = [];
  let sum = 0;
  for (let i = 0; i < values.length; i += 3) {
    const run = values.slice(i, i + 3);
    if (!run.every((value) => /^-?\d+$/.test(value))) throw new TypeError("Run is not a number");
    const result = scores.total("ultimate", ...run.map(Number));
    lines.push(`${run.map(Number).join("/")} → ${result}`);
    sum += result;
  }
  return { sum, value: `${lines.join("\n")}\n**Total: ${sum}**` };
}

function comparetotal({ runs }, { scores }) {
  const values = runs.trim().split(/\s+/);
  const split = values.indexOf("vs");
  if (split === -1) return text("Format: /comparetotal <runs> vs <runs>");
  const sides = [values.slice(0, split), values.slice(split + 1)];
  if (sides.some((side) => side.length % 3 !== 0)) {
    return text("Each run must be 3 numbers (knight chaos hell)");
  }

  let left;
  let right;
  try {
    [left, right] = sides.map((side) => parseRuns(side, scores));
  } catch {
    return text("Times must be whole numbers from 0 to 60, like `8 9 10 vs 9 9 9`.");
  }
  const diff = left.sum - right.sum;
  const result = diff === 0 ? "Draw" : `${diff > 0 ? "Left" : "Right"} wins **+${Math.abs(diff)}**`;
  return embed({
    title: "Ultimate PPC comparison",
    color: BLUE,
    fields: [
      { name: "Left", value: left.value, inline: true },
      { name: "Right", value: right.value, inline: true },
      { name: "Result", value: result, inline: true },
    ],
  });
}

function ib({ timer, buff }) {
  return embed({
    title: `Intensive Battle score at ${timer}s`,
    description: `**${intensiveBattleScore(timer, buff)}**`,
    color: RED,
  });
}

const field = (label, value, inline = false) => ({ name: label, value: value || "-", inline });

const bossStats = ({ gid, command, listTitle, listImage, fields, footer }) => async ({ name }) => {
  const response = await fetch(SHEET_CSV + gid);
  if (!response.ok) throw new Error(`Boss sheet: Google ${response.status}`);
  const bosses = parseCsv(await response.text());

  const slug = name.trim().toLowerCase();
  if (slug === "list") {
    return embed({
      title: listTitle,
      description: bosses.map((row) => `- ${row.boss} (${row.slug})`).join("\n"),
      color: RED,
      ...(listImage && { image: { url: listImage } }),
    });
  }

  const data = bosses.find((row) => row.slug.trim().toLowerCase() === slug);
  if (!data) {
    return text(`No boss with that slug. Type \`/${command} list\` to see them all.`);
  }
  return embed({
    title: data.boss,
    color: RED,
    fields: fields(data),
    ...(data.img_url && { image: { url: data.img_url } }),
    footer: { text: footer },
  });
};

const startTime = (data) => field("Start time", data.start_time && `${data.start_time}s`);

const boss = bossStats({
  gid: PPC_BOSS_GID,
  command: "boss",
  listTitle: "PPC bosses",
  listImage: BOSS_LIST_IMAGE,
  fields: (data) => [
    field("Weakness", data.weakness),
    startTime(data),
    field("Knight HP", data.knight, true),
    field("Chaos HP", data.chaos, true),
    field("Hell HP", data.hell, true),
  ],
  footer: "PPC boss",
});

const bossib = bossStats({
  gid: IB_BOSS_GID,
  command: "bossib",
  listTitle: "Intensive Battle bosses",
  fields: (data) => [
    startTime(data),
    field("Base HP", data.base_hp, true),
    field("Buffed HP", data.buffed_hp, true),
  ],
  footer: "Intensive Battle boss",
});

async function team({ target, mode }, { env }) {
  const element = target.trim().toLowerCase();
  const variant = mode?.trim().toLowerCase();
  if (!variant && !["meta", "f2p"].includes(element)) {
    return text("Usage: `/team <element> <mode>`, `/team meta`, or `/team f2p`.");
  }

  const { images } = await getManifest(env, "team");
  const file = images[variant ? `${element} ${variant}` : element];
  if (!file) {
    const name = [target, mode].filter(Boolean).join(" ");
    return text(`Team \`${name}\` tidak ditemukan. Cek daftarnya di \`/team meta\` atau \`/team f2p\`.`);
  }
  return embed({
    title: variant
      ? `${capitalize(element)} ${capitalize(variant)} Team`
      : `${element === "f2p" ? "F2P" : "Meta"} Team List`,
    color: BLUE,
    image: { url: assetUrl(env, "team", file) },
  });
}

async function predwz(_options, { env }) {
  const { text: content, images } = await getManifest(env, "prediction");
  return {
    content,
    embeds: images.map((file) => ({
      color: RED,
      image: { url: assetUrl(env, "prediction", file) },
    })),
  };
}

async function wztest(_options, { env }) {
  await runWorkflow(env, "render-prediction.yml", { send: "false" });
  return text("Prediksi sedang dirender ulang. Coba `/predwz` beberapa menit lagi.");
}

// slow: butuh jaringan, jadi dibalas "thinking..." dulu karena batas Discord 3 detik.
export const handlers = {
  help: { run: help },
  ult: { run: score("ultimate") },
  adv: { run: score("advanced") },
  ulttotal: { run: total("ultimate") },
  advtotal: { run: total("advanced") },
  comparetotal: { run: comparetotal },
  ib: { run: ib },
  boss: { run: boss, slow: true },
  bossib: { run: bossib, slow: true },
  team: { run: team, slow: true },
  predwz: { run: predwz, slow: true },
  wztest: { run: wztest, slow: true },
};
