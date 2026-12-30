import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { day, shift, progress } from "../lib/model.mjs";
import { seed } from "../lib/seed.mjs";
import {
  HOLD,
  businessDay,
  storeState,
  stockLeft,
  offerStats,
  kitchenOrders,
} from "../lib/pricing.mjs";
import {
  quote,
  fulfill,
  manage,
  settle,
  cancel,
  setContact,
} from "../lib/actions.mjs";
import { upiLink, qrMatrix } from "../lib/qr.mjs";

const actor = { id: "guest" },
  boss = { id: "admin", admin: true };
function fresh() {
  const db = seed();
  db.orders = [];
  db.passes = [];
  return db;
}
const chai = { id: "chai", qty: 1, options: ["sugar-reg"] };
const roll = { id: "roll", qty: 2, options: ["spice-med"] };
const bowl = { id: "bowl", qty: 1, options: ["base-jeera", "spice-med"] };
const order = (db, b = {}, who = actor) =>
  quote(db, { action: "checkout", type: "eat", items: [chai], ...b }, who);
const counter = (db, b = {}) =>
  quote(db, { action: "counter", type: "eat", items: [chai], ...b }, boss);
// Opens an online payment and returns a function that completes it.
function open(db, q) {
  const id = "order_" + q.id;
  db.intents.push({ id, quote: q });
  return (extra) =>
    settle(db, id, {
      id: "pay_" + q.id,
      order_id: id,
      status: "captured",
      currency: "INR",
      amount: Math.round(q.amount * 100),
      ...extra,
    });
}
const owed = (row, reason) => {
  assert.equal(row.status, "Cancelled");
  assert.equal(row.refund, "due");
  assert.match(row.reason, reason);
};
const dish = (db, id) => db.products.find((p) => p.id === id);
const weekly = (open, close, offDay) =>
  Array.from({ length: 7 }, (_, i) => ({ open, close, off: i === offDay }));
const at = (text) => Date.parse(text + "+05:30");

test("a payment that can no longer be served is kept as cancelled and owed back", () => {
  const changes = [
    [
      (db) => manage(db, { action: "soldout", id: "chai", soldOut: true }),
      /sold out/,
    ],
    [
      (db) => (db.groups[0].options[2].available = false),
      /Regular is sold out/,
    ],
    [(db) => (dish(db, "chai").archived = true), /sold out/],
    [(db) => db.closed.push(day()), /closed/],
    [(db) => manage(db, { action: "pause", paused: true }), /paused/],
  ];
  for (const [change, reason] of changes) {
    const db = fresh();
    const pay = open(db, order(db));
    change(db);
    const row = pay();
    owed(row, reason);
    assert.equal(pay().id, row.id);
    assert.equal(db.orders.length, 1);
  }
});

test("payments lapse within the hour, and one made in time still counts", () => {
  const db = fresh();
  const old = order(db);
  old.created -= 6 * HOLD;
  owed(open(db, old)(), /window/);

  const prompt = order(db);
  prompt.created -= 3 * HOLD;
  const seconds = Math.floor((prompt.created + 60000) / 1000);
  assert.equal(open(db, prompt)({ created_at: seconds }).status, "New");

  const stale = order(db);
  stale.created -= 7 * HOLD;
  owed(
    open(db, stale)({ created_at: Math.floor(stale.created / 1000) + 60 }),
    /window/,
  );

  const pass = order(db, { plan: "m-bowl" });
  pass.created -= 6 * HOLD;
  owed(open(db, pass)(), /window/);
  assert.equal(progress(db, actor.id).spend, 0, "a refused pass is not spend");
});

test("money paid after the hold still buys a basket that is on offer as agreed", () => {
  // Opens a payment, changes something and pays eleven minutes after ordering.
  const late = (change = () => {}, b) => {
    const db = fresh();
    const q = order(db, b);
    q.attempt = "guest-tap";
    q.created -= HOLD + 60000;
    const pay = open(db, q);
    change(db, q);
    return pay();
  };
  assert.equal(late().status, "New");
  assert.equal(late(undefined, { items: [roll], code: "CHAI10" }).status, "New");
  assert.equal(late(undefined, { plan: "m-bowl" }).refund, undefined);

  owed(late((db) => (dish(db, "chai").price += 5)), /price had changed/);
  owed(
    late((db) => db.offers.splice(0), { items: [roll], code: "CHAI10" }),
    /price had changed/,
  );
  owed(
    late((db) => (db.plans.find((p) => p.id === "m-bowl").amount += 1), {
      plan: "m-bowl",
    }),
    /price had changed/,
  );
  owed(
    late((db) => manage(db, { action: "soldout", id: "chai", soldOut: true })),
    /sold out/,
  );
  owed(
    late((db) => (db.offers.find((o) => o.code === "CHAI10").active = false), {
      items: [roll],
      code: "CHAI10",
    }),
    /code isn/,
  );
  owed(
    late((db) => db.settings.hours.forEach((h) => (h.off = true))),
    /window/,
  );
  // The customer tapped again after the hold and that payment went through.
  owed(
    late((db, q) => fulfill(db, { ...q, id: "second" }, "Online")),
    /already paid/,
  );
  // The other way round: the late one lands first, then the retry is refunded.
  const db = fresh();
  const first = order(db);
  first.attempt = "guest-tap";
  first.created -= HOLD + 60000;
  const slow = open(db, first);
  const retry = order(db);
  retry.attempt = "guest-tap";
  const again = open(db, retry);
  assert.equal(slow().status, "New");
  owed(again(), /already paid/);
});

test("the last plate and the last use of a code are held while someone pays", () => {
  const db = fresh();
  dish(db, "bowl").stock = 1;
  const mine = order(db, { items: [bowl] });
  open(db, mine);
  assert.throws(() => order(db, { items: [bowl] }, { id: "u1" }), /sold out/);
  assert.ok(order(db, { items: [bowl] }), "a retry is not blocked by itself");
  mine.created -= HOLD;
  assert.ok(order(db, { items: [bowl] }, { id: "u1" }), "the hold lapses");

  db.offers.find((o) => o.code === "CHAI10").limit = 1;
  const big = { items: [roll], code: "CHAI10" };
  open(db, order(db, big));
  assert.throws(() => order(db, big, { id: "u1" }), /fully claimed/);
});

test("a first-order code is honoured once across several open payments", () => {
  const db = fresh(),
    b = { items: [roll], code: "WELCOME20" };
  const tabs = [1, 2, 3].map(() => open(db, order(db, b)));
  assert.equal(tabs[0]().status, "New");
  owed(tabs[1](), /first orders|already used/);
  owed(tabs[2](), /first orders|already used/);

  const other = { id: "u1" };
  const pay = open(db, order(db, b, other));
  fulfill(db, order(db, b, other), "Counter", "", false);
  owed(pay(), /first orders|already used/);
});

test("a code created again after removal starts with no uses", () => {
  const db = fresh();
  const make = () =>
    manage(db, {
      action: "offer",
      code: "DIWALI",
      title: "Festive",
      kind: "flat",
      value: 10,
      limit: 1,
      once: true,
      active: true,
    });
  make();
  const first = db.offers.at(-1);
  fulfill(db, order(db, { code: "DIWALI" }), "Online");
  assert.equal(offerStats(db.orders, first).uses, 1);
  manage(db, { action: "removeOffer", id: first.id });
  make();
  assert.equal(offerStats(db.orders, db.offers.at(-1)).uses, 0);
  assert.ok(order(db, { code: "DIWALI" }, { id: "u1" }));
});

test("pass pickups get a token, use stock, ask for choices and can be undone", () => {
  const db = fresh();
  assert.throws(() => counter(db, { plan: "m-bowl" }), /customer account/);
  const pass = fulfill(
    db,
    counter(db, { plan: "m-bowl", customer: "u1" }),
    "Cash",
  );
  assert.equal(pass.method, "Cash");
  pass.start = day();
  const plate = dish(db, "bowl");
  const tick = (checked, extra) =>
    manage(db, { action: "collect", id: pass.id, checked, ...extra });
  const left = () => stockLeft(plate, db.orders);

  tick(true);
  tick(true);
  const [ticket] = db.orders;
  assert.equal(db.orders.length, 1);
  assert.deepEqual(
    [ticket.pass, ticket.amount, ticket.paid, ticket.status, ticket.token],
    [pass.id, 0, true, "New", 1],
  );
  assert.deepEqual(
    ticket.items[0].options.map((o) => o.name),
    ["Jeera rice", "Medium"],
  );
  assert.equal(left(), plate.stock - 1);

  tick(false);
  assert.equal(ticket.status, "Cancelled");
  assert.equal(ticket.refund, "");
  assert.equal(left(), plate.stock);

  assert.throws(
    () => tick(true, { choices: { bowl: ["base-millet", "spice-med"] } }),
    /free choices/,
  );
  tick(true, { choices: { bowl: ["base-herb", "spice-hot"] } });
  assert.equal(db.orders[0].items[0].options[0].name, "Herb rice");
  manage(db, { action: "cancel", id: db.orders[0].id });
  assert.deepEqual(pass.collected, [], "a cancelled ticket returns the day");

  manage(db, { action: "soldout", id: "bowl", soldOut: true });
  assert.throws(() => tick(true), /sold out/);
  assert.deepEqual(pass.collected, []);
  manage(db, { action: "soldout", id: "bowl", soldOut: false });

  tick(true);
  manage(db, { action: "status", id: db.orders[0].id, status: "Completed" });
  const count = db.orders.length;
  tick(false);
  tick(true);
  assert.equal(db.orders.length, count, "a handed-over ticket is not repeated");

  manage(db, { action: "cancel", id: pass.id });
  assert.equal(pass.refund, "due");
  assert.throws(() => tick(true), /unavailable/);
  manage(db, { action: "refunded", id: pass.id });
  assert.equal(pass.refund, "done");
});

test("a pickup never depends on a choice the counter cannot change", () => {
  const sold = () => {
    const db = fresh();
    const pass = fulfill(
      db,
      counter(db, { plan: "m-bowl", customer: "u1" }),
      "Cash",
    );
    pass.start = day();
    return { db, pass };
  };
  const option = (db, id) =>
    db.groups.flatMap((g) => g.options).find((o) => o.id === id);
  const changes = [
    [(db) => (option(db, "base-jeera").available = false), "Herb rice,Medium"],
    [(db) => (option(db, "base-jeera").price = 10), "Herb rice,Medium"],
    [(db) => manage(db, { action: "removeGroup", id: "spice" }), "Jeera rice"],
    [
      (db) =>
        manage(db, {
          action: "group",
          name: "Cup",
          kind: "one",
          required: true,
          options: [{ name: "Small" }],
          products: ["bowl"],
        }),
      "Jeera rice,Medium,Small",
    ],
  ];
  for (const [change, served] of changes) {
    const { db, pass } = sold();
    change(db);
    manage(db, { action: "collect", id: pass.id, checked: true });
    assert.equal(
      db.orders[0].items[0].options.map((o) => o.name).join(),
      served,
    );
  }

  // The holder's own abandoned payment does not hide the last plate from them.
  const { db, pass } = sold();
  dish(db, "bowl").stock = 1;
  open(db, order(db, { items: [bowl] }, { id: "u1" }));
  manage(db, { action: "collect", id: pass.id, checked: true });
  assert.equal(db.orders.length, 1);
});

test("days the stall was shut keep the streak and cost no pass days", () => {
  const db = fresh(),
    today = day();
  const weekday = (d) => new Date(d).getUTCDay();
  const off = (weekday(today) + 3) % 7;
  db.settings.hours = weekly("00:00", "23:59", off);
  db.closed = [shift(today, -2)];
  for (let i = 40; i >= 0; i--) {
    const date = shift(today, -i);
    if (weekday(date) !== off && !db.closed.includes(date))
      db.orders.push({
        customer: "u1",
        status: "Completed",
        amount: 1,
        items: [],
        date,
      });
  }
  const info = progress(db, "u1");
  assert.equal(info.streak, db.orders.length);
  assert.equal(info.level, 1);
  db.closed = [];
  assert.equal(progress(db, "u1").streak, 2, "a missed open day still breaks");

  const openDays = (p) => {
    let n = 0;
    for (let d = p.start; d <= p.end; d = shift(d, 1))
      if (!db.settings.hours[weekday(d)].off) n++;
    return n;
  };
  const save = (offDay) =>
    manage(db, {
      action: "settings",
      section: "hours",
      values: { hours: weekly("00:00", "23:59", offDay) },
    });
  db.closed = [];
  save(-1);
  const pass = fulfill(db, order(db, { plan: "m-bowl" }), "Online");
  assert.equal(pass.end, shift(today, 30));
  save(off);
  assert.equal(openDays(pass), 30);
  assert.ok(pass.end > shift(today, 30));
  save(-1);
  assert.equal(pass.end, shift(today, 30));
  pass.start = today;
  pass.end = shift(today, 2);
  db.settings.hours = weekly("00:00", "23:59", weekday(shift(today, 3)));
  manage(db, { action: "close" });
  assert.equal(pass.end, shift(today, 4), "the off day is stepped over");
  assert.throws(() => manage(db, { action: "close" }), /already closed/);
  manage(db, { action: "reopen" });
  assert.equal(pass.end, shift(today, 2));
});

test("an overnight shift stays on one day after midnight", (t) => {
  let now = at("2027-01-01T23:50:00");
  t.mock.method(Date, "now", () => now);
  const db = fresh();
  db.settings.hours = weekly("18:00", "02:00", -1);
  manage(db, { action: "soldout", id: "samosa", soldOut: true });
  const first = fulfill(db, order(db), "Online");
  manage(db, { action: "status", id: first.id, status: "Preparing" });

  now = at("2027-01-02T00:05:00");
  assert.equal(businessDay(db.settings), "2027-01-01");
  assert.throws(
    () => order(db, { items: [{ id: "samosa", qty: 1, options: [] }] }),
    /sold out/,
  );
  assert.equal(fulfill(db, order(db), "Online").token, 2);
  manage(db, { action: "close" });
  assert.equal(storeState(db.settings, db.closed).reason, "closed");
  assert.equal(
    businessDay(db.settings, at("2027-01-02T02:01:00")),
    "2027-01-02",
  );

  // The weekday that counts is the one on which the shift opened.
  const saturdayOff = weekly("18:00", "02:00", 6);
  assert.ok(storeState({ hours: saturdayOff }, [], now).open);
  const fridayOff = weekly("18:00", "02:00", 5);
  assert.equal(storeState({ hours: fridayOff }, [], now).open, false);
});

test("a late ticket stays with the kitchen after the date changes", () => {
  const made = at("2027-01-01T22:58:00");
  const rows = [{ date: "2027-01-01", status: "Preparing", created: made }];
  assert.equal(kitchenOrders(rows, "2027-01-02", made + 3600000 * 2).length, 1);
  assert.equal(kitchenOrders(rows, "2027-01-02", made + 3600000 * 9).length, 0);
});

test("customers cannot cancel an order from an earlier day", (t) => {
  const db = fresh();
  const o = fulfill(db, order(db), "Online");
  const later = Date.now() + 3 * 86400000;
  t.mock.method(Date, "now", () => later);
  assert.throws(() => cancel(db, o.id, { customer: actor.id }), /earlier day/);
  assert.equal(o.status, "New");
});

test("menu moves hold even when the database returns dishes unordered", () => {
  const db = fresh();
  const names = () =>
    db.products
      .filter((p) => p.category === "chaat")
      .sort((a, b) => a.sort - b.sort)
      .map((p) => p.id);
  manage(db, { action: "move", id: "vadapav", by: -1 });
  assert.deepEqual(names(), ["vadapav", "samosa", "fries"]);
  db.products.reverse();
  manage(db, { action: "move", id: "fries", by: -1 });
  assert.deepEqual(names(), ["vadapav", "fries", "samosa"]);
});

test("removed dishes do not block deleting their category and come back sold out", () => {
  const db = fresh();
  for (const id of ["brownie", "sundae"])
    manage(db, { action: "archive", id, archived: true });
  manage(db, {
    action: "categories",
    categories: db.settings.categories.filter((c) => c.id !== "sweets"),
  });
  assert.equal(dish(db, "brownie").category, "chai");
  manage(db, { action: "archive", id: "brownie", archived: false });
  assert.equal(dish(db, "brownie").soldOutOn, day());
});

test("a dish with a required choice and no options left is sold out", () => {
  const db = fresh();
  db.groups
    .find((g) => g.id === "bread")
    .options.forEach((o) => (o.available = false));
  assert.throws(
    () => order(db, { items: [{ id: "sandwich", qty: 1, options: [] }] }),
    /sold out/,
  );
});

test("a number that opted out is left alone and shared numbers get one message", () => {
  const db = fresh();
  const user = (id) => db.users.find((u) => u.id === id);
  const send = () =>
    manage(db, { action: "broadcast", audience: "all", message: "Hi" }).map(
      (m) => m.to,
    );
  setContact(user("guest"), "9000000001", true);
  assert.equal(send().filter((n) => n === "9000000001").length, 1);
  setContact(user("u1"), "9000000001", false);
  assert.ok(!send().includes("9000000001"));
  setContact(user("u1"), "9000000001", true);
  assert.ok(send().includes("9000000001"));
  manage(db, { action: "optOut", id: "u2" });
  assert.ok(!send().includes("9000000002"));
});

test("promos need a running offer", () => {
  const db = fresh();
  const offer = db.offers.find((o) => o.code === "CHAI10");
  const send = () =>
    manage(db, {
      action: "broadcast",
      audience: "all",
      message: "Use {code}",
      code: "CHAI10",
    });
  offer.active = false;
  assert.throws(send, /off, ended/);
  offer.active = true;
  offer.until = shift(day(), -1);
  assert.throws(send, /off, ended/);
});

test("a long Hindi payee still fits in the payment QR", () => {
  const link = upiLink({
    upi: "a".repeat(70) + "@upi",
    payee: "श्री गणेश चाट भंडार एंड स्वीट्स",
    amount: 129,
    note: "काउंटर".repeat(10),
  });
  assert.ok(qrMatrix(link).length);
  assert.match(link, /&pn=%E0.*&am=129\.00&cu=INR/);
});

test("a new live stall starts without the sample UPI ID and address", () => {
  const { settings } = seed(false);
  assert.deepEqual(
    [settings.upi, settings.payee, settings.location],
    ["", "", ""],
  );
});

test("the server scripts listen on this computer only", async () => {
  const { scripts } = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  for (const name of ["dev", "start"])
    assert.match(scripts[name], /--hostname 127\.0\.0\.1/);
});
