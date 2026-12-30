import { test } from "node:test";
import assert from "node:assert/strict";
import { day, shift, progress } from "../lib/model.mjs";
import { seed } from "../lib/seed.mjs";
import {
  bill,
  packingCharge,
  selectionProblem,
  storeState,
  stockLeft,
  isSoldOut,
} from "../lib/pricing.mjs";
import { quote, fulfill, manage, settle, cancel } from "../lib/actions.mjs";

const actor = { id: "guest" },
  boss = { id: "admin", admin: true };
// A full menu with no trading history.
function fresh() {
  const db = seed();
  db.orders = [];
  db.passes = [];
  return db;
}
const chai = { id: "chai", qty: 2, options: ["sugar-reg", "chai-adrak"] };
const order = (db, b = {}, who = actor) =>
  quote(db, { action: "checkout", type: "eat", items: [chai], ...b }, who);

test("IST changes at 18:30 UTC", () => {
  assert.equal(day(Date.parse("2026-12-31T18:30Z")), "2027-01-01");
  assert.equal(day(Date.parse("2026-12-31T18:29Z")), "2026-12-31");
});

test("the menu is vegetarian only", () => {
  const text = JSON.stringify(seed()).toLowerCase();
  for (const word of ["chicken", "egg ", "mutton", "fish", '"veg":'])
    assert.ok(!text.includes(word), word);
});

test("extras are priced on the server and a browser price is ignored", () => {
  const db = fresh();
  const q = order(db, { items: [{ ...chai, price: 1, unit: 1 }] });
  assert.equal(q.items[0].unit, 25);
  assert.equal(q.amount, 50);
  assert.equal(q.packing, 0);
  assert.deepEqual(
    q.items[0].options.map((o) => o.name),
    ["Regular", "Adrak (ginger)"],
  );
});

test("required, single, maximum, unknown and sold-out choices are refused", () => {
  const db = fresh(),
    product = db.products.find((p) => p.id === "chai");
  const check = (ids) => selectionProblem(product, db.groups, ids);
  assert.equal(check(["sugar-reg"]), null);
  assert.match(check([]), /Choose sugar/);
  assert.match(check(["sugar-reg", "sugar-less"]), /only one/);
  assert.match(check(["sugar-reg", "x-cheese"]), /no longer offered/);
  const samosa = db.products.find((p) => p.id === "samosa");
  assert.match(
    selectionProblem(samosa, db.groups, [
      "chut-mint",
      "chut-imli",
      "chut-garlic",
      "chut-more",
    ]),
    /up to 3/,
  );
  manage(db, {
    action: "option",
    group: "chai-extra",
    id: "chai-adrak",
    available: false,
  });
  assert.match(check(["sugar-reg", "chai-adrak"]), /sold out/);
  assert.throws(() => order(db), /sold out/);
});

test("each packing rule charges the way the admin set it", () => {
  const db = fresh(),
    s = db.settings,
    dish = (mode, amount) => ({ packing: { mode, amount } });
  assert.equal(packingCharge(dish("default", 0), 100, 3, s), 15);
  assert.equal(packingCharge(dish("free", 0), 100, 3, s), 0);
  assert.equal(packingCharge(dish("unit", 7), 100, 3, s), 21);
  assert.equal(packingCharge(dish("line", 7), 100, 3, s), 7);
  assert.equal(packingCharge(dish("percent", 10), 100, 3, s), 30);
  // Once per dish even when the same dish is on two lines with different extras.
  const b = bill(
    db,
    [
      { id: "samosa", qty: 1, options: [] },
      { id: "samosa", qty: 2, options: ["top-dahi"] },
    ],
    { type: "take" },
  );
  assert.equal(b.packing, 5);
  s.bagFee = 3;
  const take = order(db, { type: "take" });
  assert.equal(take.packing, 10);
  assert.equal(take.bagFee, 3);
  assert.equal(take.amount, 63);
  s.packingCap = 4;
  assert.equal(order(db, { type: "take" }).packing, 4);
  assert.throws(
    () =>
      order(db, {
        type: "take",
        items: [{ id: "sundae", qty: 1, options: [] }],
      }),
    /eating here/,
  );
});

test("coupons respect their rules and do not stack unless allowed", () => {
  const db = fresh();
  const items = [{ id: "roll", qty: 2, options: ["spice-med"] }];
  assert.equal(order(db, { items, code: "welcome20" }).amount, 278 - 55.6 - 0.4);
  assert.throws(() => order(db, { code: "WELCOME20" }), /Add ₹50 more/);
  assert.throws(() => order(db, { code: "NOPE" }), /isn’t valid/);
  fulfill(db, order(db, { items, code: "WELCOME20" }), "Online");
  assert.throws(
    () => order(db, { items, code: "WELCOME20" }),
    /first orders only/,
  );
});

test("daily stock counts down, blocks overselling and returns after a cancel", () => {
  const db = fresh(),
    bowl = db.products.find((p) => p.id === "bowl");
  bowl.stock = 3;
  const items = [{ id: "bowl", qty: 2, options: ["base-jeera", "spice-med"] }];
  const first = fulfill(db, order(db, { items }), "Online");
  assert.equal(stockLeft(bowl, db.orders), 1);
  assert.throws(() => order(db, { items }), /Only 1/);
  cancel(db, first.id, { customer: actor.id });
  assert.equal(stockLeft(bowl, db.orders), 3);
  assert.equal(first.refund, "due");
  manage(db, { action: "soldout", id: "bowl", soldOut: true });
  assert.ok(isSoldOut(bowl, db.orders));
  assert.ok(!isSoldOut(bowl, db.orders, shift(day(), 1)), "back tomorrow");
});

test("hours, pausing and closing stop online orders but not the counter", () => {
  const db = fresh(),
    at = (hm) => Date.parse("2026-12-30T" + hm + ":00+05:30");
  db.settings.hours = db.settings.hours.map(() => ({
    open: "09:00",
    close: "21:00",
    off: false,
  }));
  assert.equal(storeState(db.settings, [], at("08:00")).opens, "09:00");
  assert.equal(storeState(db.settings, [], at("12:00")).open, true);
  assert.equal(storeState(db.settings, [], at("22:00")).reason, "hours");
  db.settings.hours = db.settings.hours.map(() => ({
    open: "00:00",
    close: "23:59",
    off: false,
  }));
  manage(db, { action: "pause", paused: true, note: "Rush hour" });
  assert.throws(() => order(db), /Rush hour/);
  assert.ok(
    quote(db, { action: "counter", type: "eat", items: [chai] }, boss),
  );
});

test("kitchen steps move in order, unpaid food cannot be handed over", () => {
  const db = fresh();
  const o = fulfill(db, order(db), "Counter", "", false);
  const move = (status) =>
    manage(db, { action: "status", id: o.id, status });
  move("Preparing");
  move("Ready");
  move("Preparing");
  assert.throws(() => manage(db, { action: "status", id: o.id, status: "x" }));
  assert.throws(() => move("Completed"), /Collect/);
  assert.throws(() => cancel(db, o.id, { customer: actor.id }), /being made/);
  manage(db, { action: "pay", id: o.id, method: "Cash" });
  move("Completed");
  assert.equal(progress(db, actor.id).visits, 1);
  assert.throws(() => move("New"));
});

test("ready alerts and broadcasts only reach people who opted in", () => {
  const db = fresh();
  const u = db.users.find((u) => u.id === actor.id);
  const o = fulfill(db, order(db), "Online");
  const ready = () =>
    manage(db, { action: "status", id: o.id, status: "Ready" });
  assert.equal(ready().length, 0);
  Object.assign(u, { phone: "9000000000", optIn: true });
  manage(db, { action: "status", id: o.id, status: "Preparing" });
  assert.equal(ready().length, 1);
  const sent = manage(db, {
    action: "broadcast",
    audience: "all",
    message: "Hi {name}, use {code} at {stall}",
    code: "SHAAM15",
  });
  assert.equal(sent.length, db.users.filter((u) => u.optIn && u.phone).length);
  assert.match(sent[0].text, /^Hi \w+, use SHAAM15 at Daily Routine$/);
  assert.throws(
    () =>
      manage(db, { action: "broadcast", audience: "all", message: "{code}" }),
    /offer code/,
  );
});

test("add-on groups can be created, attached and removed", () => {
  const db = fresh();
  manage(db, {
    action: "group",
    name: "Cup",
    kind: "one",
    required: false,
    options: [{ name: "Kulhad", price: 8 }],
    products: ["chai"],
  });
  const made = db.groups.at(-1);
  const product = db.products.find((p) => p.id === "chai");
  assert.ok(product.addons.includes(made.id));
  assert.equal(
    order(db, {
      items: [{ id: "chai", qty: 1, options: ["sugar-reg", made.options[0].id] }],
    }).amount,
    28,
  );
  manage(db, { action: "removeGroup", id: made.id });
  assert.ok(!product.addons.includes(made.id));
});

test("dishes, settings and categories are validated", () => {
  const db = fresh();
  const chaiDish = db.products[0];
  const save = (patch) =>
    manage(db, { ...chaiDish, ...patch, action: "product" });
  save({ packing: { mode: "percent", amount: 12 }, price: 25 });
  assert.equal(db.products[0].packing.amount, 12);
  assert.throws(() => save({ offer: 30 }), /offer price/);
  assert.throws(() => save({ image: "javascript:alert(1)" }), /photo/);
  assert.throws(() => save({ category: "nope" }), /category/);
  assert.throws(
    () =>
      manage(db, {
        action: "categories",
        categories: db.settings.categories.slice(1),
      }),
    /Move/,
  );
  assert.throws(
    () =>
      manage(db, {
        action: "settings",
        section: "payments",
        values: { payments: {} },
      }),
    /one way to pay/,
  );
});

test("any one of the nine loyalty thresholds qualifies on its own", () => {
  for (const [i, r] of fresh().rules.entries()) {
    for (const k of ["days", "streak", "spend"]) {
      const db = fresh(),
        n = k === "spend" ? 1 : r[k];
      db.orders = Array.from({ length: n }, (_, index) => ({
        customer: actor.id,
        status: "Completed",
        amount: k === "spend" ? r.spend : 1,
        items: [],
        date: shift(day(), -index * (k === "days" ? 2 : 1)),
      }));
      assert.equal(progress(db, actor.id).level, i + 1, k);
    }
  }
});

test("duplicate captures issue one token and reject wrong amount or customer", () => {
  const db = fresh(),
    q = order(db),
    p = {
      id: "paid",
      order_id: "a",
      currency: "INR",
      amount: 5000,
      status: "captured",
    };
  db.intents.push({ id: "a", quote: q });
  assert.throws(() => settle(db, "a", p, "somebody"));
  assert.throws(() => settle(db, "a", { ...p, amount: 100 }));
  assert.throws(() => settle(db, "a", { ...p, status: "authorized" }));
  assert.equal(settle(db, "a", p, actor.id).token, 1);
  assert.equal(settle(db, "a", p).token, 1);
  assert.equal(fulfill(db, order(db), "Cash").token, 2);
  assert.equal(db.orders.length, 2);
});

test("a pass starts tomorrow; closing adds a day and reopening removes it", () => {
  const db = fresh();
  const pass = fulfill(db, order(db, { plan: "m-bowl" }), "Online");
  assert.equal(pass.start, shift(day(), 1));
  assert.equal(pass.end, shift(day(), 30));
  assert.throws(() =>
    manage(db, { action: "collect", id: pass.id, checked: true }),
  );
  pass.start = day();
  const end = pass.end;
  manage(db, { action: "close" });
  assert.equal(pass.end, shift(end, 1));
  assert.throws(() => order(db), /closed/);
  manage(db, { action: "reopen" });
  assert.equal(pass.end, end);
  for (let i = 0; i < 2; i++)
    manage(db, { action: "collect", id: pass.id, checked: true });
  assert.equal(pass.collected.length, 1);
  assert.throws(
    () => manage(db, { action: "archive", id: "bowl", archived: true }),
    /pass/,
  );
});
