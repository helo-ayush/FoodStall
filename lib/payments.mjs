import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ensure, settle } from "./actions.mjs";

// Used by the local demo only. A live stall signs with its own Razorpay secret.
export const DUMMY_SECRET = "dummy_razorpay_key_secret";
export const demoId = (prefix) =>
  prefix + "_demo" + randomBytes(7).toString("hex");

export async function razor(path, body) {
  const env = process.env;
  const response = await fetch("https://api.razorpay.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(
          env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET,
        ).toString("base64"),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  ensure(
    response.ok,
    "Razorpay is unavailable. Check your orders before retrying.",
  );
  return response.json();
}

// Answers the same two questions as Razorpay, from the demo's own records.
export function demoGateway(db) {
  return async (path) => {
    const [kind, id, list] = path.split("/");
    if (kind === "payments")
      return db.intents.find((i) => i.payment?.id === id)?.payment || {};
    const intent = db.intents.find((i) => i.id === decodeURIComponent(id));
    ensure(list === "payments" && intent, "Unknown payment.");
    return { items: intent.payment ? [intent.payment] : [] };
  };
}
export function demoCapture(intent) {
  intent.payment ??= {
    id: demoId("pay"),
    order_id: intent.id,
    amount: Math.round(intent.quote.amount * 100),
    currency: "INR",
    status: "captured",
    created_at: Math.floor(Date.now() / 1000),
  };
  return {
    razorpay_order_id: intent.id,
    razorpay_payment_id: intent.payment.id,
    razorpay_signature: createHmac("sha256", DUMMY_SECRET)
      .update(intent.id + "|" + intent.payment.id)
      .digest("hex"),
  };
}

export function signature(key, message, sig) {
  const h = createHmac("sha256", key).update(message).digest();
  ensure(
    typeof sig === "string" &&
      /^[0-9a-f]{64}$/i.test(sig) &&
      timingSafeEqual(h, Buffer.from(sig, "hex")),
    "Payment verification failed.",
  );
}
export function webhook(raw, sig, key = process.env.RAZORPAY_WEBHOOK_SECRET) {
  signature(key, raw, sig);
  const event = JSON.parse(raw);
  return event.event === "payment.captured"
    ? event.payload.payment.entity
    : null;
}
export async function checkPayment({
  store,
  who,
  b,
  gateway = razor,
  key = process.env.RAZORPAY_KEY_SECRET,
}) {
  const db = await store(null, { user: who.id, intent: b.razorpay_order_id });
  const intent = db.intents.find(
    (i) => i.id === b.razorpay_order_id && i.quote.customer === who.id,
  );
  ensure(intent, "Unknown payment for this account.");
  const id = intent.id;
  let payment;
  if (b.action === "verify") {
    const pid = b.razorpay_payment_id;
    ensure(typeof pid === "string" && /^pay_[a-zA-Z0-9]+$/.test(pid));
    signature(key, id + "|" + pid, b.razorpay_signature);
    payment = await gateway("payments/" + pid);
    ensure(payment.id === pid, "Payment does not match the receipt.");
  } else {
    const receipt = [...db.orders, ...db.passes].find(
      (o) => o.id === intent.quote.id && o.customer === who.id,
    );
    if (receipt) return { receipt };
    const list = await gateway(
      "orders/" + encodeURIComponent(id) + "/payments",
    );
    ensure(
      Array.isArray(list.items),
      "Could not check payment. Try again later.",
    );
    payment = list.items.find((p) => p.status === "captured");
    if (!payment)
      return {
        state: list.items.every((p) => p.status === "failed")
          ? "unpaid"
          : "pending",
      };
  }
  if (payment?.status === "authorized" || payment?.status === "created")
    return { state: "pending" };
  return { receipt: await store((data) => settle(data, id, payment, who.id)) };
}
