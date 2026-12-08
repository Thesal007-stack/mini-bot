// Node checks for the four 09 C2 load cases. No browser, no Telegram.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const nodeCrypto = require("crypto");

const src = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const sandbox = { window: {}, document: undefined, URL, URLSearchParams, console, btoa };
sandbox.window = sandbox;
vm.runInNewContext(src, sandbox);
const api = sandbox.MsghubBotSignin;

const conf = {
  issuer: "https://devint-noncore-id.wingbank.com",
  client_id: "msghub-bot-public",
};
const redirect = "https://mini.example.com/";
const s = "abcdefghijklmnopqrstuv";
const n = "0123456789abcdefghij";
const c = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG";

function decide(extra) {
  return api.decide({
    query: {},
    errorPresent: false,
    initData: "",
    savedState: "",
    config: conf,
    redirectUri: redirect,
    ...extra,
  });
}

assert.equal(decide({ errorPresent: true }).action, "absent");
assert.equal(JSON.parse(decide({ errorPresent: true }).payload).verified, false);
assert.equal(decide({ query: {} }).action, "outside");
assert.equal(
  decide({
    query: { s, n, c },
    initData: "",
  }).action,
  "outside",
  "leaked Mini App URL must not start SSO"
);

const auth = decide({
  query: { s, n, c },
  initData: "query_id=1",
});
assert.equal(auth.action, "authorize");
assert.equal(auth.state, s);
assert.match(auth.authorizeUrl, /^https:\/\/devint-noncore-id\.wingbank.com\/oauth2\/authorize\?/);
const bare = api.buildAuthorizeUrl(
  { issuer: "devint-noncore-id.wingbank.com", client_id: conf.client_id },
  s,
  n,
  c,
  redirect
);
assert.match(bare, /^https:\/\/devint-noncore-id\.wingbank.com\/oauth2\/authorize\?/);
assert.match(auth.authorizeUrl, /code_challenge_method=S256/);
assert.match(auth.authorizeUrl, /redirect_uri=https%3A%2F%2Fmini.example.com%2F/);

sandbox.location = { origin: "https://mini-bot-navy.vercel.app", pathname: "/" };
assert.equal(api.redirectUri(), "https://mini-bot-navy.vercel.app/auth/callback");
const callbackUrl = api.buildAuthorizeUrl(conf, s, n, c, api.redirectUri());
assert.match(callbackUrl, /redirect_uri=https%3A%2F%2Fmini-bot-navy.vercel.app%2Fauth%2Fcallback/);

const sample = "verifier-value-for-preview-pkce-01";
assert.equal(api.s256(sample), nodeCrypto.createHash("sha256").update(sample).digest("base64url"));

assert.equal(
  decide({
    query: { s, n, c },
    initData: "query_id=1",
    config: { issuer: conf.issuer, client_id: "" },
  }).action,
  "error"
);

const send = decide({
  query: { code: "authcode1", state: s },
  savedState: s,
  savedNonce: n,
  savedVerifier: "verifier-value-for-preview-pkce-01",
  initData: "",
});
assert.equal(send.action, "send");
assert.equal(JSON.parse(send.payload).v, 1);
assert.equal(JSON.parse(send.payload).verified, true);
assert.equal(JSON.parse(send.payload).c, "authcode1");
assert.equal(JSON.parse(send.payload).s, s);
assert.equal(JSON.parse(send.payload).n, n);
assert.equal(JSON.parse(send.payload).cv, "verifier-value-for-preview-pkce-01");

assert.equal(
  decide({
    query: { code: "authcode1", state: s },
    savedState: "different-saved-state-1",
  }).action,
  "error"
);

assert.equal(decide({ query: {}, initData: "query_id=1" }).action, "preview");

const fall = api.fallbackUrl({ bot_username: "MsgHubBot" }, "abc");
assert.equal(fall, "https://t.me/MsgHubBot?start=sso_abc");
assert.equal(api.fallbackUrl({ bot_username: "MsgHubBot" }, "x".repeat(61)), "");

console.log("apps/bot-signin/app.test.cjs: 16 assertions passed");
