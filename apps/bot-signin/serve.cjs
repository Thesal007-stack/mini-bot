// Development server only. DevOps serves apps/bot-signin as static files.
// /config.js is built from env (start function URL and the public anon key).
// Never emits the client secret, bot token, or worker secret.
const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");

const ROOT = __dirname;
const DEFAULT_PORT = 54322;

function resolvePort(env) {
  const raw = process.env.PORT || env.PORT || env.MINIAPP_PORT || DEFAULT_PORT;
  const p = Number(raw);
  return Number.isFinite(p) && p > 0 ? p : DEFAULT_PORT;
}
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

const {
  startUrl,
  startUrlForClient,
  isLocalDevMiniApp,
  localKongOrigin,
  ENTRA_CALLBACK_PATH,
  supabasePublicOrigin,
  kongOriginForOidcCallback,
  authCallbackUrl,
} = require("./env-public.cjs");

function entraCallbackPathname(env) {
  const raw = String(env.BOT_OIDC_REDIRECT_URI || authCallbackUrl(env) || "").trim();
  if (raw) {
    try {
      return new URL(raw).pathname.replace(/\/+$/, "") || ENTRA_CALLBACK_PATH;
    } catch (e) {}
  }
  return ENTRA_CALLBACK_PATH;
}



function entraCallbackPort(env) {
  const raw = String(env.BOT_OIDC_REDIRECT_URI || "").trim();
  if (!raw) return 0;
  try {
    const u = new URL(raw);
    if (u.port) return Number(u.port);
    return u.protocol === "https:" ? 443 : 80;
  } catch (e) {
    return 0;
  }
}

function isEntraCallbackRequest(u, env) {
  const entraPath = entraCallbackPathname(env).replace(/\/+$/, "");
  const p = u.pathname.replace(/\/+$/, "");
  return p === entraPath || p === ENTRA_CALLBACK_PATH;
}

function handleEntraCallback(req, res, env, u) {
  if (!isEntraCallbackRequest(u, env)) return false;
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return true;
  }
  if (req.method === "GET" || req.method === "HEAD") {
    proxyAuthCallback(req, res, env);
    return true;
  }
  res.writeHead(405);
  res.end("method not allowed");
  return true;
}

function kongAuthCallbackUrl(env, query) {
  const origin = kongOriginForOidcCallback(env) || "http://127.0.0.1:8000";
  return origin.replace(/\/+$/, "") + "/functions/v1/msghub-auth-callback" + (query || "");
}

function proxyAuthCallback(req, res, env) {
  const u = new URL(req.url, "http://127.0.0.1");
  const target = new URL(kongAuthCallbackUrl(env, u.search));
  const lib = target.protocol === "https:" ? https : http;
  const headers = { ...req.headers, host: target.host };
  delete headers.connection;
  const proxyReq = lib.request(
    {
      hostname: target.hostname,
      port: target.port || (target.protocol === "https:" ? 443 : 80),
      path: target.pathname + target.search,
      method: req.method,
      headers,
    },
    function (proxyRes) {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on("error", function () {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end("Auth callback proxy failed. Is Kong running on " + kongOriginForOidcCallback(env) + "?");
  });
  proxyReq.end();
}

function botSignInRedirectTme(env) {
  return String(env.BOT_SIGNIN_REDIRECT_TME || "").trim() === "1";
}

function botSignInTelegramBindMode(env) {
  const explicit = String(env.BOT_SIGNIN_TELEGRAM_MODE || "").trim().toLowerCase();
  if (explicit === "fake") return "fake";
  if (explicit === "real") return "real";
  if (String(env.MSGHUB_BLOCK_REAL_TELEGRAM_API || "").trim() === "1") return "fake";
  const base = String(env.TELEGRAM_API_BASE || "").trim().toLowerCase();
  if (!base) return "real";
  if (base.includes("api.telegram.org")) return "real";
  if (base.includes("fake-telegram") || base.includes("localhost:8090") || base.includes("127.0.0.1:8090")) {
    return "fake";
  }
  return "real";
}

function usesFakeTelegram(env) {
  return botSignInTelegramBindMode(env) === "fake";
}

function configJs(env, reqHost) {
  const url = startUrlForClient(env, reqHost || "");
  const anon = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
  const redirectTme = botSignInRedirectTme(env);
  var devSim = "";
  if (isLocalDevMiniApp(env, reqHost || "") && usesFakeTelegram(env)) {
    devSim = localKongOrigin(env) + "/functions/v1/msghub-local-telegram-dev";
  }
  return (
    "window.MSGHUB_BOT_SIGNIN = {\n" +
    "  start_url: " + JSON.stringify(url) + ",\n" +
    "  redirect_tme: " + JSON.stringify(redirectTme) + ",\n" +
    "  dev_simulate_url: " + JSON.stringify(devSim) + ",\n" +
    "  anon_key: " + JSON.stringify(anon) + ",\n" +
    "};\n"
  );
}

if (process.argv[2] === "--emit") {
  process.stdout.write(configJs(loadEnv(), "127.0.0.1:54322"));
  process.exit(0);
}

const server = http.createServer((req, res) => {
  const env = loadEnv();
  const u = new URL(req.url, "http://127.0.0.1");
  const callbackPort = entraCallbackPort(env);
  const splitCallback = callbackPort > 0 && callbackPort !== resolvePort(env);
  if (!splitCallback && handleEntraCallback(req, res, env, u)) return;
  if (u.pathname === "/config.js" || u.pathname === "/auth/config.js") {
    const body = configJs(env, req.headers.host || "");
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(body);
    return;
  }
  let p = decodeURIComponent(u.pathname);
  if (p === "/" || p === "/auth/callback") p = "/index.html";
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

const bootEnv = loadEnv();
const PORT = resolvePort(bootEnv);
const ENTRA_PORT = entraCallbackPort(bootEnv);
const SPLIT_CALLBACK = ENTRA_PORT > 0 && ENTRA_PORT !== PORT;

function onListenError(port, label) {
  return function (err) {
    if (err && err.code === "EADDRINUSE") {
      console.error(label + " port " + port + " is already in use. Stop the other server (Ctrl+C), or:");
      console.error('  Get-NetTCPConnection -LocalPort ' + port + ' -State Listen | % { Stop-Process -Id $_.OwningProcess -Force }');
      process.exit(1);
    }
    throw err;
  };
}

server.on("error", onListenError(PORT, "Mini App"));

server.listen(PORT, () => {
  const env = loadEnv();
  const id = env.WSO2_CLIENT_ID || env.BOT_OIDC_CLIENT_ID || env.OIDC_CLIENT_ID || "";
  console.log("Mini App http://127.0.0.1:" + PORT + " and http://localhost:" + PORT);
  console.log(
    "config.js start_url (localhost): " + startUrlForClient(env, "localhost:" + PORT),
  );
  if (usesFakeTelegram(env)) {
    console.log(
      "Fake Telegram: after Microsoft SSO you land on /fake-telegram-bind.html (not t.me).",
    );
  } else if (botSignInRedirectTme(env)) {
    console.log(
      "After Microsoft SSO: t.me bind. Open the Mini App from Telegram (initData required).",
    );
  }
  console.log("config.js client_id " + (id ? "from .env" : "empty"));
  if (SPLIT_CALLBACK) {
    const entraPath = entraCallbackPathname(env);
    const cbServer = http.createServer((req, res) => {
      const live = loadEnv();
      const u = new URL(req.url, "http://127.0.0.1");
      if (handleEntraCallback(req, res, live, u)) return;
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("This port is for Entra redirect only. Open the Mini App on http://localhost:" + PORT);
    });
    cbServer.on("error", onListenError(ENTRA_PORT, "Entra callback"));
    cbServer.listen(ENTRA_PORT, () => {
      console.log(
        "Entra callback http://localhost:" + ENTRA_PORT + entraCallbackPathname(env) + " -> Kong msghub-auth-callback",
      );
    });
  } else {
    const entraPath = entraCallbackPathname(env);
    console.log("Entra redirect proxy " + entraPath + " -> Kong msghub-auth-callback");
  }
});
