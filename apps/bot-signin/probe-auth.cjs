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

(async () => {
  const cfg = await get("https://mini-bot-navy.vercel.app/config.js");
  const id = (cfg.body.match(/client_id:\s*"([^"]*)"/) || [])[1] || "";
  const issuer = (cfg.body.match(/issuer:\s*"([^"]*)"/) || [])[1] || "";
  const pub = "uFtEjp9v7P1jFpLdJ6UmFjns6Rsa";
  console.log("issuer", issuer);
  console.log("client_is_public", id === pub);
  console.log("client_len", id.length);
  const base = issuer.replace(/\/+$/, "");
  const authorize = /login\.microsoftonline\.com/i.test(base)
    ? base.replace(/\/v2\.0$/i, "") + "/oauth2/v2.0/authorize"
    : base + "/oauth2/authorize";
  const q = new URL(authorize);
  q.searchParams.set("response_type", "code");
  q.searchParams.set("client_id", id);
  q.searchParams.set("redirect_uri", "https://mini-bot-navy.vercel.app/auth/v1/sso/microsoft/entra-callback");
  q.searchParams.set("scope", "openid email profile");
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
})().catch((e) => {
  console.error("probe_failed", e.message);
  process.exit(1);
});
