import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { seed } from "../lib/seed.mjs";
import { quote, settle } from "../lib/actions.mjs";
import {
  checkPayment,
  webhook,
  demoCapture,
  demoGateway,
  DUMMY_SECRET,
} from "../lib/payments.mjs";
import { identity, configIssues, isDummy } from "../lib/config.mjs";
import { sendWhatsApp } from "../lib/whatsapp.mjs";

const sign = (value) =>
  createHmac("sha256", "example").update(value).digest("hex");
const who = { id: "u1" };
const order_id = "order_1234";
const recovered = { action: "recover", razorpay_order_id: order_id };
const confirmed = {
  ...recovered,
  action: "verify",
  razorpay_payment_id: "pay_1",
  razorpay_signature: sign(order_id + "|pay_1"),
};
function scenario(plan) {
  const db = seed();
  db.orders = [];
  db.passes = [];
  const q = quote(
    db,
    plan
      ? { plan: "m-bowl" }
      : { items: [{ id: "roll", qty: 3, options: ["spice-med"] }] },
    who,
  );
  db.intents.push({ id: order_id, quote: q });
  const payment = {
    id: "pay_1",
    order_id,
    amount: q.amount * 100,
    status: "captured",
    currency: "INR",
  };
  const store = async (fn) => (fn ? fn(db) : db);
  const gateway = async (path) => {
    if (path === "orders/" + order_id + "/payments")
      return { items: [{ status: "failed" }, payment] };
    assert.equal(path, "payments/pay_1");
    return payment;
  };
  const check = (b, params = {}) =>
    checkPayment({ b, who, store, gateway, key: "example", ...params });
  return { payment, check, db, store };
}
test("a lost checkout callback recovers one token, including a late callback and webhook", async () => {
  const { db, check, payment } = scenario();
  const { receipt } = await check(recovered);
  assert.equal(receipt.token, 1);
  assert.equal((await check(confirmed)).receipt.id, receipt.id);
  assert.equal(settle(db, order_id, payment).id, receipt.id);
  assert.equal(db.orders.length, 1);
  await assert.rejects(check(recovered, { who: { id: "u4" } }));
  await assert.rejects(
    check({ ...confirmed, razorpay_signature: sign("bad") }),
  );
});
test("captured webhook validates raw bytes, and retrying a pass reuses it", async () => {
  const { db, check, payment } = scenario(true);
  const raw = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: payment } },
  });
  assert.throws(() => webhook(raw + " ", sign(raw), "example"));
  const pass = settle(db, order_id, webhook(raw, sign(raw), "example"));
  const { receipt } = await check(recovered, {
    gateway: () => assert.fail("unnecessary gateway lookup"),
  });
  assert.equal(receipt.id, pass.id);
  assert.equal(db.passes.length, 1);
});
test("pending and failed payments are never fulfilled", async () => {
  const { db, check, payment } = scenario();
  payment.status = "authorized";
  assert.equal((await check(recovered)).state, "pending");
  assert.equal((await check(confirmed)).state, "pending");
  payment.status = "failed";
  assert.equal((await check(recovered)).state, "unpaid");
  payment.status = "captured";
  payment.currency = "USD";
  await assert.rejects(check(confirmed));
  assert.equal(db.orders.length, 0);
});
test("the dummy gateway pays through the same signature checks", async () => {
  const { db, store } = scenario();
  const run = (b) =>
    checkPayment({
      b,
      who,
      store,
      gateway: demoGateway(db),
      key: DUMMY_SECRET,
    });
  assert.equal((await run(recovered)).state, "unpaid");
  const proof = demoCapture(db.intents[0]);
  await assert.rejects(
    run({ ...proof, action: "verify", razorpay_signature: "0".repeat(64) }),
  );
  const { receipt } = await run({ ...proof, action: "verify" });
  assert.equal(receipt.method, "Online");
  assert.equal(db.orders.length, 1);
});
test("WhatsApp stays simulated without real keys and live mode", async () => {
  const messages = [{ to: "9000000001", text: "Hi" }];
  const never = () => assert.fail("must not call out");
  for (const env of [
    {},
    { WHATSAPP_TOKEN: "dummy_token", WHATSAPP_PHONE_ID: "dummy" },
    { WHATSAPP_TOKEN: "real", WHATSAPP_PHONE_ID: "123" },
  ])
    assert.equal(
      (await sendWhatsApp(messages, env, never))[0].status,
      "Simulated",
    );
  let call;
  const [sent] = await sendWhatsApp(
    messages,
    { STALL_MODE: "live", WHATSAPP_TOKEN: "real", WHATSAPP_PHONE_ID: "123" },
    async (url, options) => {
      call = { url, body: JSON.parse(options.body) };
      return { ok: true };
    },
  );
  assert.equal(sent.status, "Sent");
  assert.equal(call.body.to, "919000000001");
  assert.ok(isDummy("rzp_test_dummy"));
});
test("Google staff access needs a verified identity on the allowlist", () => {
  const env = { ADMIN_EMAILS: "owner@gmail.com , manager@company.in" };
  const profile = {
    email: "owner@gmail.com",
    sub: "google1",
    email_verified: true,
  };
  assert.ok(identity(profile, true, env));
  assert.equal(
    identity({ ...profile, email_verified: false }, true, env),
    null,
  );
  assert.equal(identity(profile, true, {}), null);
  assert.equal(
    identity({ ...profile, email: "manager@company.in" }, true, env),
    null,
  );
  assert.ok(
    identity(
      { ...profile, email: "manager@company.in", hd: "company.in" },
      true,
      env,
    ),
  );
  assert.ok(identity(profile, false, {}));
});
test("incomplete, dummy and public HTTP setups fail the live check", () => {
  const env = {
    STALL_MODE: "live",
    MONGODB_URI: "mongodb+srv://mock",
    SESSION_SECRET: "x".repeat(36),
    GOOGLE_CLIENT_ID: "g",
    ADMIN_EMAILS: "admin@gmail.com",
    RAZORPAY_KEY_ID: "rzp_test_x",
    RAZORPAY_KEY_SECRET: "key",
    RAZORPAY_WEBHOOK_SECRET: "hook",
    WHATSAPP_TOKEN: "token",
    WHATSAPP_PHONE_ID: "123",
    APP_ORIGIN: "https://stall.test/",
  };
  assert.deepEqual(configIssues(env), []);
  assert.ok(
    configIssues({ ...env, WHATSAPP_TOKEN: "dummy_whatsapp_token" }).length,
  );
  assert.ok(configIssues({ ...env, ADMIN_EMAILS: "owner@example.com" }).length);
  for (const field of Object.keys(env))
    assert.ok(configIssues({ ...env, [field]: "" }).length, field);
  assert.ok(configIssues({ ...env, APP_ORIGIN: "http://stall.test" }).length);
  assert.ok(configIssues({ ...env, RAZORPAY_KEY_ID: "rzp_test_dummy" }).length);
});
