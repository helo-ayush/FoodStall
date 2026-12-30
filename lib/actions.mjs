// Every rule that changes data lives here. These functions mutate a plain
// database object and are wrapped in a transaction by the store.
import { randomUUID } from "node:crypto";
import { day, shift, progress, flow, firstName } from "./model.mjs";
import {
  price,
  bill,
  selectionProblem,
  chosenOptions,
  defaultSelection,
  stockLeft,
  isSoldOut,
  canTakeAway,
  offerProblem,
  offerRunning,
  offerStats,
  storeState,
  packingModes,
  HOLD,
  withHolds,
  businessDay,
  openDay,
  passEnd,
  reschedule,
} from "./pricing.mjs";

export function ensure(condition, message = "Invalid request") {
  if (!condition) throw new Error(message, { cause: "user" });
}
const str = (value, max = 80, label = "the required fields") => {
  ensure(
    typeof value === "string" && value.trim() && value.length <= max,
    "Check " + label + ".",
  );
  return value.trim();
};
const optional = (value, max = 80) => {
  if (value === undefined || value === null || value === "") return "";
  ensure(
    typeof value === "string" && value.length <= max,
    "That text is too long.",
  );
  return value.trim();
};
const whole = (v, limit = 100000, min = 1, label = "the number entered") => {
  ensure(
    Number.isSafeInteger(v) && v >= min && v <= limit,
    "Check " + label + ".",
  );
  return v;
};
const amountOf = (v, limit = 100000, label = "the amount entered") => {
  ensure(
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= limit,
    "Check " + label + ".",
  );
  return Math.round(v * 100) / 100;
};
const dateText = (v) => {
  if (!v) return "";
  const at = Date.parse(v + "T00:00:00Z");
  // Date.parse rolls 31 February over to March, so the text is compared back.
  ensure(
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      !Number.isNaN(at) &&
      new Date(at).toISOString().startsWith(v),
    "Check the date.",
  );
  return v;
};
const clockText = (v) => {
  ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Check the time.");
  return v;
};
const photo = (v) => {
  if (!v) return "";
  ensure(
    /^\/(food\/\d{1,2}\.webp|art\/[a-z0-9-]{1,30}\.svg|api\/image\/[a-f0-9-]{36})$/.test(
      v,
    ),
    "Upload the photo again.",
  );
  return v;
};
const context = (db) => ({
  products: db.products,
  groups: db.groups,
  settings: db.settings,
});

/* ---------- Taking an order ---------- */
function orderLines(db, items, type, date) {
  ensure(
    Array.isArray(items) && items.length && items.length <= 60,
    "Your order is empty.",
  );
  const wanted = {};
  const lines = items.map((i) => {
    ensure(i && typeof i.id === "string", "Review your order.");
    const p = db.products.find((x) => x.id === i.id);
    ensure(
      p && !p.archived && !isSoldOut(p, db.orders, date, db.groups),
      (p?.name || "An item") + " is sold out. Please remove it.",
    );
    const qty = whole(i.qty, 99, 1, "the quantity");
    wanted[p.id] = (wanted[p.id] || 0) + qty;
    const left = stockLeft(p, db.orders, date);
    ensure(
      left === null || wanted[p.id] <= left,
      "Only " + left + " × " + p.name + " left today.",
    );
    const options = i.options || [];
    const problem = selectionProblem(p, db.groups, options);
    ensure(!problem, problem);
    ensure(
      type !== "take" || canTakeAway(p),
      p.name + " is for eating here only.",
    );
    return {
      id: p.id,
      qty,
      options,
      note: p.allowNote === false ? "" : optional(i.note, 100),
    };
  });
  return lines;
}

export function findOffer(db, code) {
  const wanted = String(code || "")
    .trim()
    .toUpperCase();
  return wanted ? db.offers.find((o) => o.code === wanted) : null;
}

// A pass covers the dish and its free choices. Paid extras are bought separately.
// Without explicit ids, what was picked at the sale counts as the default, so a
// choice that has since run out or gone gives way to another free one.
function passChoices(db, product, ids, usual) {
  if (ids === undefined)
    return defaultSelection(
      product,
      db.groups.map((g) => ({
        ...g,
        options: g.options
          .filter((o) => !o.price)
          .map((o) => (usual ? { ...o, default: usual.includes(o.id) } : o)),
      })),
    );
  const problem = selectionProblem(product, db.groups, ids);
  ensure(!problem, problem);
  ensure(
    !chosenOptions(product, db.groups, ids).some((o) => o.price),
    "A pass covers free choices only.",
  );
  return ids;
}

export function quote(db, b, actor, stamp = Date.now()) {
  const counter = b.action === "counter";
  ensure(actor && (!counter || actor.admin), "Sign in to order.");
  const date = businessDay(db.settings, stamp);
  const customer = counter ? b.customer || null : actor.id;
  ensure(
    !customer || db.users.some((u) => u.id === customer),
    "That customer no longer exists.",
  );
  ensure(!db.closed.includes(date), "The stall is closed today.");
  const common = { customer, id: randomUUID(), created: stamp, date };

  if (b.plan) {
    ensure(customer, "Choose a customer account to sell a pass.");
    const p = db.plans.find((x) => x.id === b.plan && x.active);
    ensure(p, "This pass is no longer on sale.");
    const items = p.items.map((it) => {
      const product = db.products.find((x) => x.id === it.id);
      ensure(product && !product.archived, "This pass is no longer on sale.");
      return {
        id: product.id,
        name: product.name,
        image: product.image,
        qty: it.qty,
        price: price(product),
        options: chosenOptions(
          product,
          db.groups,
          passChoices(db, product, b.choices?.[product.id]),
        ),
      };
    });
    return {
      ...p,
      ...common,
      plan: p.id,
      channel: counter ? "counter" : "online",
      items,
    };
  }

  if (!counter) {
    const state = storeState(db.settings, db.closed, stamp);
    ensure(
      state.reason !== "paused",
      db.settings.pauseNote ||
        "Online ordering is paused for a bit. Please order at the counter.",
    );
    ensure(state.open, "The stall isn’t taking online orders right now.");
  }
  const type = b.type === "take" ? "take" : "eat";
  ensure(
    db.settings.types[type],
    type === "take"
      ? "Takeaway is off right now."
      : "Eating here is off right now.",
  );
  // Plates and code uses inside other people's open payments are spoken for.
  const orders = withHolds(db, { date, customer, stamp });
  const lines = orderLines({ ...db, orders }, b.items, type, date);
  const most = db.settings.maxPieces;
  ensure(
    counter || !most || lines.reduce((n, l) => n + l.qty, 0) <= most,
    "A phone order can have up to " +
      most +
      " items. For more, please order at the counter.",
  );
  const discount = customer ? progress(db, customer, date).discount : 0;

  let offer = null;
  if (b.code) {
    offer = findOffer(db, b.code);
    ensure(offer, "That code isn’t valid.");
    const subtotal = bill(context(db), lines, { type }).subtotal;
    const stats = offerStats(orders, offer, customer);
    const problem = offerProblem(offer, {
      subtotal,
      today: date,
      ...stats,
    });
    ensure(!problem, problem);
    ensure(
      customer || (!offer.firstOnly && !offer.once),
      "Choose a customer account to use this code.",
    );
  }

  const total = bill(context(db), lines, { type, discount, offer });
  let table = "";
  if (type === "eat" && db.settings.tables > 0 && b.table)
    table = String(whole(Number(b.table), db.settings.tables, 1, "the table"));
  return {
    ...common,
    guest: counter && !customer ? optional(b.guest, 40) : "",
    channel: counter ? "counter" : "online",
    type,
    table,
    note: optional(b.note, 150),
    items: total.rows.map((r) => ({
      id: r.product.id,
      name: r.product.name,
      image: r.product.image,
      qty: r.line.qty,
      price: price(r.product),
      options: r.options,
      note: r.line.note,
      unit: r.unit,
      packing: r.packing,
    })),
    subtotal: total.subtotal,
    loyalty: {
      percent: total.loyalty ? discount : 0,
      amount: total.loyalty,
    },
    coupon:
      offer && total.coupon
        ? { id: offer.id, code: offer.code, amount: total.coupon }
        : null,
    packing: total.packing,
    bagFee: total.bagFee,
    rounding: total.rounding,
    amount: total.amount,
  };
}

export function fulfill(db, q, method, reference = "", paid = true) {
  const prior = [...db.orders, ...db.passes].find((v) => v.id === q.id);
  if (prior) return prior;
  const date = businessDay(db.settings),
    row = { ...q, method, reference, date, paid, created: Date.now() };
  // A coupon that covers the whole bill leaves nothing to collect.
  if (!paid && !q.amount) Object.assign(row, { method: "Coupon", paid: true });
  if (q.plan) {
    const start = openDay(db.settings.hours, date);
    Object.assign(row, {
      start,
      end: passEnd(db.settings.hours, start, q.duration),
      collected: [],
      credits: [],
    });
    db.passes.unshift(row);
  } else {
    row.token =
      db.orders.reduce(
        (m, o) => (o.date === date ? Math.max(m, o.token) : m),
        0,
      ) + 1;
    row.status = "New";
    row.refund = "";
    row.times = {};
    db.orders.unshift(row);
  }
  return row;
}

// Why a basket quoted for online payment can no longer be served, or "".
export function paymentProblem(db, q, paidAt = Date.now()) {
  const date = businessDay(db.settings);
  // The ten-minute hold only reserves plates: money paid after it still buys the
  // basket if that is on offer as agreed. Food confirmed over an hour after
  // ordering is not cooked, even if paid in time.
  const late = paidAt >= q.created + HOLD;
  if (
    paidAt >= q.created + 6 * HOLD ||
    (!q.plan && Date.now() >= q.created + 6 * HOLD)
  )
    return "The payment window had closed.";
  if (db.closed.includes(date)) return "The stall closed for the day.";
  try {
    // A retry after the hold opens a second payment. Only one of them counts.
    ensure(
      !q.attempt ||
        ![...db.orders, ...db.passes].some(
          (v) => v.attempt === q.attempt && v.status !== "Cancelled",
        ),
      "This basket was already paid for.",
    );
    if (q.plan) {
      const plan = db.plans.find((p) => p.id === q.plan && p.active);
      ensure(
        plan &&
          q.items.every((i) =>
            db.products.some((p) => p.id === i.id && !p.archived),
          ),
        "This pass is no longer on sale.",
      );
      ensure(!late || plan.amount === q.amount, "The price had changed.");
      return "";
    }
    ensure(!db.settings.paused, "Online ordering was paused.");
    ensure(db.settings.types[q.type], "That way of ordering was switched off.");
    const orders = withHolds(db, { date, customer: q.customer });
    const lines = q.items.map((i) => ({
      ...i,
      options: i.options.map((o) => o.id),
    }));
    orderLines({ ...db, orders }, lines, q.type, date);
    const offer =
      q.coupon &&
      db.offers.find((o) =>
        q.coupon.id ? o.id === q.coupon.id : o.code === q.coupon.code,
      );
    // Within the hold the price stands, so only the usage limits are checked.
    const used =
      offer &&
      offerProblem(
        late ? offer : { ...offer, active: true, from: "", until: "", min: 0 },
        {
          subtotal: q.subtotal,
          today: date,
          ...offerStats(orders, offer, q.customer),
        },
      );
    ensure(!used, used);
    if (late) {
      ensure(
        storeState(db.settings, db.closed, paidAt).open,
        "The payment window had closed.",
      );
      const now = bill(context(db), lines, {
        type: q.type,
        discount: q.loyalty.percent,
        offer,
      });
      ensure(now.amount === q.amount, "The price had changed.");
    }
    return "";
  } catch (e) {
    if (e.cause !== "user") throw e;
    return e.message.replace(" Please remove it.", "");
  }
}

export function settle(db, id, payment, customer) {
  const intent = db.intents.find((x) => x.id === id);
  ensure(
    intent && (!customer || customer === intent.quote.customer),
    "Unknown payment.",
  );
  ensure(
    typeof payment?.id === "string" &&
      payment.id &&
      payment.order_id === id &&
      payment.status === "captured" &&
      payment.currency === "INR" &&
      payment.amount === Math.round(intent.quote.amount * 100),
    "Waiting for payment confirmation. Check your orders before trying again.",
  );
  const q = intent.quote;
  const done = [...db.orders, ...db.passes].find((v) => v.id === q.id);
  if (done) return done;
  // Razorpay reports seconds. A payment made in time but confirmed late counts.
  const reason = paymentProblem(
    db,
    q,
    payment.created_at ? payment.created_at * 1000 : Date.now(),
  );
  const row = fulfill(db, q, "Online", payment.id);
  // The money is already taken, so keep the record and owe it back.
  if (reason)
    Object.assign(row, {
      status: "Cancelled",
      refund: "due",
      reason,
      times: { Cancelled: Date.now() },
    });
  return row;
}

/* ---------- Cancelling ---------- */
export function cancel(db, id, { customer = null, reason = "" } = {}) {
  const o = db.orders.find((x) => x.id === id);
  ensure(o && (!customer || o.customer === customer), "Order not found.");
  if (o.status === "Cancelled") return o;
  if (customer) {
    ensure(
      db.settings.customerCancel && o.status === "New",
      "This order is already being made. Please speak to the counter.",
    );
    ensure(
      o.date === businessDay(db.settings),
      "This order is from an earlier day. Please speak to the counter.",
    );
  } else
    ensure(o.status !== "Completed", "This order was already handed over.");
  o.status = "Cancelled";
  o.times = { ...o.times, Cancelled: Date.now() };
  o.reason = optional(reason, 100);
  if (o.paid && o.amount > 0) o.refund = "due";
  // A cancelled pickup gives the pass its day back.
  const pass = o.pass && db.passes.find((p) => p.id === o.pass);
  if (pass) pass.collected = pass.collected.filter((d) => d !== o.date);
  return o;
}

/* ---------- WhatsApp consent ---------- */
// Switching messages off is remembered against the number, so a second account
// holding the same number cannot keep it subscribed.
export function setContact(user, phone, optIn) {
  const stopped = new Set(user.stopped || []);
  if (!optIn && user.optIn && user.phone) stopped.add(user.phone);
  if (optIn) stopped.delete(phone);
  Object.assign(user, { phone, optIn, stopped: [...stopped] });
}
const stoppedNumbers = (db) =>
  new Set(db.users.flatMap((u) => u.stopped || []));

/* ---------- WhatsApp wording ---------- */
export function audience(db, key, today = day()) {
  const stopped = stoppedNumbers(db);
  const reachable = db.users.filter(
    (u) => u.optIn && u.phone && !stopped.has(u.phone),
  );
  const chosen = reachable.filter((u) => {
    if (key === "all") return true;
    const info = progress(db, u.id, today);
    if (key === "loyal") return info.level > 0;
    if (key === "regular") return info.visits >= 3;
    if (key === "lapsed")
      return !info.lastVisit || info.lastVisit < shift(today, -14);
    if (key === "new") return info.visits <= 1;
    return false;
  });
  // One message per number, however many accounts share it.
  return [...new Map(chosen.map((u) => [u.phone, u])).values()];
}
export const fillMessage = (text, user, settings, code) =>
  text
    .replaceAll("{name}", firstName(user.name))
    .replaceAll("{stall}", settings.name)
    .replaceAll("{code}", code || "");

/* ---------- Everything the admin can change ---------- */
function saveProduct(db, b) {
  const old = db.products.find((v) => v.id === b.id);
  ensure(!b.id || old, "This dish no longer exists.");
  ensure(!old?.archived, "Restore this dish before editing.");
  ensure(
    db.settings.categories.some((c) => c.id === b.category),
    "Choose a category.",
  );
  const mode = b.packing?.mode || "default";
  ensure(
    packingModes.some((m) => m[0] === mode),
    "Choose a packing rule.",
  );
  const amount = whole(b.price, 100000, 1, "the price");
  const addons = Array.isArray(b.addons) ? b.addons : [];
  ensure(
    addons.every((id) => db.groups.some((g) => g.id === id)) &&
      new Set(addons).size === addons.length,
    "One of the add-on groups no longer exists.",
  );
  const entry = {
    id: old?.id || randomUUID(),
    name: str(b.name, 60, "the dish name"),
    hindi: optional(b.hindi, 60),
    category: b.category,
    price: amount,
    offer: whole(b.offer || 0, amount - 1, 0, "the offer price"),
    description: str(b.description, 200, "the description"),
    image: photo(b.image),
    prep: whole(b.prep ?? 5, 180, 0, "the minutes to make"),
    stock: whole(b.stock || 0, 9999, 0, "the number made per day"),
    addons,
    packing: {
      mode,
      amount: ["unit", "line", "percent"].includes(mode)
        ? amountOf(
            Number(b.packing.amount),
            mode === "percent" ? 100 : 1000,
            "the packing charge",
          )
        : 0,
    },
    allergens: optional(b.allergens, 120),
    allowNote: b.allowNote !== false,
    best: !!b.best,
    fresh: !!b.fresh,
    featured: !!b.featured,
    archived: false,
    soldOutOn: old?.soldOutOn || "",
  };
  if (old) Object.assign(old, entry);
  else db.products.push(entry);
}

function saveGroup(db, b) {
  const old = db.groups.find((g) => g.id === b.id);
  ensure(!b.id || old, "This add-on group no longer exists.");
  ensure(["one", "many"].includes(b.kind), "Choose how customers pick.");
  ensure(
    Array.isArray(b.options) && b.options.length && b.options.length <= 30,
    "Add at least one choice.",
  );
  const seen = new Set();
  const options = b.options.map((o) => {
    ensure(o && typeof o === "object", "Add at least one choice.");
    const id =
      typeof o.id === "string" && /^[a-z0-9-]{1,40}$/i.test(o.id)
        ? o.id
        : randomUUID();
    ensure(!seen.has(id), "Two choices clash. Add them again.");
    ensure(
      !db.groups.some(
        (g) => g.id !== old?.id && g.options.some((x) => x.id === id),
      ),
      "Two choices clash. Add them again.",
    );
    seen.add(id);
    return {
      id,
      name: str(o.name, 40, "each choice name"),
      price: whole(o.price || 0, 10000, 0, "each choice price"),
      available: o.available !== false,
      default: !!o.default,
    };
  });
  const entry = {
    id: old?.id || randomUUID(),
    name: str(b.name, 40, "the group name"),
    kind: b.kind,
    required: !!b.required,
    max: b.kind === "one" ? 1 : whole(b.max || 0, 30, 0, "the maximum"),
    options,
  };
  if (old) Object.assign(old, entry);
  else db.groups.push(entry);
  if (Array.isArray(b.products))
    for (const p of db.products) {
      // A removed dish keeps its questions for when it is put back.
      if (p.archived) continue;
      const has = p.addons.includes(entry.id),
        want = b.products.includes(p.id);
      if (has && !want) p.addons = p.addons.filter((x) => x !== entry.id);
      if (!has && want) p.addons = [...p.addons, entry.id];
    }
}

function saveOffer(db, b) {
  const old = db.offers.find((o) => o.id === b.id);
  ensure(!b.id || old, "This offer no longer exists.");
  const code = str(b.code, 16, "the code").toUpperCase();
  ensure(
    /^[A-Z0-9]{3,16}$/.test(code),
    "Use 3 to 16 letters or numbers for the code.",
  );
  ensure(
    !db.offers.some((o) => o.code === code && o.id !== old?.id),
    "Another offer already uses " + code + ".",
  );
  ensure(["percent", "flat"].includes(b.kind), "Choose a discount type.");
  const from = dateText(b.from),
    until = dateText(b.until);
  ensure(!from || !until || from <= until, "The end date is before the start.");
  const entry = {
    id: old?.id || randomUUID(),
    code,
    title: str(b.title, 60, "the offer title"),
    kind: b.kind,
    value: whole(b.value, b.kind === "percent" ? 90 : 10000, 1, "the discount"),
    min: whole(b.min || 0, 100000, 0, "the minimum order"),
    cap: b.kind === "percent" ? whole(b.cap || 0, 100000, 0, "the cap") : 0,
    from,
    until,
    limit: whole(b.limit || 0, 100000, 0, "the total uses"),
    once: !!b.once,
    firstOnly: !!b.firstOnly,
    active: !!b.active,
    public: !!b.public,
  };
  if (old) Object.assign(old, entry);
  else db.offers.push(entry);
}

function saveCategories(db, list) {
  ensure(
    Array.isArray(list) && list.length && list.length <= 20,
    "Keep at least one category.",
  );
  const seen = new Set();
  const next = list.map((c) => {
    ensure(c && typeof c === "object", "Keep at least one category.");
    const id =
      typeof c.id === "string" && /^[a-z0-9-]{1,40}$/i.test(c.id)
        ? c.id
        : randomUUID();
    ensure(!seen.has(id), "Category names clash.");
    seen.add(id);
    return {
      id,
      name: str(c.name, 30, "each category name"),
      hindi: optional(c.hindi, 30),
      icon: str(c.icon, 20),
    };
  });
  const orphan = db.products.find((p) => !p.archived && !seen.has(p.category));
  ensure(!orphan, "Move “" + orphan?.name + "” out of that category first.");
  // Removed dishes cannot be edited, so they move along by themselves.
  for (const p of db.products)
    if (!seen.has(p.category)) p.category = next[0].id;
  db.settings.categories = next;
}

function saveSettings(db, section, v, today) {
  const s = db.settings;
  ensure(v && typeof v === "object", "Nothing to save.");
  if (section === "stall") {
    Object.assign(s, {
      name: str(v.name, 40, "the stall name"),
      hindi: optional(v.hindi, 40),
      tagline: optional(v.tagline, 80),
      location: optional(v.location, 100),
      phone: optional(v.phone, 20),
      logo: photo(v.logo),
      announcement: optional(v.announcement, 140),
      receiptNote: optional(v.receiptNote, 100),
    });
  } else if (section === "hours") {
    ensure(Array.isArray(v.hours) && v.hours.length === 7, "Check the hours.");
    const hours = v.hours.map((h) => ({
      open: clockText(h.open),
      close: clockText(h.close),
      off: !!h.off,
    }));
    reschedule(db.passes, s.hours, hours, today);
    s.hours = hours;
  } else if (section === "ordering") {
    ensure(v.types?.eat || v.types?.take, "Keep at least one way to order.");
    ensure(
      ["free", "unit", "line", "percent"].includes(v.packing?.mode),
      "Choose a packing rule.",
    );
    Object.assign(s, {
      types: { eat: !!v.types.eat, take: !!v.types.take },
      tables: whole(v.tables || 0, 200, 0, "the number of tables"),
      packing: {
        mode: v.packing.mode,
        amount:
          v.packing.mode === "free"
            ? 0
            : amountOf(
                Number(v.packing.amount),
                v.packing.mode === "percent" ? 100 : 1000,
                "the packing charge",
              ),
      },
      bagFee: whole(v.bagFee || 0, 1000, 0, "the bag fee"),
      packingCap: whole(v.packingCap || 0, 10000, 0, "the packing limit"),
      roundOff: !!v.roundOff,
      stackCoupons: !!v.stackCoupons,
      prepPerOrder: whole(v.prepPerOrder ?? 3, 60, 0, "the minutes per order"),
      customerCancel: !!v.customerCancel,
      // 0 means no limit, as it does for stock and offers.
      unpaidOrders: whole(
        v.unpaidOrders ?? s.unpaidOrders,
        50,
        0,
        "the unpaid order limit",
      ),
      maxPieces: whole(
        v.maxPieces ?? s.maxPieces,
        999,
        0,
        "the items per phone order",
      ),
      notifyReady: !!v.notifyReady,
      sound: !!v.sound,
    });
  } else if (section === "payments") {
    ensure(
      v.payments?.online || v.payments?.counter,
      "Keep at least one way to pay.",
    );
    const upi = optional(v.upi, 80);
    ensure(!upi || /^[\w.-]{2,}@[a-z]{2,}$/i.test(upi), "Check the UPI ID.");
    Object.assign(s, {
      payments: {
        online: !!v.payments.online,
        counter: !!v.payments.counter,
      },
      upi,
      payee: optional(v.payee, 40),
    });
  } else ensure(false);
}

// A pass pickup is a paid order for nothing: it gets a token, reaches the
// kitchen and comes out of today's stock like any other plate.
function pickup(db, pass, b, date) {
  const type = b.type === "take" ? "take" : "eat";
  const wanted = pass.items.map((it) => ({
    id: it.id,
    qty: it.qty,
    options: passChoices(
      db,
      db.products.find((p) => p.id === it.id),
      b.choices?.[it.id],
      it.options ? it.options.map((o) => o.id) : undefined,
    ),
  }));
  // The holder's own open payment does not keep their pickup from them.
  const orders = withHolds(db, { date, customer: pass.customer });
  const items = orderLines({ ...db, orders }, wanted, type, date).map((l) => {
    const p = db.products.find((x) => x.id === l.id);
    return {
      id: p.id,
      name: p.name,
      image: p.image,
      qty: l.qty,
      price: price(p),
      options: chosenOptions(p, db.groups, l.options),
      note: "",
      unit: 0,
      packing: 0,
    };
  });
  fulfill(
    db,
    {
      id: randomUUID(),
      customer: pass.customer,
      pass: pass.id,
      guest: "",
      channel: "counter",
      type,
      table: "",
      note: "",
      items,
      subtotal: 0,
      loyalty: { percent: 0, amount: 0 },
      coupon: null,
      packing: 0,
      bagFee: 0,
      rounding: 0,
      amount: 0,
    },
    "Pass",
  );
}

export function manage(db, b) {
  const today = businessDay(db.settings);
  const outbox = [];
  if (["collect", "close", "reopen"].includes(b.action) && b.date !== undefined)
    ensure(b.date === today, "The date changed. Refresh and try again.");
  const product = () => {
    const p = db.products.find((p) => p.id === b.id);
    ensure(p, "This dish no longer exists.");
    return p;
  };
  const order = () => {
    const o = db.orders.find((o) => o.id === b.id);
    ensure(o, "Order not found.");
    return o;
  };
  switch (b.action) {
    case "status": {
      const o = order();
      const from = flow.indexOf(o.status),
        to = flow.indexOf(b.status);
      ensure(from >= 0 && to >= 0, "That order can’t move there.");
      if (from === to) break;
      // Forward any number of steps, back only one (to undo a mis-tap).
      ensure(to > from || to === from - 1, "That order can’t move there.");
      ensure(
        b.status !== "Completed" || o.paid,
        "Collect " + o.amount + " before handing over.",
      );
      o.status = b.status;
      o.times = { ...o.times, [b.status]: Date.now() };
      if (b.status === "Ready" && from < to && db.settings.notifyReady) {
        const u = db.users.find((u) => u.id === o.customer);
        if (
          u?.optIn &&
          u.phone &&
          !stoppedNumbers(db).has(u.phone) &&
          !o.notified
        ) {
          o.notified = true;
          outbox.push({
            kind: "ready",
            to: u.phone,
            name: u.name,
            text:
              "Hi " +
              firstName(u.name) +
              ", token " +
              String(o.token).padStart(3, "0") +
              " is ready at " +
              db.settings.name +
              ".",
          });
        }
      }
      break;
    }
    case "pay": {
      const o = order();
      ensure(o.status !== "Cancelled", "This order was cancelled.");
      ensure(
        ["Cash", "UPI", "Card"].includes(b.method),
        "Choose how they paid.",
      );
      if (!o.paid) Object.assign(o, { paid: true, method: b.method });
      break;
    }
    case "cancel": {
      const pass = db.passes.find((p) => p.id === b.id);
      if (!pass) {
        cancel(db, b.id, { reason: b.reason });
        break;
      }
      if (pass.status === "Cancelled") break;
      for (const o of db.orders)
        if (
          o.pass === pass.id &&
          ["New", "Preparing", "Ready"].includes(o.status)
        )
          cancel(db, o.id, { reason: "Pass cancelled" });
      Object.assign(pass, {
        status: "Cancelled",
        reason: optional(b.reason, 100),
        refund: pass.paid ? "due" : "",
        times: { Cancelled: Date.now() },
      });
      break;
    }
    case "refunded": {
      const o = db.passes.find((p) => p.id === b.id) || order();
      ensure(o.refund === "due", "Nothing to refund.");
      o.refund = "done";
      break;
    }
    case "soldout": {
      const p = product();
      ensure(!p.archived, "Restore the dish first.");
      p.soldOutOn = b.soldOut ? today : "";
      break;
    }
    case "feature": {
      product().featured = !!b.featured;
      break;
    }
    case "stock": {
      product().stock = whole(b.stock, 9999, 0, "the number made per day");
      break;
    }
    case "move": {
      // The database returns dishes unordered, so start from the menu order.
      const list = [...db.products].sort(
        (a, b) => (a.sort ?? 1e9) - (b.sort ?? 1e9),
      );
      const i = list.findIndex((p) => p.id === b.id);
      ensure(i >= 0, "This dish no longer exists.");
      const same = list
          .map((p, at) => at)
          .filter(
            (at) =>
              list[at].category === list[i].category && !list[at].archived,
          ),
        next = same[same.indexOf(i) + (b.by < 0 ? -1 : 1)];
      if (next !== undefined) [list[i], list[next]] = [list[next], list[i]];
      list.forEach((p, at) => (p.sort = at));
      break;
    }
    case "archive": {
      const p = product();
      ensure(typeof b.archived === "boolean");
      if (b.archived) {
        const active = db.plans.find(
          (plan) => plan.active && plan.items.some((i) => i.id === p.id),
        );
        ensure(
          !active,
          "Hide or edit the " +
            active?.name +
            " pass before removing this dish.",
        );
        const held = db.passes.find(
          (pass) =>
            pass.status !== "Cancelled" &&
            pass.end >= today &&
            pass.items.some((i) => i.id === p.id),
        );
        ensure(
          !held,
          "People still hold the " +
            held?.name +
            " pass with this dish. Mark it sold out instead, or cancel those passes first.",
        );
      }
      // A restored dish waits for staff to put it back on sale.
      if (p.archived && !b.archived) p.soldOutOn = today;
      p.archived = b.archived;
      break;
    }
    case "product":
      saveProduct(db, b);
      break;
    case "group":
      saveGroup(db, b);
      break;
    case "removeGroup": {
      ensure(
        db.groups.some((g) => g.id === b.id),
        "This group no longer exists.",
      );
      db.groups = db.groups.filter((g) => g.id !== b.id);
      for (const p of db.products)
        p.addons = p.addons.filter((x) => x !== b.id);
      break;
    }
    case "option": {
      const o = db.groups
        .find((g) => g.id === b.group)
        ?.options.find((o) => o.id === b.id);
      ensure(o, "That choice no longer exists.");
      o.available = !!b.available;
      break;
    }
    case "categories":
      saveCategories(db, b.categories);
      break;
    case "offer":
      saveOffer(db, b);
      break;
    case "toggleOffer": {
      const o = db.offers.find((o) => o.id === b.id);
      ensure(o, "This offer no longer exists.");
      o.active = !!b.active;
      break;
    }
    case "removeOffer":
      ensure(
        db.offers.some((o) => o.id === b.id),
        "This offer no longer exists.",
      );
      db.offers = db.offers.filter((o) => o.id !== b.id);
      break;
    case "optOut": {
      const u = db.users.find((u) => u.id === b.id);
      ensure(u, "That customer no longer exists.");
      if (u.phone) u.stopped = [...new Set([...(u.stopped || []), u.phone])];
      u.optIn = false;
      break;
    }
    case "broadcast": {
      const people = audience(db, b.audience, today);
      ensure(people.length, "Nobody in that group has opted in yet.");
      const text = str(b.message, 600, "the message");
      const code = optional(b.code, 16).toUpperCase();
      ensure(
        !code || findOffer(db, code),
        "Create the offer " + code + " first.",
      );
      ensure(
        !code || offerRunning(findOffer(db, code), today),
        "That offer is off, ended or not started yet.",
      );
      ensure(
        !text.includes("{code}") || code,
        "Pick an offer code, or remove {code} from the message.",
      );
      const batch = randomUUID();
      db.broadcasts.unshift({
        id: batch,
        created: Date.now(),
        audience: b.audience,
        message: text,
        code,
        sent: people.length,
        failed: 0,
      });
      for (const u of people)
        outbox.push({
          kind: "promo",
          batch,
          to: u.phone,
          name: u.name,
          text: fillMessage(text, u, db.settings, code),
        });
      break;
    }
    case "plan": {
      const old = db.plans.find((v) => v.id === b.id);
      ensure(!b.id || old, "This pass no longer exists.");
      ensure(
        Array.isArray(b.items) && b.items.length && b.items.length <= 20,
        "Choose at least one dish.",
      );
      clockText(b.from);
      clockText(b.to);
      ensure(b.from < b.to, "Choose a valid pickup window.");
      const entry = {
        id: old?.id || randomUUID(),
        name: str(b.name, 60, "the pass name"),
        items: b.items.map((i) => {
          const p = db.products.find((p) => p.id === i.id);
          ensure(p && !p.archived, "Remove the dishes that left the menu.");
          return { id: p.id, qty: whole(i.qty, 20, 1, "the quantity") };
        }),
        amount: whole(b.amount, 100000, 1, "the price"),
        from: b.from,
        to: b.to,
        duration: whole(b.duration, 365, 1, "the number of days"),
        active: !!b.active,
      };
      if (old) Object.assign(old, entry);
      else db.plans.push(entry);
      break;
    }
    case "collect": {
      const p = db.passes.find((x) => x.id === b.id);
      ensure(
        p &&
          p.status !== "Cancelled" &&
          (p.start || p.date) <= today &&
          p.end >= today &&
          !db.closed.includes(today),
        "Pickup unavailable today.",
      );
      ensure(typeof b.checked === "boolean");
      const ticket = db.orders.find(
        (o) => o.pass === p.id && o.date === today && o.status !== "Cancelled",
      );
      if (b.checked && !ticket && !p.collected.includes(today))
        pickup(db, p, b, today);
      // A ticket already handed over stays. Only the tick is taken back.
      if (!b.checked && ticket && ticket.status !== "Completed")
        cancel(db, ticket.id, { reason: "Pickup unticked" });
      p.collected = p.collected.filter((d) => d !== today);
      if (b.checked) p.collected.push(today);
      break;
    }
    case "close": {
      ensure(
        !db.closed.includes(today),
        "The stall is already closed for today.",
      );
      const running = db.passes.filter((p) => p.status !== "Cancelled");
      ensure(
        !running.some((p) => p.collected.includes(today)),
        "Some passes were already collected today. Untick them first.",
      );
      db.closed.push(today);
      // A weekly off never counted as a pass day, so it earns nothing back.
      if (!db.settings.hours[new Date(today).getUTCDay()].off)
        for (const p of running)
          if ((p.start || p.date) <= today && p.end >= today) {
            p.end = openDay(db.settings.hours, p.end);
            p.credits.push(today);
          }
      break;
    }
    case "reopen": {
      db.closed = db.closed.filter((x) => x !== today);
      for (const p of db.passes)
        if (p.credits.includes(today)) {
          p.end = openDay(db.settings.hours, p.end, -1);
          p.credits = p.credits.filter((d) => d !== today);
        }
      break;
    }
    case "pause": {
      db.settings.paused = !!b.paused;
      db.settings.pauseNote = optional(b.note, 120);
      break;
    }
    case "rules": {
      ensure(Array.isArray(b.rules) && b.rules.length === 3);
      db.rules = b.rules.map((r, i) => {
        for (const k of ["days", "spend", "streak", "discount"])
          ensure(
            !i || r[k] >= b.rules[i - 1][k],
            "Each level needs to be at least as high as the one before.",
          );
        return {
          days: whole(r.days),
          spend: whole(r.spend, 10000000),
          streak: whole(r.streak),
          discount: whole(r.discount, 90, 0),
        };
      });
      break;
    }
    case "settings":
      saveSettings(db, b.section, b.values, today);
      break;
    default:
      ensure(false);
  }
  return outbox;
}
