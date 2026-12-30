import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server.js";
import sharp from "sharp";

test("the API covers sign-in, extras, dummy payment, counter, kitchen, WhatsApp and uploads", async (t) => {
  const root = process.cwd(),
    dir = await mkdtemp(join(tmpdir(), "routine-test-"));
  process.chdir(dir);
  t.after(async () => {
    process.chdir(root);
    await rm(dir, { recursive: true, force: true });
  });
  process.env.STALL_MODE = "demo";
  const { GET, POST } = await import("../app/api/stall/route.js");
  const { GET: image } = await import("../app/api/image/[id]/route.js");
  const origin = "http://127.0.0.1:3000",
    url = origin + "/api/stall";
  const req = (cookie = "", b, staff = false, source = origin) =>
    new NextRequest(url + (staff ? "?admin=1" : ""), {
      method: b ? "POST" : "GET",
      headers: {
        origin: source,
        cookie,
        host: "127.0.0.1:3000",
        "Content-Type": Buffer.isBuffer(b) ? "image/png" : "application/json",
      },
      body: b ? (Buffer.isBuffer(b) ? b : JSON.stringify(b)) : undefined,
    });
  const read = async (cookie, staff) =>
    (await GET(req(cookie, null, staff))).json();
  const anyone = await read();
  assert.equal(anyone.orders.length, 0);
  assert.equal(anyone.settings.upi, undefined, "UPI ID stays with staff");
  assert.ok(anyone.offers.every((o) => o.public));

  const login = async (staff, account) => {
    const res = await POST(
      req(
        "",
        { action: "login", role: staff ? "admin" : "customer", account },
        staff,
      ),
    );
    assert.ok(res.ok);
    return res.headers.get("set-cookie").split(";")[0];
  };
  const user = await login(false, { name: "Test Eater", email: "t@x.in" }),
    admin = await login(true);
  const call = async (b, staff = false) => {
    const r = await POST(req(staff ? admin : user, b, staff));
    const v = await r.json();
    assert.equal(r.ok, true, v.error);
    return v;
  };
  const refused = async (b, staff = false) =>
    assert.equal((await POST(req(staff ? admin : user, b, staff))).ok, false);
  assert.equal((await read(user, true)).users, undefined);
  await refused({ action: "close" });
  assert.equal(
    (
      await POST(
        req(admin, { action: "close" }, true, "https://elsewhere.test"),
      )
    ).ok,
    false,
  );
  await call({ action: "profile", phone: "9000000009", optIn: true });
  assert.equal((await read(user)).me.optIn, true);

  // Online payment through the dummy gateway.
  const basket = {
    action: "checkout",
    type: "take",
    pay: "online",
    items: [{ id: "chai", qty: 2, options: ["sugar-less", "chai-badi"] }],
    amount: 70,
    attempt: randomUUID(),
  };
  await refused({ ...basket, amount: 1 });
  const started = await call(basket);
  assert.ok(started.simulated);
  assert.equal((await read(user)).orders.length, 0, "not paid yet");
  const proof = await call({
    action: "simulate",
    razorpay_order_id: started.order.id,
  });
  const { receipt } = await call({ ...proof, action: "verify" });
  assert.equal(receipt.amount, 70);
  assert.equal(receipt.items[0].options.length, 2);

  // Pay at the counter, retried, then cancelled by the customer.
  const later = {
    ...basket,
    pay: "counter",
    type: "eat",
    amount: 60,
    attempt: randomUUID(),
  };
  const [{ receipt: a }, { receipt: again }] = await Promise.all([
    call(later),
    call(later),
  ]);
  assert.equal(a.id, again.id);
  assert.equal(a.paid, false);
  await call({ action: "cancel", id: a.id });

  const walkIn = await call(
    {
      action: "counter",
      type: "eat",
      method: "UPI",
      items: [{ id: "samosa", qty: 1, options: [] }],
      amount: 40,
      attempt: randomUUID(),
    },
    true,
  );
  assert.equal(walkIn.receipt.token, a.token + 1);
  const ready = await call(
    { action: "status", id: receipt.id, status: "Ready" },
    true,
  );
  assert.equal(ready.messages, 1);
  const board = await (
    await GET(
      new NextRequest(url + "?board=1", {
        headers: { host: "127.0.0.1:3000" },
      }),
    )
  ).json();
  assert.ok(board.ready.includes(receipt.token));
  assert.ok(!JSON.stringify(board).includes("Test Eater"));
  await call(
    { action: "broadcast", audience: "all", message: "Hi {name}" },
    true,
  );
  const staffView = await read(admin, true);
  assert.equal(staffView.messages[0].status, "Simulated");

  const pass = await call({
    action: "checkout",
    plan: "m-bowl",
    amount: 3999,
    attempt: randomUUID(),
  });
  const paid = await call({
    action: "simulate",
    razorpay_order_id: pass.order.id,
  });
  assert.equal(
    (await call({ ...paid, action: "verify" })).receipt.duration,
    30,
  );

  const file = await sharp({
    create: { width: 10, height: 12, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  assert.equal((await POST(req(user, file))).ok, false);
  const upload = await call(file, true);
  await call(
    {
      action: "settings",
      section: "stall",
      values: { ...staffView.settings, logo: upload.url },
    },
    true,
  );
  const img = await image(req(), {
    params: { id: upload.url.split("/").pop() },
  });
  assert.equal(img.headers.get("Content-Type"), "image/webp");
  assert.equal((await read()).settings.logo, upload.url);
  const logout = await POST(req(admin, { action: "logout" }, true));
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/i);
});
