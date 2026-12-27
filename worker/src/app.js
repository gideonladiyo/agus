import { editReply, log, verifyRequest } from "./discord.js";
import { runWorkflow } from "./github.js";
import { ERROR_MESSAGE, handlers } from "./handlers.js";

const ALLOWED_SERVER_IDS = new Set([
  "1273463276847632405",
  "1010450041514754109",
  "648563331162177536",
  "1238540250494533692",
]);

export const CRON_PREDICTION = "0 21 * * SUN";
export const CRON_TEAM = "0 18 * * *";

const PING = 1;
const COMMAND = 2;
const reply = (data) =>
  Response.json({ type: 4, data: { allowed_mentions: { parse: [] }, ...data } });
const EPHEMERAL = 64;

async function runHandler(handler, interaction, context) {
  const options = Object.fromEntries(
    (interaction.data.options ?? []).map(({ name, value }) => [name, value]),
  );
  try {
    return await handler.run(options, context);
  } catch (error) {
    console.error(`[CMD ERROR] ${interaction.data.name}: ${error.message}`);
    return { content: ERROR_MESSAGE };
  }
}

export function createApp(scores) {
  return {
    async fetch(request, env, ctx) {
      if (request.method !== "POST") return new Response("OK");
      const body = await request.text();
      if (!(await verifyRequest(request, body, env.DISCORD_PUBLIC_KEY))) {
        return new Response("Invalid signature", { status: 401 });
      }

      const interaction = JSON.parse(body);
      if (interaction.type === PING) return Response.json({ type: 1 });
      if (interaction.type !== COMMAND) return new Response("Unsupported", { status: 400 });
      if (!ALLOWED_SERVER_IDS.has(interaction.guild_id)) {
        return reply({ content: "Agus tidak tersedia di server ini.", flags: EPHEMERAL });
      }

      const { name } = interaction.data;
      const handler = handlers[name];
      if (!handler) return reply({ content: ERROR_MESSAGE, flags: EPHEMERAL });

      const user = interaction.member.user.username;
      ctx.waitUntil(log(env, `[CMD] ${user} executing: /${name}`));

      const result = runHandler(handler, interaction, { env, scores });
      if (!handler.slow) return reply(await result);
      ctx.waitUntil(result.then((message) => editReply(interaction, message)));
      return Response.json({ type: 5 });
    },

    async scheduled(event, env) {
      const isPrediction = event.cron !== CRON_TEAM;
      const file = isPrediction ? "render-prediction.yml" : "render-team.yml";
      const inputs = isPrediction ? { send: String(env.SEND_PREDICTION === "true") } : {};
      try {
        await runWorkflow(env, file, inputs);
      } catch (error) {
        await log(env, `[ERROR] Gagal memicu ${file}: ${error.message}`);
        throw error;
      }
    },
  };
}
