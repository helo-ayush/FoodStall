import { NextResponse } from "next/server.js";
import { SignJWT, jwtVerify, createRemoteJWKSet } from "jose";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { allowedAdmin, identity, isDummy } from "../../../lib/config.mjs";
import {
  razor,
  checkPayment,
  webhook,
  demoGateway,
  demoCapture,
  demoId,
  DUMMY_SECRET,
} from "../../../lib/payments.mjs";
import { sendWhatsApp, whatsappLive } from "../../../lib/whatsapp.mjs";
import {
  store,
  secret,
  demo,
  hosted,
  checkHost,
  imageStore,
} from "../../../lib/store.mjs";
import { progress } from "../../../lib/model.mjs";
import {
  storeState,
  queueInfo,
  isSoldOut,
  stockLeft,
  offerRunning,
  offerStats,
  businessDay,
  kitchenOrders,
  withHolds,
  punchCard,
  HOLD,
} from "../../../lib/pricing.mjs";
import {
  ensure,
  manage,
  cancel,
  quote,
  fulfill,
  settle,
  findOffer,
  paymentProblem,
  setContact,
} from "../../../lib/actions.mjs";

export const dynamic = "force-dynamic";
const env = process.env;
const google = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const respond = (data, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const key = () => new TextEncoder().encode(secret);

// The local preview can use customer and staff views in adjacent tabs.
// The cookie still has to contain a valid, signed role for every admin request.
function sessionName(req) {
  return req.nextUrl.searchParams.has("admin") ? "stall-admin" : "stall";
}
async function actor(req) {
  try {
    const { payload } = await jwtVerify(
      req.cookies.get(sessionName(req))?.value,
      key(),
      { algorithms: ["HS256"] },
    );
    const staff = sessionName(req) === "stall-admin";
    if (staff && (!payload.admin || (!demo && !allowedAdmin(payload.email))))
      return null;
    return {
      id: payload.sub,
      admin: staff && !!payload.admin,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}
// A hosted demo can run as several copies, each starting from the sample data,
// so the copy that answers may not have met a signed-in visitor yet.
async function remember(who) {
  if (!hosted || !who?.email || who.admin) return;
  const known = (db) => db.users.some((u) => u.id === who.id);
  if (known(await store(null, {}))) return;
  await store((db) => {
    if (!known(db))
      db.users.push({
        id: who.id,
        name: who.name || who.email,
        email: who.email,
        phone: "",
        optIn: false,
        onboarded: true,
      });
  });
}
async function sign(req, user, admin) {
  const out = respond({ ok: true, admin, onboarded: !!user?.onboarded });
  const jwt = user
    ? await new SignJWT({ admin, email: user.email, name: user.name })
        .setSubject(user.id)
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("7d")
        .sign(key())
    : "";
  out.cookies.set(sessionName(req), jwt, {
    httpOnly: true,
    secure: demo
      ? req.headers.get("x-forwarded-proto") === "https"
      : env.APP_ORIGIN?.startsWith("https://"),
    sameSite: "lax",
    maxAge: user ? 604800 : 0,
    path: "/",
  });
  return out;
}
function fail(e) {
  if (e.cause === "user") return respond({ error: e.message }, 400);
  console.error("Stall API", e.name, e.code || "", demo ? e.stack : "");
  return respond(
    { error: "Unable to finish this request. Please try again." },
    500,
  );
}

/* ---------- What each side is allowed to see ---------- */
const sorted = (list) =>
  [...list].sort((a, b) => (a.sort ?? 1e9) - (b.sort ?? 1e9));
const mask = (v) => (v ? v.slice(0, 10) + "••••" : "not set");
function publicSettings(s) {
  const { upi, payee, sound, notifyReady, ...rest } = s;
  return rest;
}
function providers() {
  return {
    demo,
    google: {
      dummy: demo || isDummy(env.GOOGLE_CLIENT_ID),
      id: mask(env.GOOGLE_CLIENT_ID),
    },
    razorpay: {
      dummy: demo || isDummy(env.RAZORPAY_KEY_ID),
      id: mask(env.RAZORPAY_KEY_ID),
    },
    whatsapp: { dummy: !whatsappLive(env), id: mask(env.WHATSAPP_PHONE_ID) },
  };
}

export async function GET(req) {
  try {
    ensure(
      checkHost(req),
      "Configure live keys or open the demo on localhost.",
    );
    if (req.nextUrl.searchParams.has("board")) {
      const db = await store(null, {});
      const open = kitchenOrders(db.orders, businessDay(db.settings));
      const tokens = (status) =>
        open
          .filter((o) => o.status === status)
          .sort((a, b) => a.token - b.token)
          .map((o) => o.token);
      return respond({
        name: db.settings.name,
        hindi: db.settings.hindi,
        logo: db.settings.logo,
        sound: db.settings.sound,
        state: storeState(db.settings, db.closed),
        preparing: tokens("Preparing"),
        waiting: tokens("New"),
        ready: tokens("Ready"),
      });
    }
    const who = await actor(req);
    await remember(who);
    const admin = !!who?.admin && req.nextUrl.searchParams.has("admin"),
      db = await store(null, { admin, user: who?.id, holds: true });
    const today = businessDay(db.settings);
    const details = (u) => ({ ...u, ...progress(db, u.id, today) });
    const me = db.users.find((u) => u.id === who?.id);
    const todays = kitchenOrders(db.orders, today);
    const held = withHolds(db, { date: today, customer: who?.id });
    const products = sorted(db.products).map((p) => ({
      ...p,
      soldOut: isSoldOut(p, held, today, db.groups),
      left: stockLeft(p, held, today),
    }));
    const base = {
      date: today,
      demo,
      clientId: demo ? "" : env.GOOGLE_CLIENT_ID,
      closed: db.closed.includes(today),
      state: storeState(db.settings, db.closed),
      queue: {
        ...queueInfo(todays, db.settings),
        ready: todays.filter((o) => o.status === "Ready").map((o) => o.token),
      },
      rules: db.rules,
      groups: db.groups,
    };
    const newest = (a, b) => (b.created || 0) - (a.created || 0);
    const offerIds = new Set(db.offers.map((o) => o.id));
    const retired = (o) =>
      o.coupon?.id && !offerIds.has(o.coupon.id)
        ? { ...o, coupon: { ...o.coupon, retired: true } }
        : o;
    if (admin)
      return respond({
        ...base,
        me: { id: who.id, admin: true, name: "Stall Manager" },
        settings: db.settings,
        products,
        users: db.users.map(details),
        offers: db.offers.map((o) => ({
          ...o,
          uses: offerStats(db.orders, o).uses,
        })),
        plans: db.plans,
        orders: [...db.orders].sort(newest).map(retired),
        passes: [...db.passes].sort(newest),
        broadcasts: [...db.broadcasts].sort(newest).slice(0, 50),
        messages: [...db.messages].sort(newest).slice(0, 120),
        providers: providers(),
      });
    return respond({
      ...base,
      me: me ? { ...details(me), admin: false } : null,
      settings: publicSettings(db.settings),
      products: products.filter((p) => !p.archived),
      offers: db.offers
        .filter((o) => o.public && offerRunning(o, today))
        .map((o) => ({ ...o, ...offerStats(held, o, me?.id) })),
      plans: db.plans.filter((p) => p.active),
      orders: me
        ? db.orders
            .filter((o) => o.customer === me.id)
            .sort(newest)
            .slice(0, 40)
            // Their own wait: the tickets ahead of this one, and itself.
            .map((o) =>
              ["New", "Preparing"].includes(o.status)
                ? {
                    ...o,
                    wait: queueInfo(todays, db.settings, o.created).minutes,
                  }
                : o,
            )
        : [],
      passes: me
        ? db.passes
            .filter((o) => o.customer === me.id)
            .sort(newest)
            .map((p) => punchCard(db.settings.hours, p))
        : [],
    });
  } catch (e) {
    return fail(e);
  }
}

/* ---------- Actions ---------- */
function attemptKey(who, attempt) {
  ensure(typeof attempt === "string" && /^[a-f0-9-]{36}$/.test(attempt));
  return who.id + "-" + attempt;
}
const prior = (db, attempt) =>
  [...db.orders, ...db.passes].find((v) => v.attempt === attempt);
const sameTotal = (q, amount) =>
  ensure(
    q.amount === amount,
    "Prices have changed. Please review the new total.",
  );

const paymentReply = (intent) => ({
  order: intent.order,
  key: demo ? "rzp_test_dummy" : env.RAZORPAY_KEY_ID,
  simulated: demo,
  expires: intent.quote.created + HOLD,
});

async function placeOrder(who, b) {
  const counter = b.action === "counter";
  ensure(!counter || who.admin);
  ensure(counter || !who.admin);
  const payLater = counter ? b.method === "Later" : b.pay === "counter";
  if (counter || payLater) {
    const receipt = await store((db) => {
      ensure(
        !counter || ["UPI", "Cash", "Card", "Later"].includes(b.method),
        "Select the payment method.",
      );
      const attempt = attemptKey(who, b.attempt);
      const done = prior(db, attempt);
      if (done) return done;
      if (!counter) {
        ensure(!b.plan, "Passes are paid for online.");
        ensure(
          db.settings.payments.counter,
          "Please pay online to place this order.",
        );
      }
      ensure(!b.plan || !payLater, "A pass is paid for when it is sold.");
      const q = quote(db, b, who);
      q.attempt = attempt;
      sameTotal(q, b.amount);
      const most = db.settings.unpaidOrders;
      ensure(
        counter ||
          !most ||
          !q.amount ||
          db.orders.filter(
            (o) =>
              o.customer === who.id &&
              o.date === q.date &&
              !o.paid &&
              o.status !== "Cancelled",
          ).length < most,
        "You have " +
          most +
          " unpaid orders already. Pay for one at the counter, or pay online.",
      );
      return fulfill(db, q, payLater ? "Counter" : b.method, "", !payLater);
    });
    return respond({ receipt });
  }
  const attempt = attemptKey(who, b.attempt);
  // One transaction answers a repeated tap, or prices a new basket. A basket
  // with nothing to pay is finished inside it, so it cannot be claimed twice.
  const begin = (db) => {
    const done = prior(db, attempt);
    if (done) return { reply: { receipt: done } };
    ensure(
      db.settings.payments.online,
      b.plan
        ? "Passes can't be bought online right now. Please ask at the counter."
        : "Online payment is off. Choose pay at the counter.",
    );
    const open = db.intents.find(
      (i) => i.quote.attempt === attempt && Date.now() < i.quote.created + HOLD,
    );
    if (open) {
      sameTotal(open.quote, b.amount);
      const problem = paymentProblem(db, open.quote);
      ensure(!problem, problem);
      return { reply: paymentReply(open) };
    }
    const q = quote(db, b, who);
    q.attempt = attempt;
    sameTotal(q, b.amount);
    if (q.amount < 1) return { reply: { receipt: fulfill(db, q, "Coupon") } };
    return { q };
  };
  const first = await store(begin);
  if (first.reply) return respond(first.reply);
  const paise = Math.round(first.q.amount * 100);
  const order = demo
    ? { id: demoId("order"), amount: paise, currency: "INR" }
    : await razor("orders", {
        amount: paise,
        currency: "INR",
        receipt: first.q.id,
      });
  ensure(
    /^order_[A-Za-z0-9]+$/.test(order.id) &&
      order.currency === "INR" &&
      order.amount === paise,
    "Payment order could not be created.",
  );
  // Priced again while saving, so a plate taken meanwhile is not held twice.
  return respond(
    await store((db) => {
      const again = begin(db);
      if (again.reply) return again.reply;
      const intent = {
        id: order.id,
        order,
        quote: { ...again.q, id: first.q.id },
      };
      db.intents.push(intent);
      return paymentReply(intent);
    }),
  );
}

async function profileFor(req, b) {
  const staff = sessionName(req) === "stall-admin";
  if (!demo) {
    ensure(typeof b.credential === "string", "Use Google to sign in.");
    const result = await jwtVerify(b.credential, google, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env.GOOGLE_CLIENT_ID,
      algorithms: ["RS256"],
    }).catch(() => null);
    ensure(result, "Google sign-in could not be verified. Try again.");
    const profile = identity(result.payload, staff);
    ensure(
      profile,
      staff
        ? "Use an approved Gmail or Google Workspace staff account."
        : "Use a verified Google email address.",
    );
    return { profile, admin: staff };
  }
  // Demo sign-in stands in for Google. It only answers on this computer.
  if (staff && b.role === "admin")
    return {
      profile: {
        id: "admin",
        name: "Stall Manager",
        email: "admin@example.com",
      },
      admin: true,
    };
  const account = b.account || {
    name: "Aarav Kumar",
    email: "aarav@example.com",
  };
  const email = String(account.email || "")
    .trim()
    .toLowerCase();
  const name = String(account.name || "").trim();
  ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Enter a valid email.");
  ensure(name && name.length <= 60, "Enter your name.");
  const db = await store(null, { admin: true });
  const known = db.users.find((u) => u.email === email);
  const id =
    known?.id ||
    "g-" + createHash("sha256").update(email).digest("hex").slice(0, 20);
  return { profile: { id, name: known?.name || name, email }, admin: false };
}

export async function POST(req) {
  try {
    ensure(checkHost(req));
    if (!demo && req.headers.has("x-razorpay-signature")) {
      const raw = await req.text();
      const payment = webhook(raw, req.headers.get("x-razorpay-signature"));
      if (payment) await store((db) => settle(db, payment.order_id, payment));
      return respond({ ok: true });
    }
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    ensure(
      demo
        ? origin === "http://" + host || origin === "https://" + host
        : origin === new URL(env.APP_ORIGIN).origin,
      "Unexpected origin.",
    );
    const who = await actor(req);
    await remember(who);
    if (req.headers.get("content-type")?.startsWith("image/")) {
      ensure(who?.admin, "Admin access required.");
      const source = Buffer.from(await req.arrayBuffer());
      ensure(source.length <= 4000000, "Choose an image under 4 MB.");
      // Phone cameras reach 50 megapixels. The copy kept is 1000 px.
      const img = sharp(source, { limitInputPixels: 100000000 });
      const unreadable = () =>
        ensure(
          false,
          "That photo could not be read. Choose a smaller PNG, JPEG or WebP.",
        );
      const { format } = await img.metadata().catch(unreadable);
      ensure(
        ["png", "jpeg", "webp"].includes(format),
        "Choose a PNG, JPEG or WebP image.",
      );
      const data = await img
        .rotate()
        .resize(1000, 1000, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 88 })
        .toBuffer()
        .catch(unreadable);
      const id = randomUUID();
      await imageStore(id, data);
      return respond({ url: "/api/image/" + id });
    }
    const b = await req.json().catch(() => null);
    ensure(b && typeof b.action === "string");
    if (b.action === "logout") return sign(req, null, false);
    if (b.action === "login") {
      const { profile, admin } = await profileFor(req, b);
      if (!admin)
        await store((db) => {
          const existing = db.users.find((u) => u.id === profile.id);
          if (existing) {
            Object.assign(existing, profile);
            profile.onboarded = existing.onboarded;
          } else db.users.push({ ...profile, phone: "", optIn: false });
        });
      return sign(req, profile, admin);
    }
    if (b.action === "coupon") {
      const db = await store(null, { user: who?.id, holds: true });
      const today = businessDay(db.settings);
      const offer = findOffer(db, b.code);
      ensure(offer && offerRunning(offer, today), "That code isn’t valid.");
      const held = withHolds(db, { date: today, customer: who?.id });
      return respond({
        offer: { ...offer, ...offerStats(held, offer, who?.id) },
      });
    }
    ensure(who, "Please sign in again.");
    if (b.action === "profile") {
      ensure(!who.admin);
      ensure(
        !b.phone ||
          (typeof b.phone === "string" && /^[6-9]\d{9}$/.test(b.phone)),
        "Enter a 10-digit Indian mobile number or leave it blank.",
      );
      await store((db) => {
        const user = db.users.find((u) => u.id === who.id);
        setContact(user, b.phone || "", !!(b.phone && b.optIn));
        user.onboarded = true;
      });
      return respond({ ok: true });
    }
    if (b.action === "checkout" || b.action === "counter")
      return await placeOrder(who, b);
    if (["simulate", "recover", "verify"].includes(b.action)) {
      ensure(
        !who.admin &&
          typeof b.razorpay_order_id === "string" &&
          /^order_[A-Za-z0-9]+$/.test(b.razorpay_order_id),
      );
      if (b.action === "simulate") {
        ensure(demo, "Simulated payments only exist in the demo.");
        return respond(
          await store((db) => {
            const intent = db.intents.find(
              (i) =>
                i.id === b.razorpay_order_id && i.quote.customer === who.id,
            );
            ensure(intent, "Unknown payment for this account.");
            return demoCapture(intent);
          }),
        );
      }
      if (!demo) return respond(await checkPayment({ store, b, who }));
      const data = await store(null, {
        user: who.id,
        intent: b.razorpay_order_id,
      });
      if (
        b.action === "recover" &&
        !data.intents.some((i) => i.id === b.razorpay_order_id)
      )
        return respond({ state: "unpaid" });
      return respond(
        await checkPayment({
          store,
          b,
          who,
          gateway: demoGateway(data),
          key: DUMMY_SECRET,
        }),
      );
    }
    if (b.action === "cancel" && !who.admin) {
      await store((db) =>
        cancel(db, b.id, { customer: who.id, reason: "Cancelled online" }),
      );
      return respond({ ok: true });
    }
    ensure(who.admin, "Admin access required.");
    const outbox = await store((db) => manage(db, b));
    let sent = [];
    if (outbox.length) {
      sent = await sendWhatsApp(outbox);
      await store((db) => {
        db.messages.unshift(...sent);
        const batch = sent[0]?.batch;
        const record = db.broadcasts.find((x) => x.id === batch);
        if (record) {
          record.failed = sent.filter((m) => m.status === "Failed").length;
          record.sent = sent.length - record.failed;
        }
      });
    }
    return respond({ ok: true, messages: sent.length });
  } catch (e) {
    return fail(e);
  }
}
