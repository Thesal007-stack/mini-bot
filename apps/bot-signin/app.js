// MsgHub Bot Mini App. Static page plus POST start to msghub-bot-oidc.
// No client secret. Azure callback is the backend, not this page.
(function (root) {
  var STATE_KEY = "msghub.bot-signin.s";
  var NONCE_KEY = "msghub.bot-signin.n";
  var VERIFIER_KEY = "msghub.bot-signin.cv";
  var SCOPE = "openid email profile";
  var ENTRA_SCOPE = "openid email profile offline_access https://graph.microsoft.com/User.Read";
  var STATE_RE = /^[A-Za-z0-9\-._~]{16,128}$/;
  var CHALLENGE_RE = /^[A-Za-z0-9\-_]{43,128}$/;
  var BOT_RE = /^[A-Za-z0-9_]{5,32}$/;
  var START_MAX = 64;
  var CALLBACK_PATH = "/auth/v1/sso/microsoft/entra-callback";

  var MSG_ERROR =
    "Sign-in did not finish. Close this window and try Sign in with Microsoft again.";
  var MSG_OUTSIDE = "Open this page from  Bot in Telegram.";
  var MSG_PREVIEW = "Sign in with your work Microsoft account to connect Telegram to MsgHub.";
  var MSG_OPENING = "Tap Continue to Microsoft. This window stays open until Telegram allows the sign-in page.";
  var MSG_RETURNING = "Signed in. Returning to Telegram...";
  var MSG_DONE = "Signed in. You can close this window and return to Telegram.";
  var MSG_NOT_DELIVERED =
    "Microsoft sign-in finished, but Telegram did not receive it. Close this window and tap Sign in with Microsoft again.";
  var MSG_NO_CRYPTO = "This Telegram WebView cannot start secure sign-in (Web Crypto missing).";
  var MSG_NO_SSO_URL = "Could not build the Microsoft sign-in URL. Check Mini App config.";

  function $(id) {
    return document.getElementById(id);
  }

  function cfg() {
    return root.MSGHUB_BOT_SIGNIN || {};
  }

  function apiUrl() {
    return String((cfg().api_url || "")).trim().replace(/\/+$/, "");
  }

  function telegram() {
    return root.Telegram && root.Telegram.WebApp ? root.Telegram.WebApp : null;
  }

  function initDataOf(tg) {
    return tg && tg.initData ? String(tg.initData) : "";
  }

  // Full Entra redirect URI. Prefer config.redirect_uri (the exact Azure
  // string). Otherwise this Mini App origin + CALLBACK_PATH.
  function redirectUri() {
    var fromCfg = String((cfg().redirect_uri || "")).trim();
    if (fromCfg) return fromCfg.replace(/\/+$/, "");
    var origin = "";
    try {
      origin = root.location && root.location.origin ? String(root.location.origin) : "";
    } catch (e) {}
    return origin.replace(/\/+$/, "") + CALLBACK_PATH;
  }

  function authorizeEndpoint(issuer) {
    var base = issuerBase(issuer);
    if (!base) return "";
    if (/login\.microsoftonline\.com/i.test(base)) {
      var authority = base.replace(/\/v2\.0$/i, "");
      return authority + "/oauth2/v2.0/authorize";
    }
    return base + "/oauth2/authorize";
  }

  // localStorage: Telegram WebView often clears sessionStorage on SSO navigation.
  function storeGet(key) {
    try {
      return root.localStorage.getItem(key) || root.sessionStorage.getItem(key) || "";
    } catch (e) {
      return "";
    }
  }

  function storeSet(key, value) {
    try {
      root.localStorage.setItem(key, value);
    } catch (e) {}
    try {
      root.sessionStorage.setItem(key, value);
    } catch (e) {}
  }

  function storeDel(key) {
    try {
      root.localStorage.removeItem(key);
    } catch (e) {}
    try {
      root.sessionStorage.removeItem(key);
    } catch (e) {}
  }

  function readSaved() {
    return storeGet(STATE_KEY);
  }

  function readSession(key) {
    return storeGet(key);
  }

  function savePkce(state, nonce, verifier) {
    storeSet(STATE_KEY, state);
    storeSet(NONCE_KEY, nonce);
    storeSet(VERIFIER_KEY, verifier);
  }

  function clearPkce() {
    storeDel(STATE_KEY);
    storeDel(NONCE_KEY);
    storeDel(VERIFIER_KEY);
  }

  function clearQuery() {
    try {
      if (root.history && root.history.replaceState) {
        root.history.replaceState({}, "", root.location.pathname || "/");
      }
    } catch (e) {}
  }

  function issuerBase(issuer) {
    return String(issuer || "").replace(/\/+$/, "");
  }

  function botUsername(raw) {
    var name = String(raw || "").replace(/^@/, "");
    return BOT_RE.test(name) ? name : "";
  }

  function b64url(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function opaque(byteLen) {
    var buf = new Uint8Array(byteLen);
    root.crypto.getRandomValues(buf);
    return b64url(buf);
  }

  // Sync SHA-256. crypto.subtle runs after the tap, and Telegram then
  // ignores the redirect, which leaves "Opening Microsoft sign-in..." up.
  function sha256(text) {
    function rotr(n, x) { return (x >>> n) | (x << (32 - n)); }
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 128) bytes.push(c);
      else if (c < 2048) bytes.push(192 | (c >> 6), 128 | (c & 63));
      else bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        var p = off + t * 4;
        w[t] = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) | 0;
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
        var s1 = rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c0 = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        var maj = (a & b) ^ (a & c0) ^ (b & c0);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0; d = c0; c0 = b; b = a; a = (temp1 + temp2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c0) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 8; i++) {
      out[i * 4] = (H[i] >>> 24) & 255;
      out[i * 4 + 1] = (H[i] >>> 16) & 255;
      out[i * 4 + 2] = (H[i] >>> 8) & 255;
      out[i * 4 + 3] = H[i] & 255;
    }
    return out;
  }

  function s256(verifier) {
    return b64url(sha256(String(verifier)));
  }

  function buildAuthorizeUrl(conf, s, n, c, redirect, loginHint) {
    var issuer = issuerBase(conf.issuer);
    var clientId = String(conf.client_id || "");
    var endpoint = authorizeEndpoint(issuer);
    if (!issuer || !clientId || !endpoint) return "";
    if (!STATE_RE.test(s) || !STATE_RE.test(n) || !CHALLENGE_RE.test(c)) return "";
    var url;
    try {
      url = new URL(endpoint);
    } catch (e) {
      return "";
    }
    var params = {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirect,
      scope: /login\.microsoftonline\.com/i.test(issuer) ? ENTRA_SCOPE : SCOPE,
      state: s,
      nonce: n,
      code_challenge: c,
      code_challenge_method: "S256",
    };
    if (loginHint) params.login_hint = loginHint;
    url.search = new URLSearchParams(params).toString();
    return url.toString();
  }

  function emailDomains(conf) {
    var raw = String((conf || cfg()).email_domains || "wingbank.com.kh");
    return raw.split(",").map(function (part) {
      return part.trim().toLowerCase().replace(/^@/, "");
    }).filter(Boolean);
  }

  function normalizeEmail(raw, conf) {
    var email = String(raw || "").trim().toLowerCase();
    if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) return "";
    var domain = email.slice(email.lastIndexOf("@") + 1);
    var allowed = emailDomains(conf);
    for (var i = 0; i < allowed.length; i++) {
      if (domain === allowed[i]) return email;
    }
    return "";
  }

  function fallbackUrl(conf, code) {
    var bot = botUsername(conf.bot_username);
    var start = "sso_" + String(code || "");
    if (!bot || !code || start.length > START_MAX) return "";
    if (!/^[A-Za-z0-9_-]+$/.test(start)) return "";
    return "https://t.me/" + bot + "?start=" + start;
  }

  // Pure router for the C2 load cases, preview SSO, and the D-40 fallback.
  function decide(opts) {
    var q = opts.query;
    var saved = opts.savedState || "";
    var conf = opts.config || {};
    var redirect = opts.redirectUri || "";

    if (q.done) {
      return { action: "done" };
    }

    if (opts.errorPresent) {
      return { action: "error" };
    }

    if (q.code && q.state) {
      // Allow return even if storage was cleared, as long as we still have PKCE
      // fields; otherwise require state match.
      if (saved && String(q.state) !== saved) return { action: "error" };
      if (!saved && !(opts.savedVerifier && opts.savedNonce)) return { action: "error" };
      var payload = JSON.stringify({
        v: 1,
        c: String(q.code),
        s: String(q.state),
        n: String(opts.savedNonce || ""),
        cv: String(opts.savedVerifier || ""),
      });
      return { action: "send", payload: payload, code: String(q.code) };
    }

    if (!opts.initData) {
      return { action: "outside" };
    }

    if (q.s) {
      return { action: "start", state: String(q.s) };
    }

    // Menu Button / BotFather Mini App preview: sign-in starts inside the page.
    return { action: "preview" };
  }

  var pending = null;

  function panel(name) {
    var login = $("panel-login");
    var status = $("panel-status");
    if (login) login.hidden = name !== "login";
    if (status) status.hidden = name !== "status";
  }

  function render(html) {
    panel("status");
    var el = $("statusBody");
    if (!el) el = $("app");
    if (el) el.innerHTML = html;
  }

  function wireClose(id) {
    var btn = $(id || "closeBtn");
    if (btn) {
      btn.onclick = function () {
        var tg = telegram();
        if (tg && typeof tg.close === "function") tg.close();
      };
    }
  }

  function showError(detail) {
    var msg = detail ? String(detail) : MSG_ERROR;
    render(
      "<p>" + msg + "</p>" +
      '<button type="button" id="closeBtn">Close</button>'
    );
    wireClose();
  }

  function showOutside() {
    render("<p>" + MSG_OUTSIDE + "</p>");
  }

  function showLogin(session) {
    pending = session;
    clearQuery();
    panel("login");
    var btn = $("signInBtn");
    if (btn) {
      try { btn.focus(); } catch (e) {}
    }
  }

  function showOpening(url) {
    render("<p class=\"hint\">" + MSG_OPENING + "</p>" +
      '<button type="button" id="continueBtn">Continue to Microsoft</button>');
    var btn = $("continueBtn");
    if (btn && url) btn.onclick = function () { goTo(url); };
  }

  function showReturning() {
    render('<div class="spin" aria-hidden="true"></div><p class="hint">' + MSG_RETURNING + "</p>");
  }

  function showDone() {
    render("<p>" + MSG_DONE + "</p>" + '<button type="button" id="closeBtn">Close</button>');
    wireClose();
    var tg = telegram();
    if (tg && typeof tg.close === "function") {
      try {
        tg.close();
      } catch (e) {}
    }
  }

  function startBackendSignin(state, initData) {
    var endpoint = apiUrl();
    if (!endpoint) {
      showError(MSG_NO_SSO_URL);
      return;
    }
    showOpening("");
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ init_data: initData || "", state: state }),
    })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: body };
        });
      })
      .then(function (out) {
        var url = out.body && out.body.url;
        if (!out.ok || !url) {
          showError((out.body && out.body.error) || MSG_NO_SSO_URL);
          return;
        }
        goTo(url);
        showOpening(url);
      })
      .catch(function () {
        showError(MSG_NO_SSO_URL);
      });
  }

  function goTo(url) {
    var tg = telegram();
    // A normal page change is ignored inside the Mini App, which leaves
    // "Opening Microsoft sign-in..." on screen. openLink is the call Telegram
    // actually performs. try_instant_view must stay false or WSO2 is not shown.
    if (tg && typeof tg.openLink === "function") {
      try {
        tg.openLink(url, { try_instant_view: false });
        return;
      } catch (e) {}
    }
    try {
      root.location.assign(url);
    } catch (e) {}
  }

  function onMicrosoft() {
    if (!pending) return;
    if (pending.mode === "outside" || !initDataOf(telegram())) {
      showOutside();
      return;
    }
    if (pending.mode === "start" || pending.mode === "authorize") {
      try {
        storeSet(STATE_KEY, pending.state);
      } catch (e) {}
      startBackendSignin(pending.state, initDataOf(telegram()));
      return;
    }
    startPreviewSignin();
  }

  function startPreviewSignin(loginHint) {
    var conf = cfg();
    var redirect = redirectUri();
    if (!issuerBase(conf.issuer) || !conf.client_id) {
      showError(MSG_NO_SSO_URL);
      return "";
    }
    if (!root.crypto || !root.crypto.getRandomValues) {
      showError(MSG_NO_CRYPTO);
      return "";
    }
    var state;
    var nonce;
    var verifier;
    var challenge;
    try {
      state = opaque(24);
      nonce = opaque(24);
      verifier = opaque(32);
      challenge = s256(verifier);
    } catch (e) {
      showError(MSG_NO_CRYPTO);
      return "";
    }
    var url = buildAuthorizeUrl(conf, state, nonce, challenge, redirect, loginHint);
    if (!url) {
      showError(MSG_NO_SSO_URL + " redirect=" + redirect);
      return "";
    }
    savePkce(state, nonce, verifier);
    // Navigate inside the tap, before the spinner replaces the page.
    goTo(url);
    showOpening(url);
    return url;
  }

  function sendOrFallback(decision, tg, conf) {
    var payload = decision.payload;
    var init = initDataOf(tg);
    try {
      var body = JSON.parse(payload);
      if (init) body.i = init;
      payload = JSON.stringify(body);
    } catch (e) {
      showError(MSG_NOT_DELIVERED);
      return;
    }
    // openLink leaves Telegram, so the callback has no sendData. The bot
    // redeems /start sso_<code> from the pending sign-in in that chat.
    if (!tg || typeof tg.sendData !== "function" || !init) {
      if (!returnViaBot(conf, decision.code)) showError(MSG_NOT_DELIVERED);
      return;
    }
    showReturning();
    try {
      tg.sendData(payload);
      clearPkce();
      return;
    } catch (e) {
      if (!returnViaBot(conf, decision.code)) showError(MSG_NOT_DELIVERED);
    }
  }

  function returnViaBot(conf, code) {
    var back = fallbackUrl(conf, code);
    if (!back) return false;
    clearPkce();
    showReturning();
    try {
      root.location.assign(back);
    } catch (e) {
      return false;
    }
    return true;
  }

  function boot() {
    var tg = telegram();
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch (e) {}
    }

    var params = new URLSearchParams(root.location.search);
    var query = {
      code: params.get("code"),
      state: params.get("state"),
      s: params.get("s"),
      n: params.get("n"),
      c: params.get("c"),
      done: params.get("done"),
    };

    var decision = decide({
      query: query,
      errorPresent: params.has("error"),
      initData: initDataOf(tg),
      savedState: readSaved(),
      savedNonce: readSession(NONCE_KEY),
      savedVerifier: readSession(VERIFIER_KEY),
      config: cfg(),
      redirectUri: redirectUri(),
    });

    if (decision.action === "done") {
      showDone();
      return;
    }
    if (decision.action === "outside") {
      showLogin({ mode: "outside" });
      return;
    }
    if (decision.action === "preview") {
      showLogin({ mode: "preview" });
      return;
    }
    if (decision.action === "error") {
      showError();
      return;
    }
    if (decision.action === "start") {
      try {
        storeSet(STATE_KEY, decision.state);
      } catch (e) {}
      clearQuery();
      startBackendSignin(decision.state, initDataOf(tg));
      return;
    }
    if (decision.action === "send") {
      sendOrFallback(decision, tg, cfg());
    }
  }

  root.MsghubBotSignin = {
    STATE_KEY: STATE_KEY,
    CALLBACK_PATH: CALLBACK_PATH,
    decide: decide,
    redirectUri: redirectUri,
    s256: s256,
    buildAuthorizeUrl: buildAuthorizeUrl,
    fallbackUrl: fallbackUrl,
    normalizeEmail: normalizeEmail,
    startPreviewSignin: startPreviewSignin,
  };

  function bindLogin() {
    var btn = $("signInBtn");
    if (btn) btn.addEventListener("click", onMicrosoft);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        bindLogin();
        boot();
      });
    } else {
      bindLogin();
      boot();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
