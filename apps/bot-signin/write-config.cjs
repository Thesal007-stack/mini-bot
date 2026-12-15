// Vercel build step. Writes public config.js from the project env into dist/,
// next to index.html and app.js. That folder is the publish output.
// Works when the Vercel root is this repo, or apps/bot-signin.
// Public env only: start function URL and the publishable anon key.
// Never read or write the client secret, bot token, or worker secret.
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;

function parseEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    out[t.slice(0, i)] = t.slice(i + 1).trim();
  }
  return out;
}

function envValue(fileEnv, key) {
  return process.env[key] || fileEnv[key] || "";
}

const { startUrl: buildStartUrl, normalizePublicApiUrl } = require("./env-public.cjs");

function parsePublicConfig(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  const text = fs.readFileSync(file, "utf8");
  for (const key of ["start_url", "anon_key"]) {
    const match = text.match(new RegExp(key + ':\\s*"([^"]*)"'));
    if (match && match[1]) out[key] = match[1];
  }
  return out;
}

function startUrl(fileEnv) {
  return buildStartUrl({
    BOT_MINIAPP_START_URL: envValue(fileEnv, "BOT_MINIAPP_START_URL"),
    CLOUDFLARE_SUPABASE_URL: envValue(fileEnv, "CLOUDFLARE_SUPABASE_URL"),
    MSGHUB_PUBLIC_FUNCTIONS_URL: envValue(fileEnv, "MSGHUB_PUBLIC_FUNCTIONS_URL"),
    VITE_SUPABASE_URL: envValue(fileEnv, "VITE_SUPABASE_URL"),
    SUPABASE_URL: envValue(fileEnv, "SUPABASE_URL"),
  });
}

// Same file order as serve.cjs so local builds match deploy-time output.
const fileEnv = {
  ...parseEnv(path.join(ROOT, "..", "..", "deploy", ".env")),
  ...parseEnv(path.join(ROOT, "..", "..", ".env")),
  ...parseEnv(path.join(ROOT, "..", "..", ".env.local")),
  ...parseEnv(path.join(ROOT, ".env")),
  ...parseEnv(path.join(ROOT, ".env.local")),
};

const published = parsePublicConfig(path.join(ROOT, "config.js"));
const url = normalizePublicApiUrl(startUrl(fileEnv) || published.start_url || "");
const anon =
  envValue(fileEnv, "VITE_SUPABASE_PUBLISHABLE_KEY")
  || envValue(fileEnv, "SUPABASE_ANON_KEY")
  || published.anon_key
  || "";
const redirectTme = String(envValue(fileEnv, "BOT_SIGNIN_REDIRECT_TME")).trim() === "1";

const body =
  "window.MSGHUB_BOT_SIGNIN = {\n" +
  "  start_url: " + JSON.stringify(url) + ",\n" +
  "  redirect_tme: " + JSON.stringify(redirectTme) + ",\n" +
  "  anon_key: " + JSON.stringify(anon) + ",\n" +
  "};\n";

const dist = path.join(ROOT, "dist");
fs.mkdirSync(dist, { recursive: true });
for (const name of ["index.html", "app.js"]) {
  fs.copyFileSync(path.join(ROOT, name), path.join(dist, name));
}
fs.writeFileSync(path.join(dist, "config.js"), body);
console.log("dist/ written (start_url " + (url ? "set" : "empty") + ")");
