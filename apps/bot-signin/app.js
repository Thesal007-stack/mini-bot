// MsgHub Bot Mini App. Static page: prove Telegram context, then open
// Microsoft Entra sign-in in an external browser (docs/telegram/bot-mini-app-microsoft-entra.md).
// Nothing secret: only the start function URL and the public anon key.
(function (root) {
  var MSG_OUTSIDE =
    "Open this inside Telegram: send /start to MsgHub Bot, then tap Sign in with Microsoft.";
  var MSG_NO_INIT =
    "Telegram did not attach your session. Close this window, send /start, and use the bot button again.";
  var MSG_NO_START = "Could not start sign-in. Check Mini App config (start_url and anon_key in config.js).";
  var MSG_LOCAL_DENIED =
    "Local browser sign-in needs MSGHUB_MINI_APP_ALLOW_LOCAL=1 on edge functions, then restart functions.";
  var MSG_SERVER =
    "Sign-in server is not ready. Ask devops to deploy msghub-mini-app-start.";
  var MSG_SERVER_LOCAL =
    "Sign-in backend is not reachable (often Kong after a functions restart, or start_url " +
    "points at a LAN IP instead of http://127.0.0.1:8000). Run: docker compose restart kong functions. " +
    "Reload this page and check /config.js start_url.";
  var MSG_DENIED = "Telegram could not verify this session. Close and tap Sign in again from the bot.";
  var START_FN = "msghub-mini-app-start";

  function normalizeStartUrl(raw) {
    var url = String(raw || "").trim();
    if (!url) return "";
    url = url.replace(/msghub-mini-app-star(?=$|[/?#])/gi, START_FN);
    url = url.replace(/msghub-auth-start(?=$|[/?#])/gi, START_FN);
    try {
      var u = new URL(url);
      var p = u.pathname.replace(/\/+$/, "") || "";
      if (p.indexOf("/functions/v1/") === -1 && new RegExp("/" + START_FN + "$", "i").test(p)) {
        u.pathname = "/functions/v1/" + START_FN;
        url = u.toString();
      }
    } catch (e) {}
    return url;
  }

  function startFailureMessage(err, startUrl, isLocal) {
    var status = err && err.status;
    var body = String((err && err.body) || "");
    if (status === 401) return isLocal ? MSG_LOCAL_DENIED : MSG_DENIED;
    if (status >= 500 || body.indexOf("entrypoint") !== -1) {
      var hint = isLocal && status
        ? " (HTTP " + status + "). Check /config.js start_url uses http://127.0.0.1:8000."
        : status
          ? " (HTTP " + status + ")."
          : "";
      return (isLocal ? MSG_SERVER_LOCAL : MSG_SERVER) + hint;
    }
    if (err && err.message === "no url") {
      return isLocal
        ? MSG_NO_START
        : "Sign-in did not return a Microsoft link. Check " + START_FN + " on the API.";
    }
    if (status === 404) {
      return (
        "Sign-in URL not found (HTTP 404). Use /functions/v1/" +
        START_FN +
        " in /config.js and keep cloudflared on port 8000."
      );
    }
    if (!status) {
      var host = "";
      try {
        host = new URL(startUrl).hostname;
      } catch (e2) {}
      return (
        "Cannot reach " +
        (host || "the sign-in API") +
        ". Start cloudflared to http://127.0.0.1:8000 and refresh /config.js."
      );
    }
    if (status >= 400) {
      return "Sign-in request failed (HTTP " + status + "). Open /config.js and fix start_url.";
    }
    return isLocal ? MSG_NO_START : MSG_OUTSIDE;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function cfg() {
    return root.MSGHUB_BOT_SIGNIN || {};
  }

  function telegram() {
    return root.Telegram && root.Telegram.WebApp ? root.Telegram.WebApp : null;
  }

  function startHeaders(anon) {
    var headers = { "Content-Type": "application/json" };
    var key = String(anon || "");
    if (key) {
      headers.apikey = key;
      headers.Authorization = "Bearer " + key;
    }
    return headers;
  }

  function showStatus(msg) {
    var el = $("status");
    if (el) el.textContent = msg || "";
  }

  function setBusy(on) {
    var spin = $("spin");
    if (spin) spin.hidden = !on;
  }

  function initDataOf(tg) {
    if (!tg) return "";
    try {
      return String(tg.initData || "");
    } catch (e) {
      return "";
    }
  }

  function startSignIn(tg, button) {
    var host = "";
    try { host = String(root.location && root.location.hostname ? root.location.hostname : ""); } catch (e) {}
    var isLocal = host === "localhost" || host === "127.0.0.1";
    var initData = initDataOf(tg);

    if (!isLocal && !tg) {
      showStatus(MSG_OUTSIDE);
      if (button) button.disabled = true;
      return;
    }
    if (!isLocal && !initData) {
      showStatus(MSG_NO_INIT);
      if (button) button.disabled = true;
      return;
    }

    var startUrl = normalizeStartUrl(cfg().start_url || "");
    if (!startUrl) {
      showStatus(MSG_NO_START);
      return;
    }
    setBusy(true);
    fetch(startUrl, {
      method: "POST",
      headers: startHeaders(cfg().anon_key),
      body: JSON.stringify({ initData: initData }),
    })
      .then(function (r) {
        if (r.ok) return r.json();
        return r.text().then(function (text) {
          var err = new Error("start_failed");
          err.status = r.status;
          err.body = text || "";
          throw err;
        });
      })
      .then(function (body) {
        setBusy(false);
        if (!body || !body.url) throw new Error("no url");
        if (!button) return;
        button.disabled = false;
        showStatus("");
        button.onclick = function () {
          if (button.disabled) return;
          button.disabled = true;
          try {
            if (tg && typeof tg.openLink === "function") {
              tg.openLink(body.url, { try_instant_view: false });
            } else if (isLocal) {
              showStatus(
                "Microsoft opens in a new tab. After sign-in, open Telegram at the t.me link and share your contact.",
              );
              var w = root.open(body.url, "_blank", "noopener,noreferrer");
              if (!w) root.location.assign(body.url);
            } else {
              root.location.assign(body.url);
            }
          } catch (e) {}
          if (tg && typeof tg.close === "function") {
            root.setTimeout(function () {
              try { tg.close(); } catch (e2) {}
            }, 400);
          }
        };
      })
      .catch(function (err) {
        setBusy(false);
        if (button) button.disabled = true;
        showStatus(startFailureMessage(err, startUrl, isLocal));
      });
  }

  function boot() {
    var tg = telegram();
    var button = $("signInBtn");
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch (e) {}
      if (typeof tg.onEvent === "function") {
        try {
          tg.onEvent("viewportChanged", function () {
            try { tg.expand(); } catch (e2) {}
          });
        } catch (e3) {}
      }
      root.setTimeout(function () {
        startSignIn(tg, button);
      }, 50);
      return;
    }
    startSignIn(null, button);
  }

  root.MsghubBotSignin = {
    startHeaders: startHeaders,
    MSG_OUTSIDE: MSG_OUTSIDE,
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);