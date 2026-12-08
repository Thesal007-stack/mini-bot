// Public fallback only. `node serve.cjs` replaces this response from
// apps/bot-signin/.env (BOT_OIDC_ISSUER, BOT_OIDC_CLIENT_ID,
// TELEGRAM_BOT_NAME, BOT_OIDC_EMAIL_DOMAINS).
// Never put BOT_OIDC_CLIENT_SECRET, PLATFORM_BOT_TOKEN, or
// MSGHUB_WORKER_SECRET here. Those stay on the server.
window.MSGHUB_BOT_SIGNIN = {
  issuer: "https://devint-noncore-id.wingbank.com",
  client_id: "uFtEjp9v7P1jFpLdJ6UmFjns6Rsa",
  bot_username: "msg_hub_kh_bot",
  email_domains: "wingbank.com.kh",
  portal: "https://dev-msghub.winginnovation.com",
};
