// What the shop and staff screens work out from the API's answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server.js";
import { day, shift } from "../lib/model.mjs";
import { offerStats, punchCard } from "../lib/pricing.mjs";

test("the pass card reaches the last day and the billing screen reuses a code", async (t) => {
  const root = process.cwd(),
    dir = await mkdtemp(join(tmpdir(), "routine-screen-"));
  process.chdir(dir);
  t.after(async () => {
    process.chdir(root);
    await rm(dir, { recursive: true, force: true });
  });
  process.env.STALL_MODE = "demo";
  const { GET, POST } = await import("../app/api/stall/route.js");
  const origin = "http://127.0.0.1:3000";
  const req = (cookie, b, staff) =>
    new NextRequest(origin + "/api/stall" + (staff ? "?admin=1" : ""), {
      method: b ? "POST" : "GET",
      headers: {
        origin,
        cookie,
        host: "127.0.0.1:3000",
        "Content-Type": "application/json",
      },
      body: b ? JSON.stringify(b) : undefined,
    });
  const person = async (staff) => {
    const login = await POST(
      req("", { action: "login", role: staff ? "admin" : "customer" }, staff),
    );
    const cookie = login.headers.get("set-cookie").split(";")[0];
    return {
      ok: async (b) => {
        const res = await POST(req(cookie, b, staff));
        const out = await res.json();
        assert.equal(res.status, 200, out.error);
        return out;
      },
      view: async () => (await GET(req(cookie, null, staff))).json(),
    };
  };
  const boss = await person(true),
    eater = await person(false);

  // One weekly off: the card gets a circle for every day of the pass.
  const off = new Date(shift(day(), 3)).getUTCDay();
  const { settings } = await boss.view();
  await boss.ok({
    action: "settings",
    section: "hours",
    values: {
      hours: settings.hours.map((h, i) => ({ ...h, off: i === off })),
    },
  });
  const started = await eater.ok({
    action: "checkout",
    plan: "m-bowl",
    amount: 3999,
    attempt: randomUUID(),
  });
  const proof = await eater.ok({
    action: "simulate",
    razorpay_order_id: started.order.id,
  });
  await eater.ok({ ...proof, action: "verify" });
  const [pass] = (await eater.view()).passes;
  // The arithmetic of the punch card.
  const circles = Array.from(
    { length: pass.duration + pass.credits.length },
    (_, i) => shift(pass.start, i),
  );
  assert.equal(circles.at(-1), pass.end);
  assert.deepEqual(
    pass.credits,
    circles.filter((d) => new Date(d).getUTCDay() === off),
  );
  // A pass sold by calendar days keeps its own number of circles.
  const old = { ...pass, end: shift(pass.start, 29), credits: [] };
  assert.deepEqual(punchCard(settings.hours, old).credits, []);

  // A code made again counts from zero on the billing screen too.
  const offer = {
    action: "offer",
    code: "DIWALI",
    title: "Festive",
    kind: "flat",
    value: 10,
    limit: 1,
    active: true,
  };
  await boss.ok(offer);
  await eater.ok({
    action: "checkout",
    type: "eat",
    pay: "counter",
    code: "DIWALI",
    items: [{ id: "chai", qty: 1, options: ["sugar-reg"] }],
    amount: 10,
    attempt: randomUUID(),
  });
  let view = await boss.view();
  const uses = () => offerStats(view.orders, "DIWALI").uses;
  assert.equal(uses(), 1);
  await boss.ok({
    action: "removeOffer",
    id: view.offers.find((o) => o.code === "DIWALI").id,
  });
  await boss.ok(offer);
  view = await boss.view();
  assert.equal(uses(), 0);
});
