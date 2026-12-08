// MsgHub Bot Mini App (09 C2). Static page: no MsgHub API, no client secret.
(function (root) {
  var STATE_KEY = "msghub.bot-signin.s";
  var NONCE_KEY = "msghub.bot-signin.n";
  var VERIFIER_KEY = "msghub.bot-signin.cv";
  var SCOPE = "openid email profile";
  var STATE_RE = /^[A-Za-z0-9\-._~]{16,128}$/;
  var CHALLENGE_RE = /^[A-Za-z0-9\-_]{43,128}$/;
  var BOT_RE = /^[A-Za-z0-9_]{5,32}$/;
  var START_MAX = 64;

  var MSG_ERROR =
    "Sign-in did not finish. Close this window and try Sign in with Microsoft again.";
  var MSG_OUTSIDE = "Open this page from  Bot in Telegram.";
  var MSG_PREVIEW = "Sign in with your work Microsoft account to connect Telegram to MsgHub.";
  var MSG_OPENING = "Opening Microsoft sign-in...";
  var MSG_RETURNING = "Signed in. Returning to Telegram...";
  var MSG_SIGNED =
    "Signed in with Microsoft. Close this window. The bot finishes binding when it can reach Telegram.";
  var MSG_NO_CRYPTO = "This Telegram WebView cannot start secure sign-in (Web Crypto missing).";
  var MSG_NO_SSO_URL = "Could not build the Microsoft sign-in URL. Check Mini App config.";

  function $(id) {
    return document.getElementById(id);
  }

  function cfg() {
    return root.MSGHUB_BOT_SIGNIN || {};
  }

  function telegram() {
    return root.Telegram && root.Telegram.WebApp ? root.Telegram.WebApp : null;
  }

  function initDataOf(tg) {
    return tg && tg.initData ? String(tg.initData) : "";
  }

  // Registered OAuth redirect. Microsoft returns to /auth/callback on this host
  // (production: https://mini-bot-navy.vercel.app/auth/callback).
  function redirectUri() {
    var origin = "";
    try {
      origin = root.location && root.location.origin ? String(root.location.origin) : "";
    } catch (e) {}
    return origin.replace(/\/+$/, "") + "/auth/callback";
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

  function s256(verifier) {
    return root.crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(verifier))
      .then(function (hash) {
        return b64url(new Uint8Array(hash));
      });
  }

  function buildAuthorizeUrl(conf, s, n, c, redirect, loginHint) {
    var issuer = issuerBase(conf.issuer);
    var clientId = String(conf.client_id || "");
    if (!issuer || !clientId) return "";
    if (!STATE_RE.test(s) || !STATE_RE.test(n) || !CHALLENGE_RE.test(c)) return "";
    var url;
    try {
      url = new URL(issuer + "/oauth2/authorize");
    } catch (e) {
      return "";
    }
    var params = {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirect,
      scope: SCOPE,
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

    if (q.s && q.n && q.c) {
      var authorizeUrl = buildAuthorizeUrl(conf, String(q.s), String(q.n), String(q.c), redirect);
      if (!authorizeUrl) return { action: "error" };
      return { action: "authorize", state: String(q.s), authorizeUrl: authorizeUrl };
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

  function showSigned() {
    render(
      "<p>" + MSG_SIGNED + "</p>" +
      '<button type="button" id="closeBtn">Close</button>'
    );
    wireClose();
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

  function showOpening() {
    render('<div class="spin" aria-hidden="true"></div><p class="hint">' + MSG_OPENING + "</p>");
  }

  function showReturning() {
    render('<div class="spin" aria-hidden="true"></div><p class="hint">' + MSG_RETURNING + "</p>");
  }

  function goTo(url) {
    try {
      root.location.replace(url);
    } catch (e) {
      root.location.href = url;
    }
  }

  function onMicrosoft() {
    if (!pending) return;
    if (pending.mode === "outside" || !initDataOf(telegram())) {
      showOutside();
      return;
    }
    if (pending.mode === "authorize") {
      try {
        storeSet(STATE_KEY, pending.state);
      } catch (e) {}
      showOpening();
      goTo(buildAuthorizeUrl(
        cfg(),
        pending.state,
        pending.nonce,
        pending.challenge,
        redirectUri()
      ) || pending.authorizeUrl);
      return;
    }
    startPreviewSignin();
  }

  function startPreviewSignin(loginHint) {
    var conf = cfg();
    var redirect = redirectUri();
    if (!issuerBase(conf.issuer) || !conf.client_id) {
      showError(MSG_NO_SSO_URL);
      return;
    }
    if (!root.crypto || !root.crypto.subtle || !root.crypto.getRandomValues) {
      showError(MSG_NO_CRYPTO);
      return;
    }
    showOpening();
    var state;
    var nonce;
    var verifier;
    try {
      state = opaque(24);
      nonce = opaque(24);
      verifier = opaque(32);
    } catch (e) {
      showError(MSG_NO_CRYPTO);
      return;
    }
    s256(verifier).then(function (challenge) {
      var url = buildAuthorizeUrl(conf, state, nonce, challenge, redirect, loginHint);
      if (!url) {
        showError(MSG_NO_SSO_URL + " redirect=" + redirect);
        return;
      }
      savePkce(state, nonce, verifier);
      // Same WebView navigation so SSO can return to this Mini App.
      goTo(url);
    }).catch(function () {
      showError(MSG_NO_CRYPTO);
    });
  }

  function sendOrFallback(decision, tg, conf) {
    showReturning();
    if (tg && typeof tg.sendData === "function" && initDataOf(tg)) {
      try {
        tg.sendData(decision.payload);
        clearPkce();
        return;
      } catch (e) {
        // Menu Button preview often cannot sendData; show local success.
      }
    }
    // Prefer staying in the Mini App after preview SSO. t.me fallback needs a live bot.
    clearPkce();
    clearQuery();
    showSigned();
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
    if (decision.action === "authorize") {
      // Do not auto-redirect: Menu Button URLs with ?s=&n=&c= caused an Opening loop.
      showLogin({
        mode: "authorize",
        state: decision.state,
        nonce: String(query.n || ""),
        challenge: String(query.c || ""),
        authorizeUrl: decision.authorizeUrl,
      });
      return;
    }
    if (decision.action === "send") {
      sendOrFallback(decision, tg, cfg());
    }
  }

  root.MsghubBotSignin = {
    STATE_KEY: STATE_KEY,
    decide: decide,
    redirectUri: redirectUri,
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
