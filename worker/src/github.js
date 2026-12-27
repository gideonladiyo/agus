function github(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "User-Agent": "discord-bot-worker",
      "X-GitHub-Api-Version": "2022-11-28",
      ...init.headers,
    },
  });
}

// Lewat API, bukan raw.githubusercontent.com, karena yang itu di-cache beberapa menit.
export async function getManifest(env, name) {
  const response = await github(env, `/contents/manifest.json?ref=assets-${name}`, {
    headers: { Accept: "application/vnd.github.raw+json" },
  });
  if (!response.ok) throw new Error(`Manifest ${name}: GitHub ${response.status}`);
  return response.json();
}

export const assetUrl = (env, name, file) =>
  `https://raw.githubusercontent.com/${env.GITHUB_REPO}/assets-${name}/${encodeURIComponent(file)}`;

export async function runWorkflow(env, file, inputs = {}) {
  const response = await github(env, `/actions/workflows/${file}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs }),
  });
  if (!response.ok) {
    throw new Error(`Workflow ${file}: GitHub ${response.status} ${await response.text()}`);
  }
}
