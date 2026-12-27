const API = "https://discord.com/api/v10";
const LOG_CHANNEL_ID = "1446026484824412281";

const hexToBytes = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));

export async function verifyRequest(request, body, publicKey) {
  const signature = request.headers.get("x-signature-ed25519") ?? "";
  const timestamp = request.headers.get("x-signature-timestamp") ?? "";
  if (!/^[0-9a-f]{128}$/i.test(signature) || !timestamp) return false;
  const key = await crypto.subtle.importKey("raw", hexToBytes(publicKey), "Ed25519", false, [
    "verify",
  ]);
  return crypto.subtle.verify(
    "Ed25519",
    key,
    hexToBytes(signature),
    new TextEncoder().encode(timestamp + body),
  );
}

async function send(method, path, body, headers = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Discord ${method} ${response.status}: ${await response.text()}`);
  }
}

export const editReply = (interaction, message) =>
  send(
    "PATCH",
    `/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`,
    message,
  );

export async function log(env, content) {
  console.log(content);
  try {
    await send(
      "POST",
      `/channels/${LOG_CHANNEL_ID}/messages`,
      { content: content.slice(0, 2000), allowed_mentions: { parse: [] } },
      { Authorization: `Bot ${env.DISCORD_TOKEN}` },
    );
  } catch (error) {
    console.error(`[LOGGER] ${error.message}`);
  }
}
