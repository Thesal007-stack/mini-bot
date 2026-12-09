// Public Mini App OIDC config. Served to phones. No secrets.
// Entra work accounts until Azure sends the Directory (tenant) ID, then
// replace organizations with that GUID:
//   https://login.microsoftonline.com/<tenant-id>/v2.0
// Set client_id to the Entra Application (client) ID. Never put the secret here.
window.MSGHUB_BOT_SIGNIN = {
  issuer: "https://login.microsoftonline.com/1d566f3b-d975-4c00-ba0d-2d0bbb10b20c/v2.0",
  client_id: "2bc0c848-48d8-48e6-9b96-3faec7f484ac",
  bot_username: "msg_hub_kh_bot",
  email_domains: "wingbank.com.kh",
  redirect_uri: "http://10.123.22.25:8000/auth/v1/sso/microsoft/entra-callback",
  api_url: "http://localhost:54321/functions/v1/msghub-bot-oidc",
};
