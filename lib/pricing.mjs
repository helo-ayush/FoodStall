// The one place money and availability are worked out. The browser uses it to
// preview a bill and the server uses it again to decide what is really owed.
import { day, shift, money } from "./model.mjs";

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const price = (p) => p.offer || p.price;
const sum = (list, key) => list.reduce((s, x) => s + x[key], 0);

/* ---------- Extras ---------- */
export function groupsFor(product, groups) {
  return (product.addons || [])
    .map((id) => groups.find((g) => g.id === id))
    .filter((g) => g && g.options.length);
}

export function chosenOptions(product, groups, ids = []) {
  return groupsFor(product, groups).flatMap((g) =>
    g.options
      .filter((o) => ids.includes(o.id))
      .map((o) => ({
        id: o.id,
        group: g.name,
        name: o.name,
        price: o.price,
      })),
  );
}

export function selectionProblem(product, groups, ids = []) {
  if (
    !Array.isArray(ids) ||
    ids.length > 40 ||
    new Set(ids).size !== ids.length
  )
    return "Review the extras on " + product.name + ".";
  const mine = groupsFor(product, groups);
  const known = new Set(mine.flatMap((g) => g.options.map((o) => o.id)));
  if (ids.some((id) => !known.has(id)))
    return "Some extras for " + product.name + " are no longer offered.";
  for (const g of mine) {
    const picked = g.options.filter((o) => ids.includes(o.id));
    const gone = picked.find((o) => o.available === false);
    if (gone) return gone.name + " is sold out today.";
    const label = g.name.toLowerCase();
    if (g.required && !picked.length)
      return g.options.some((o) => o.available !== false)
        ? "Choose " + label + " for " + product.name + "."
        : product.name + " is sold out today.";
    if (g.kind === "one" && picked.length > 1)
      return "Pick only one " + label + " for " + product.name + ".";
    if (g.kind === "many" && g.max > 0 && picked.length > g.max)
      return "Pick up to " + g.max + " from " + label + ".";
  }
  return null;
}

export function defaultSelection(product, groups) {
  return groupsFor(product, groups).flatMap((g) => {
    const open = g.options.filter((o) => o.available !== false);
    const set = open.filter((o) => o.default);
    if (g.kind === "one") {
      const pick = set[0] || (g.required ? open[0] : null);
      return pick ? [pick.id] : [];
    }
    return set.slice(0, g.max || set.length).map((o) => o.id);
  });
}

export const lineKey = (l) =>
  [l.id, [...(l.options || [])].sort().join(","), l.note || ""].join("|");

/* ---------- Packing ---------- */
export const packingModes = [
  ["default", "Stall default", "Use the charge set in Settings"],
  ["free", "Free packing", "No extra for takeaway"],
  ["unit", "Per piece", "Charged for every plate or glass"],
  ["line", "Once per dish", "Charged once, however many they take"],
  ["percent", "Percentage", "A share of the dish price with extras"],
  ["dinein", "Eat here only", "Cannot be packed"],
];
export const canTakeAway = (p) => p.packing?.mode !== "dinein";
export function packingRule(product, settings) {
  const own = product.packing;
  return own && own.mode && own.mode !== "default" ? own : settings.packing;
}
export function packingCharge(product, unit, qty, settings) {
  const rule = packingRule(product, settings);
  const amount = Number(rule?.amount) || 0;
  if (rule?.mode === "unit") return round2(amount * qty);
  if (rule?.mode === "line") return amount;
  if (rule?.mode === "percent") return round2((unit * qty * amount) / 100);
  return 0;
}
export function packingText(product, settings) {
  const rule = packingRule(product, settings);
  if (rule.mode === "dinein") return "Eat here only";
  if (!rule.amount || rule.mode === "free") return "Free packing";
  if (rule.mode === "percent") return "Packing +" + rule.amount + "%";
  return (
    "Packing +" +
    money(rule.amount) +
    (rule.mode === "line" ? " once" : " each")
  );
}

/* ---------- Coupons ---------- */
export function couponValue(offer, subtotal) {
  if (!offer || subtotal < (offer.min || 0)) return 0;
  if (offer.kind === "percent") {
    const off = (subtotal * offer.value) / 100;
    return round2(offer.cap > 0 ? Math.min(off, offer.cap) : off);
  }
  return Math.min(offer.value, subtotal);
}
// Uses are counted by the offer's id, so a code that is brought back starts
// fresh. Orders saved without an id still count by their code.
export function offerStats(orders, offer, customer) {
  const code = typeof offer === "string" ? offer : offer.code;
  // The staff view marks claims on removed offers as retired, for the billing
  // screen, which only knows the code.
  const claimed = (o) =>
    !!o.coupon &&
    !o.coupon.retired &&
    (o.coupon.id && offer.id
      ? o.coupon.id === offer.id
      : o.coupon.code === code);
  const live = orders.filter((o) => o.status !== "Cancelled");
  // A pass pickup is already paid for, so it is not a food order here.
  const mine = customer
    ? live.filter((o) => o.customer === customer && !o.pass)
    : [];
  return {
    uses: live.filter(claimed).length,
    orders: mine.length,
    used: mine.some(claimed),
  };
}
export function offerRunning(offer, today = day()) {
  return (
    !!offer?.active &&
    (!offer.from || today >= offer.from) &&
    (!offer.until || today <= offer.until)
  );
}
export function offerProblem(
  offer,
  { subtotal, today = day(), uses = 0, orders = 0, used = false },
) {
  if (!offer || !offer.active) return "That code isn’t valid.";
  if (offer.from && today < offer.from) return "This offer hasn’t started yet.";
  if (offer.until && today > offer.until) return "This offer has ended.";
  if (offer.limit && uses >= offer.limit)
    return "This offer has been fully claimed.";
  if (offer.firstOnly && orders > 0)
    return offer.code + " is for first orders only.";
  if (offer.once && used) return "You’ve already used " + offer.code + ".";
  if (subtotal < (offer.min || 0))
    return (
      "Add " + money(round2(offer.min - subtotal)) + " more to use this code."
    );
  return null;
}
export const offerText = (o) =>
  (o.kind === "percent" ? o.value + "% off" : money(o.value) + " off") +
  (o.kind === "percent" && o.cap ? " up to " + money(o.cap) : "") +
  (o.min ? " on " + money(o.min) + "+" : "");

/* ---------- The bill ---------- */
export function bill(
  { products, groups, settings },
  lines,
  { type = "eat", discount = 0, offer = null } = {},
) {
  const packedOnce = new Set();
  const rows = lines.map((line) => {
    const product = products.find((p) => p.id === line.id);
    const options = chosenOptions(product, groups, line.options);
    const unit = round2(price(product) + sum(options, "price"));
    let packing = 0;
    if (type === "take") {
      const once = packingRule(product, settings).mode === "line";
      if (!once || !packedOnce.has(product.id))
        packing = packingCharge(product, unit, line.qty, settings);
      packedOnce.add(product.id);
    }
    return {
      line,
      product,
      options,
      unit,
      total: round2(unit * line.qty),
      packing,
    };
  });
  const subtotal = round2(sum(rows, "total"));
  let packing = round2(sum(rows, "packing"));
  if (settings.packingCap > 0) packing = Math.min(packing, settings.packingCap);
  const bagFee =
    type === "take" && rows.length ? Number(settings.bagFee) || 0 : 0;
  let loyalty = round2((subtotal * discount) / 100);
  let coupon = couponValue(offer, subtotal);
  // Unless the stall lets them stack, the bigger of the two savings wins.
  if (offer && !settings.stackCoupons) {
    if (coupon >= loyalty) loyalty = 0;
    else coupon = 0;
  }
  const raw = Math.max(
    0,
    round2(subtotal - loyalty - coupon + packing + bagFee),
  );
  const amount = settings.roundOff ? Math.round(raw) : raw;
  return {
    rows,
    subtotal,
    loyalty,
    coupon,
    packing,
    bagFee,
    rounding: round2(amount - raw),
    amount,
  };
}

/* ---------- Stock, hours and the queue ---------- */
export function soldToday(orders, id, today = day()) {
  let n = 0;
  for (const o of orders)
    if (o.date === today && o.status !== "Cancelled")
      for (const i of o.items) if (i.id === id) n += i.qty;
  return n;
}
export function stockLeft(product, orders, today = day()) {
  return product.stock > 0
    ? Math.max(0, product.stock - soldToday(orders, product.id, today))
    : null;
}
// A required choice with nothing left to pick means the dish cannot be made.
export const isSoldOut = (product, orders, today = day(), groups = []) =>
  product.soldOutOn === today ||
  groupsFor(product, groups).some(
    (g) => g.required && g.options.every((o) => o.available === false),
  ) ||
  stockLeft(product, orders, today) === 0;

/* ---------- Payments still open ---------- */
// An online payment keeps its plates and coupon use this long.
export const HOLD = 10 * 60000;
// The orders, plus the latest unpaid food payment of every other customer, so
// the last plate or the last use of a code is not promised twice.
export function withHolds(db, { date, customer, stamp = Date.now() }) {
  const latest = new Map();
  for (const { quote: q } of db.intents || []) {
    if (q.plan || q.customer === customer || stamp >= q.created + HOLD)
      continue;
    if (!(latest.get(q.customer)?.created > q.created))
      latest.set(q.customer, q);
  }
  const held = [...latest.values()]
    .filter((q) => !db.orders.some((o) => o.id === q.id))
    .map((q) => ({ ...q, date, status: "Held" }));
  return [...db.orders, ...held];
}

export function clockNow(stamp = Date.now()) {
  const d = new Date(+stamp + 19800000);
  return { dow: d.getUTCDay(), hm: d.toISOString().slice(11, 16) };
}
// A shift that runs past midnight still belongs to the day it opened.
export function businessDay(settings, stamp = Date.now()) {
  const date = day(stamp);
  const before = shift(date, -1);
  const last = settings.hours[new Date(before).getUTCDay()];
  return !last.off &&
    last.close <= last.open &&
    clockNow(stamp).hm <= last.close
    ? before
    : date;
}
export function storeState(settings, closed, stamp = Date.now()) {
  const { hm } = clockNow(stamp);
  const date = businessDay(settings, stamp);
  const today = settings.hours[new Date(date).getUTCDay()];
  // True while yesterday's overnight shift is still running.
  const late = date !== day(stamp);
  const inside =
    late ||
    (hm >= today.open && (today.close <= today.open || hm <= today.close));
  let reason = "";
  if (closed.includes(date)) reason = "closed";
  else if (today.off) reason = "off";
  else if (!inside) reason = "hours";
  else if (settings.paused) reason = "paused";
  let opens = "";
  if (reason === "hours" && hm < today.open) opens = today.open;
  return {
    open: !reason,
    reason,
    opens,
    closes: today.close,
    from: today.open,
    allDay: today.open === "00:00" && today.close === "23:59",
  };
}
// What the kitchen is still working with: today's tickets, plus any left open
// from just before the day changed.
export const kitchenOrders = (orders, today, stamp = Date.now()) =>
  orders.filter(
    (o) =>
      o.date === today ||
      (["New", "Preparing", "Ready"].includes(o.status) &&
        stamp - o.created < 6 * 3600000),
  );
// With `upto`, only the tickets ordered no later than that moment are counted.
export function queueInfo(orders, settings, upto = Infinity) {
  const waiting = orders.filter(
    (o) => ["New", "Preparing"].includes(o.status) && o.created <= upto,
  ).length;
  return {
    waiting,
    minutes: waiting * settings.prepPerOrder,
  };
}

/* ---------- Pass days ---------- */
// Pass days are days the stall opens, so a weekly off costs the holder nothing.
const weeklyOff = (hours, date) =>
  hours[new Date(date).getUTCDay()].off && !hours.every((h) => h.off);
export function openDay(hours, date, step = 1) {
  do date = shift(date, step);
  while (weeklyOff(hours, date));
  return date;
}
export function passEnd(hours, start, days) {
  let date = shift(start, -1);
  for (let i = 0; i < days; i++) date = openDay(hours, date);
  return date;
}
// The pass card draws one circle for each of duration + credits days, so the
// weekly offs inside a pass are handed to it as holidays.
export function punchCard(hours, pass) {
  const offs = [];
  let span = 0;
  for (let d = pass.start || pass.date; d <= pass.end; d = shift(d, 1), span++)
    if (weeklyOff(hours, d) && !pass.credits.includes(d)) offs.push(d);
  // A pass sold by calendar days has no room for extra circles.
  const extra = Math.max(0, span - pass.duration - pass.credits.length);
  return { ...pass, credits: [...pass.credits, ...offs.slice(0, extra)] };
}
// Leaves every running pass with as many open days as it had before the
// weekly offs changed.
export function reschedule(passes, before, after, today) {
  for (const p of passes) {
    if (p.status === "Cancelled" || p.end < today) continue;
    const from = (p.start || p.date) > today ? p.start || p.date : today;
    let owed = 0;
    for (let d = from; d <= p.end; d = shift(d, 1))
      if (!weeklyOff(before, d)) owed++;
    if (owed) p.end = passEnd(after, from, owed);
  }
}
