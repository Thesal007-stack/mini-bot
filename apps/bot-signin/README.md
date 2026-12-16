# MsgHub Bot Mini App (static)

Telegram Mini App page for **Sign in with Microsoft** (Entra direct OIDC). No bundler: HTML, `app.js`, and a generated `config.js`.

Full backend flow: [docs/telegram/bot-mini-app-microsoft-entra.md](../../docs/telegram/bot-mini-app-microsoft-entra.md).

## What DevOps publishes

| Step | Command / output |
|------|------------------|
| Build | `node apps/bot-signin/write-config.cjs` (from repo root) or `npm run build:bot-signin` |
| Publish root | `apps/bot-signin/dist/` (`index.html`, `app.js`, `config.js`) |
| Public URL | Set `BOT_MINIAPP_URL` to this HTTPS origin (no trailing slash). Register the same URL in BotFather as the Mini App / menu web app URL. |

`serve.cjs` is for **local development only** (static files plus Entra callback proxy). Do not run it in production.

## Environment variables for the static build

These are read at **build time** by `write-config.cjs` (process env first, then optional local files). Only **public** values go into `config.js`.

| Variable | Required | Purpose |
|----------|----------|---------|
| `MSGHUB_PUBLIC_FUNCTIONS_URL` | Yes* | Public Kong / API base, e.g. `https://api.example.com` (no `/functions/v1` suffix). Used to set `start_url` → `{origin}/functions/v1/msghub-mini-app-start`. |
| `BOT_MINIAPP_START_URL` | Alt* | Full URL to `msghub-mini-app-start` if you do not use `MSGHUB_PUBLIC_FUNCTIONS_URL`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes** | Supabase anon / publishable key (sent as `apikey` and `Authorization` on the start call). |
| `SUPABASE_ANON_KEY` | Alt** | Same as publishable key if the Vite name is not set. |
| `BOT_SIGNIN_REDIRECT_TME` | Prod | Set to `1` so production Mini App config sets `redirect_tme: true` (real `t.me` after SSO). Omit or `0` for dev/fake Telegram. |

\* Provide `MSGHUB_PUBLIC_FUNCTIONS_URL` **or** `BOT_MINIAPP_START_URL`.

\** Provide `VITE_SUPABASE_PUBLISHABLE_KEY` **or** `SUPABASE_ANON_KEY`.

See `env.example` in this folder for a copy-paste template.

Optional fallbacks for non-production builds only (ignored when `CI=true` or `VERCEL=1` unless set in process env):

- `VITE_SUPABASE_URL` / `SUPABASE_URL`
- `CLOUDFLARE_SUPABASE_URL` (tunnel dev)

Never put `BOT_OIDC_CLIENT_SECRET`, `PLATFORM_BOT_TOKEN`, or worker secrets in the Mini App build env or `config.js`.

## Environment variables for the platform (not in config.js)

Give these to DevOps for **Supabase edge / vault** (`msghub_secrets` or function env). The Mini App static host does **not** need them.

| Variable | Required | Notes |
|----------|----------|-------|
| `BOT_OIDC_ISSUER` | Yes | `https://login.microsoftonline.com/<tenant-id>/v2.0` |
| `BOT_OIDC_CLIENT_ID` | Yes | Entra app client ID |
| `BOT_OIDC_CLIENT_SECRET` | Yes | Vault only |
| `BOT_OIDC_REDIRECT_URI` | Recommended | `https://<public-kong>/functions/v1/msghub-auth-callback` |
| `BOT_OIDC_EMAIL_DOMAINS` | Yes | e.g. `wingbank.com.kh` |
| `BOT_MINIAPP_URL` | Yes | HTTPS origin of this static site (must match what Telegram opens) |
| `MSGHUB_PUBLIC_FUNCTIONS_URL` | Yes* | Same as build, if redirect URI is derived |
| `PLATFORM_BOT_TOKEN` | Yes | MsgHub Bot token |
| `PLATFORM_BOT_USERNAME` | Yes | Bot username without `@` |

See the doc table for optional keys (`BOT_OIDC_AUTHORIZE_PROMPT`, `BOT_GRAPH_ME_SELECT`, `TELEGRAM_API_BASE`, `MSGHUB_MINI_APP_ALLOW_LOCAL`, etc.).

## Vercel

Point the project root at `apps/bot-signin` (or set root directory in the Vercel project). `vercel.json` runs `node write-config.cjs` and publishes `dist/`. Set the build env vars in the Vercel dashboard.

## Local dev

```bash
node apps/bot-signin/serve.cjs
# optional: node apps/bot-signin/serve.cjs --emit   # print config.js to stdout
```

Uses `.env.local` at repo root and `apps/bot-signin/.env.local`.

## Verify

```bash
npm run test:bot-signin
```