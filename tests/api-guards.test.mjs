import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server.js";
import sharp from "sharp";

test("the API holds stock while people pay and stops repeats and floods", async (t) => {
  const root = process.cwd(),
    dir = await mkdtemp(join(tmpdir(), "routine-guard-"));
  process.chdir(dir);
  t.after(async () => {
    process.chdir(root);
    await rm(dir, { recursive: true, force: true });
  });
  process.env.STALL_MODE = "demo";
  const { GET, POST } = await import("../app/api/stall/route.js");
  const origin = "http://127.0.0.1:3000";
  const req = (cookie, b, staff, type) =>
    new NextRequest(origin + "/api/stall" + (staff ? "?admin=1" : ""), {
      method: b ? "POST" : "GET",
      headers: {
        origin,
        cookie,
        host: "127.0.0.1:3000",
        "Content-Type": type || "application/json",
      },
      body: b ? (Buffer.isBuffer(b) ? b : JSON.stringify(b)) : undefined,
    });
  const person = async (name, staff = false) => {
    const account = { name, email: name.toLowerCase() + "@test.in" };
    const login = await POST(
      req(
        "",
        { action: "login", role: staff ? "admin" : "customer", account },
        staff,
      ),
    );
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const post = async (b, type) => {
      const res = await POST(req(cookie, b, staff, type));
      return { status: res.status, ...(await res.json()) };
    };
    return {
      post,
      view: async () => (await GET(req(cookie, null, staff))).json(),
      // Fails the test with the server's own message.
      ok: async (b) => {
        const out = await post(b);
        assert.equal(out.status, 200, out.error);
        return out;
      },
    };
  };
  const pay = async (who, started) => {
    const { status, ...proof } = await who.ok({
      action: "simulate",
      razorpay_order_id: started.order.id,
    });
    return (await who.ok({ ...proof, action: "verify" })).receipt;
  };
  const buy = (items, amount, extra) => ({
    action: "checkout",
    type: "eat",
    pay: "online",
    items,
    amount,
    attempt: randomUUID(),
    ...extra,
  });
  const chai = (n = 1) => [{ id: "chai", qty: n, options: ["sugar-reg"] }];
  const brownie = [{ id: "brownie", qty: 1, options: [] }];

  const boss = await person("Boss", true);
  const [asha, bela, chetan, dev, esha] = await Promise.all(
    ["Asha", "Bela", "Chetan", "Dev", "Esha"].map((name) => person(name)),
  );
  const offer = (code, more) =>
    boss.ok({
      action: "offer",
      code,
      title: code,
      kind: "flat",
      value: 25,
      active: true,
      public: true,
      ...more,
    });

  // A double tap gets one payment order, and afterwards the receipt.
  const basket = buy(chai(), 20);
  assert.equal(
    (await asha.post({ ...basket, attempt: undefined })).status,
    400,
  );
  const [one, two] = await Promise.all([asha.ok(basket), asha.ok(basket)]);
  assert.equal(one.order.id, two.order.id);
  assert.ok(one.expires > Date.now());
  assert.equal(
    (await asha.post({ ...basket, items: chai(2), amount: 40 })).status,
    400,
  );
  const receipt = await pay(asha, one);
  assert.equal((await asha.ok(basket)).receipt.id, receipt.id);
  assert.equal((await asha.view()).orders.length, 1);

  // The last plate cannot be paid for twice.
  const stock = (await boss.view()).products.find((p) => p.id === "brownie");
  await boss.ok({
    action: "stock",
    id: "brownie",
    stock: stock.stock - stock.left + 1,
  });
  const held = await asha.ok(buy(brownie, 99));
  assert.match((await bela.post(buy(brownie, 99))).error, /sold out/);
  const menu = (await bela.view()).products.find((p) => p.id === "brownie");
  assert.deepEqual([menu.left, menu.soldOut], [0, true]);
  assert.equal((await pay(asha, held)).status, "New");

  // Closing while a payment is open refunds it instead of issuing food.
  const waiting = await bela.ok(buy(chai(), 20));
  for (const p of (await boss.view()).passes)
    if (p.collected.includes((await boss.view()).date))
      await boss.ok({ action: "collect", id: p.id, checked: false });
  await boss.ok({ action: "close" });
  const refused = await pay(bela, waiting);
  assert.deepEqual([refused.status, refused.refund], ["Cancelled", "due"]);
  await boss.ok({ action: "reopen" });

  // A coupon that covers the bill is claimed once however often it is sent.
  await offer("FREECHAI", { limit: 1, once: true });
  const free = buy(chai(), 0, { code: "FREECHAI" });
  const taps = await Promise.all([1, 2, 3].map(() => chetan.ok(free)));
  assert.equal(new Set(taps.map((r) => r.receipt.id)).size, 1);
  const others = await Promise.all(
    [dev, esha].map((who) => who.post(buy(chai(), 0, { code: "FREECHAI" }))),
  );
  assert.ok(others.every((r) => /fully claimed/.test(r.error)));

  // Unpaid phone orders are limited in number and size.
  const later = (items, amount, more) =>
    buy(items, amount, { pay: "counter", ...more });
  await dev.ok(later(chai(), 20));
  await dev.ok(later(chai(), 20));
  assert.match((await dev.post(later(chai(), 20))).error, /unpaid orders/);
  assert.match((await esha.post(later(chai(21), 420))).error, /up to 20/);
  await offer("GIFT");
  const gift = await dev.ok(later(chai(), 0, { code: "GIFT" }));
  assert.deepEqual([gift.receipt.paid, gift.receipt.method], [true, "Coupon"]);
  await boss.ok({ action: "status", id: gift.receipt.id, status: "Completed" });

  // With online payment off, passes are sold at the counter only.
  const { settings } = await boss.view();
  await boss.ok({
    action: "settings",
    section: "payments",
    values: { ...settings, payments: { online: false, counter: true } },
  });
  const plan = { plan: "m-bowl", amount: 3999, attempt: randomUUID() };
  assert.match(
    (await esha.post({ action: "checkout", ...plan })).error,
    /Passes can't be bought online/,
  );
  const sale = { action: "counter", ...plan, customer: "u4" };
  assert.equal((await boss.post({ ...sale, method: "Later" })).status, 400);
  assert.equal((await boss.ok({ ...sale, method: "Cash" })).receipt.paid, true);

  // Large phone photos are accepted and unreadable files explain themselves.
  const photo = await sharp({
    create: { width: 8000, height: 6000, channels: 3, background: "red" },
  })
    .jpeg()
    .toBuffer();
  assert.ok((await boss.post(photo, "image/jpeg")).url);
  const junk = await boss.post(Buffer.from("not a picture"), "image/png");
  assert.equal(junk.status, 400);
  assert.match(junk.error, /could not be read/);
});
