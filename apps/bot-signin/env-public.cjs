// Public HTTPS URLs for Telegram Mini App config (no secrets).
// Prefer CLOUDFLARE_* from .env.local after cloudflared quick tunnels.

function stripFunctionsOrigin(raw) {
  return String(raw || "").replace(/\/+$/, "").replace(/\/functions\/v1$/i, "");
}

function supabasePublicOrigin(env) {
  const mini = miniAppPublicOrigin(env);
  if (mini && isLoopbackUrl(mini)) {
    return localKongOrigin(env);
  }
  return stripFunctionsOrigin(
    env.CLOUDFLARE_SUPABASE_URL
    || env.MSGHUB_PUBLIC_FUNCTIONS_URL
    || env.VITE_SUPABASE_URL
    || env.SUPABASE_URL
    || "",
  );
}

function miniAppPublicOrigin(env) {
  return String(
    env.CLOUDFLARE_MINI_APP_URL
    || env.BOT_MINIAPP_URL
    || env.MINIAPP_URL
    || "",
  ).replace(/\/+$/, "");
}

function isLocalClientHost(host) {
  const h = String(host || "").toLowerCase().replace(/:\d+$/, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

/** Desktop/local fake flow: loopback browser host or loopback BOT_MINIAPP_URL in env. */
function isLocalDevMiniApp(env, reqHost) {
  if (isLocalClientHost(reqHost)) return true;
  const mini = miniAppPublicOrigin(env);
  return Boolean(mini && isLoopbackUrl(mini));
}

function isLoopbackUrl(raw) {
  try {
    const h = new URL(String(raw || "").trim()).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1";
  } catch (e) {
    return false;
  }
}

/** Kong origin when the Mini App page is opened on localhost (not Telegram tunnel). */
function localKongOrigin(env) {
  const explicit = String(env.BOT_OIDC_KONG || env.BOT_MINIAPP_KONG_URL || "").trim();
  if (explicit && isLoopbackUrl(explicit)) return stripFunctionsOrigin(explicit);
  const vite = String(env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").trim();
  if (vite && isLoopbackUrl(vite)) return stripFunctionsOrigin(vite);
  return "http://127.0.0.1:8000";
}

const START_FUNCTION = "msghub-mini-app-start";

/** Fix common typos and missing /functions/v1/ in start URLs from .env or config. */
function normalizeStartUrl(raw) {
  let url = String(raw || "").trim();
  if (!url) return "";
  url = url.replace(/msghub-mini-app-star(?=$|[/?#])/gi, START_FUNCTION);
  url = url.replace(/msghub-auth-start(?=$|[/?#])/gi, START_FUNCTION);
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "") || "";
    if (!path.includes("/functions/v1/") && new RegExp("/" + START_FUNCTION + "$", "i").test(path)) {
      u.pathname = "/functions/v1/" + START_FUNCTION;
      url = u.toString();
    }
  } catch (e) {
    return url;
  }
  return url;
}

function startUrl(env) {
  if (env.BOT_MINIAPP_START_URL) return normalizeStartUrl(env.BOT_MINIAPP_START_URL);
  const origin = supabasePublicOrigin(env);
  return origin ? origin + "/functions/v1/" + START_FUNCTION : "";
}

/** Localhost pages talk to Kong on the machine; Telegram WebView uses the public/tunnel API URL. */
function startUrlForClient(env, reqHost) {
  const forced = normalizeStartUrl(env.BOT_MINIAPP_START_URL || "");
  if (forced && (!isLocalDevMiniApp(env, reqHost) || isLoopbackUrl(forced))) return forced;
  if (isLocalDevMiniApp(env, reqHost)) {
    return localKongOrigin(env) + "/functions/v1/" + START_FUNCTION;
  }
  return startUrl(env);
}

function authCallbackUrl(env) {
  const explicit = String(env.BOT_OIDC_REDIRECT_URI || "").trim();
  if (explicit) return explicit;
  const origin = supabasePublicOrigin(env);
  return origin ? origin + "/functions/v1/msghub-auth-callback" : "";
}

function redirectUriIsLocalhost(env) {
  const raw = String(env.BOT_OIDC_REDIRECT_URI || "").trim();
  if (!raw) return false;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1";
  } catch (e) {
    return false;
  }
}

/** Kong origin for msghub-auth-callback when Entra hits serve.cjs on localhost. */
function kongOriginForOidcCallback(env) {
  if (redirectUriIsLocalhost(env)) return localKongOrigin(env);
  const kong = String(env.BOT_OIDC_KONG || "").trim();
  if (kong && isLoopbackUrl(kong)) return stripFunctionsOrigin(kong);
  return supabasePublicOrigin(env);
}

/** Must match Entra redirect URI and serve.cjs proxy (registered spelling). */
const ENTRA_CALLBACK_PATH = "/auth/v1/sso/microsoft/entra-callback";

module.exports = {
  START_FUNCTION,
  normalizeStartUrl,
  supabasePublicOrigin,
  miniAppPublicOrigin,
  kongOriginForOidcCallback,
  redirectUriIsLocalhost,
  isLocalClientHost,
  isLocalDevMiniApp,
  localKongOrigin,
  startUrl,
  startUrlForClient,
  authCallbackUrl,
  ENTRA_CALLBACK_PATH,
};