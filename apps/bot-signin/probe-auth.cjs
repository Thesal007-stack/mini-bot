// Probe live Mini App OIDC: fetch config.js, hit Entra authorize, print redirect host.
const https = require("https");

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        let b = "";
        res.on("data", (d) => (b += d));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
      })
      .on("error", reject);
  });
}

function field(body, key) {
  return (body.match(new RegExp(key + ':\\s*"([^"]*)"')) || [])[1] || "";
}

(async () => {
  const cfg = await get("https://mini-bot-navy.vercel.app/config.js");
  const id = field(cfg.body, "client_id");
  const issuer = field(cfg.body, "issuer");
  const redirect =
    field(cfg.body, "redirect_uri") ||
    "https://mini-bot-navy.vercel.app/auth/v1/sso/microsoft/entra-callback";
  const entraClient = "2bc0c848-48d8-48e6-9b96-3faec7f484ac";

  console.log("issuer", issuer);
  console.log("client_id", id);
  console.log("client_is_entra", id === entraClient);
  console.log("redirect_uri", redirect);

  const base = issuer.replace(/\/+$/, "");
  const authorize = /login\.microsoftonline\.com/i.test(base)
    ? base.replace(/\/v2\.0$/i, "") + "/oauth2/v2.0/authorize"
    : base + "/oauth2/authorize";
  const q = new URL(authorize);
  q.searchParams.set("response_type", "code");
  q.searchParams.set("client_id", id);
  q.searchParams.set("redirect_uri", redirect);
  q.searchParams.set(
    "scope",
    /login\.microsoftonline\.com/i.test(base)
      ? "openid email profile offline_access https://graph.microsoft.com/User.Read" sends "Sign in with Microsoft" web_app button
      
      : "openid email profile",
  );
  q.searchParams.set("state", "abcdefghijklmnopqrstuv");
  q.searchParams.set("nonce", "0123456789abcdefghij");
  q.searchParams.set("code_challenge", "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG");
  q.searchParams.set("code_challenge_method", "S256");

  const res = await get(q);
  const loc = res.headers.location || "";
  let host = "";
  let path = "";
  try {
    const u = new URL(loc);
    host = u.host;
    path = u.pathname;
  } catch (e) {}
  console.log("status", res.status);
  console.log("location_host", host);
  console.log("location_path", path);
  console.log("is_microsoft", host.indexOf("microsoftonline") !== -1);
  console.log("is_error", /error/i.test(path));
  if (/AADSTS50011/i.test(loc + path)) {
    console.log("aadsts50011", true);
  }
})().catch((e) => {
  console.error("probe_failed", e.message);
  process.exit(1);
});
