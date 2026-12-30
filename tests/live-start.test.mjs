// Its own file: the store reads STALL_MODE once, when it is first imported.
import { test } from "node:test";
import assert from "node:assert/strict";
import { configIssues } from "../lib/config.mjs";

test("a live stall without WhatsApp keys still opens, and the check says so", async () => {
  Object.assign(process.env, {
    STALL_MODE: "live",
    APP_ORIGIN: "https://stall.test.in",
    MONGODB_URI: "mongodb+srv://u:p@cluster.invalid/x",
    GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
    ADMIN_EMAILS: "owner@gmail.com",
    RAZORPAY_KEY_ID: "rzp_live_AAAAAAAAAAAAAA",
    RAZORPAY_KEY_SECRET: "k".repeat(24),
    RAZORPAY_WEBHOOK_SECRET: "w".repeat(32),
    SESSION_SECRET: "s".repeat(48),
    WHATSAPP_TOKEN: "dummy_whatsapp_token",
    WHATSAPP_PHONE_ID: "",
  });
  const { checkHost } = await import("../lib/store.mjs");
  const request = new Request("https://stall.test.in/api/stall", {
    headers: { host: "stall.test.in" },
  });
  assert.equal(checkHost(request), true);
  assert.deepEqual(configIssues(process.env), [
    "Replace the dummy value of WHATSAPP_TOKEN",
    "Missing WHATSAPP_PHONE_ID",
  ]);

  // Every other key is still required to serve.
  process.env.RAZORPAY_WEBHOOK_SECRET = "";
  assert.equal(checkHost(request), false);
});
