// Node checks for the Mini App Microsoft SSO page. No browser, no Telegram.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const src = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const sandbox = { window: {}, document: undefined, URL, URLSearchParams, console };
sandbox.window = sandbox;
vm.runInNewContext(src, sandbox);
const api = sandbox.MsghubBotSignin;

assert.ok(api, "MsghubBotSignin is exported");
assert.ok(api.MSG_OUTSIDE.indexOf("/start") !== -1, "MSG_OUTSIDE mentions /start");

const empty = api.startHeaders("");
assert.equal(empty["Content-Type"], "application/json");
assert.equal(empty.apikey, undefined);
assert.equal(empty.Authorization, undefined);

const keyed = api.startHeaders("sb_anon_test");
assert.equal(keyed.apikey, "sb_anon_test");
assert.equal(keyed.Authorization, "Bearer sb_anon_test");

console.log("apps/bot-signin/app.test.cjs: 6 assertions passed");
