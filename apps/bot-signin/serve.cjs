// Development server only. DevOps serves apps/bot-signin as static files (D-53).
// /config.js is built from apps/bot-signin/.env
// (BOT_OIDC_ISSUER, BOT_OIDC_CLIENT_ID, TELEGRAM_BOT_NAME, BOT_OIDC_EMAIL_DOMAINS).
// Never emits the client secret, bot token, or worker secret.
const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8092);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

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

function loadEnv() {
  return {
    ...parseEnv(path.join(ROOT, "..", "..", "deploy", ".env")),
    ...parseEnv(path.join(ROOT, "..", "..", ".env")),
    ...parseEnv(path.join(ROOT, "..", "..", ".env.local")),
    ...parseEnv(path.join(ROOT, ".env")),
    ...parseEnv(path.join(ROOT, ".env.local")),
  };
}

function configJs(env) {
  const issuer = env.BOT_OIDC_ISSUER || env.WSO2_IS_URL || env.OIDC_ISSUER || "";
  const clientId = env.WSO2_CLIENT_ID || env.BOT_OIDC_CLIENT_ID || env.OIDC_CLIENT_ID || "";
  const bot = String(env.TELEGRAM_BOT_NAME || env.PLATFORM_BOT_USERNAME || "").replace(/^@/, "");
  const domains = env.BOT_OIDC_EMAIL_DOMAINS || env.OIDC_EMAIL_DOMAINS || "wingbank.com.kh";
  const redirect = env.BOT_OIDC_REDIRECT_URI || "";
  const apiUrl = env.BOT_OIDC_API_URL || "http://localhost:54321/functions/v1/msghub-bot-oidc";
  return (
    "window.MSGHUB_BOT_SIGNIN = {\n" +
    "  issuer: " + JSON.stringify(issuer) + ",\n" +
    "  client_id: " + JSON.stringify(clientId) + ",\n" +
    "  bot_username: " + JSON.stringify(bot) + ",\n" +
    "  email_domains: " + JSON.stringify(domains) + ",\n" +
    "  redirect_uri: " + JSON.stringify(redirect) + ",\n" +
    "  api_url: " + JSON.stringify(apiUrl) + ",\n" +
    "};\n"
  );
}

if (process.argv[2] === "--emit") {
  process.stdout.write(configJs(loadEnv()));
  process.exit(0);
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  if (u.pathname === "/config.js" || u.pathname === "/auth/config.js") {
    const body = configJs(loadEnv());
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(body);
    return;
  }
  let p = decodeURIComponent(u.pathname);
  if (
    p === "/" ||
    p === "/auth/callback" ||
    p === "/auth/v1/sso/microsoft/entra-callback" ||
    p === "/auth/v1/sso/mircrosoft/entra-callback"
  ) p = "/index.html";
  if (p === "/auth/app.js") p = "/app.js";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) {
    res.writeHead(403);
    res.end();
    return;
  }
  fs.readFile(f, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(f)] || "text/plain",
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  const env = loadEnv();
  const id = env.WSO2_CLIENT_ID || env.BOT_OIDC_CLIENT_ID || env.OIDC_CLIENT_ID || "";
  console.log("Mini App http://127.0.0.1:" + PORT + " (config.js client_id " + (id ? "from .env" : "empty") + ")");
});
