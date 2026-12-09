// Vercel build step. Writes public config.js from the project env into dist/,
// next to index.html and app.js. That folder is the publish output.
// Works when the Vercel root is this repo, or apps/bot-signin.
// Public env only: BOT_OIDC_ISSUER, BOT_OIDC_CLIENT_ID, TELEGRAM_BOT_NAME,
// BOT_OIDC_EMAIL_DOMAINS. Never read or write the client secret, bot token,
// or worker secret.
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

// Committed public config. Used when Vercel has no env for these keys.
// .env is not uploaded, and it must not supply the client secret.
function parsePublicConfig(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  const text = fs.readFileSync(file, "utf8");
  for (const key of ["issuer", "client_id", "bot_username", "email_domains", "redirect_uri", "api_url"]) {
    const match = text.match(new RegExp(key + ':\\s*"([^"]*)"'));
    if (match && match[1]) out[key] = match[1];
  }
  return out;
}

const published = parsePublicConfig(path.join(ROOT, "config.js"));

const fileEnv = {
  ...parseEnv(path.join(ROOT, "..", "..", ".env.local")),
  ...parseEnv(path.join(ROOT, ".env")),
  ...parseEnv(path.join(ROOT, ".env.local")),
};

const issuer = envValue(fileEnv, "BOT_OIDC_ISSUER") || envValue(fileEnv, "WSO2_IS_URL") || envValue(fileEnv, "OIDC_ISSUER") || published.issuer || "";
// Public client id only. This build must not read the client secret, bot token,
// or worker secret. config.js is the value Vercel publishes.
const clientId = envValue(fileEnv, "BOT_OIDC_CLIENT_ID") || envValue(fileEnv, "OIDC_CLIENT_ID") || published.client_id || "";
const bot = String(envValue(fileEnv, "TELEGRAM_BOT_NAME") || envValue(fileEnv, "PLATFORM_BOT_USERNAME") || published.bot_username || "").replace(/^@/, "");
const domains = envValue(fileEnv, "BOT_OIDC_EMAIL_DOMAINS") || envValue(fileEnv, "OIDC_EMAIL_DOMAINS") || published.email_domains || "wingbank.com.kh";
const redirect = envValue(fileEnv, "BOT_OIDC_REDIRECT_URI") || published.redirect_uri || "";
const apiUrl = envValue(fileEnv, "BOT_OIDC_API_URL") || published.api_url || "http://localhost:54321/functions/v1/msghub-bot-oidc";

const body =
  "window.MSGHUB_BOT_SIGNIN = {\n" +
  "  issuer: " + JSON.stringify(issuer) + ",\n" +
  "  client_id: " + JSON.stringify(clientId) + ",\n" +
  "  bot_username: " + JSON.stringify(bot) + ",\n" +
  "  email_domains: " + JSON.stringify(domains) + ",\n" +
  "  redirect_uri: " + JSON.stringify(redirect) + ",\n" +
  "  api_url: " + JSON.stringify(apiUrl) + ",\n" +
  "};\n";

const dist = path.join(ROOT, "dist");
fs.mkdirSync(dist, { recursive: true });
for (const name of ["index.html", "app.js"]) {
  fs.copyFileSync(path.join(ROOT, name), path.join(dist, name));
}
fs.writeFileSync(path.join(dist, "config.js"), body);
console.log("dist/ written (client_id " + (clientId ? "set" : "empty") + ")");
