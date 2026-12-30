// Small shared helpers. Everything here is safe to import on both sides.
const IST = 19800000;
export const day = (stamp = Date.now()) =>
  new Date(+stamp + IST).toISOString().slice(0, 10);
export const shift = (date, n) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const time = (stamp) =>
  new Date(stamp).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
export const hour12 = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (
    (h % 12 || 12) +
    (m ? ":" + String(m).padStart(2, "0") : "") +
    (h < 12 ? " am" : " pm")
  );
};
export const money = (n) => {
  const value = Math.round(Number(n || 0) * 100) / 100;
  return (
    "₹" +
    value.toLocaleString("en-IN", {
      minimumFractionDigits: value % 1 ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
};
export const pretty = (date) =>
  new Date(date).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const tokenText = (n) => String(n).padStart(3, "0");
export const firstName = (name) => String(name || "").split(" ")[0];
export const defaults = [
  { streak: 30, days: 90, spend: 1000, discount: 5 },
  { streak: 90, days: 150, spend: 5000, discount: 10 },
  { streak: 180, days: 365, spend: 10000, discount: 15 },
];
export const flow = ["New", "Preparing", "Ready", "Completed"];
export const statusText = {
  New: "Order received",
  Preparing: "On the tawa",
  Ready: "Ready to collect",
  Completed: "Handed over",
  Cancelled: "Cancelled",
};
// A streak only breaks on a day the stall was open and the customer stayed away.
function unbroken(db, from, to) {
  for (let d = shift(from, 1); d < to; d = shift(d, 1))
    if (
      !db.closed?.includes(d) &&
      !db.settings?.hours[new Date(d).getUTCDay()].off
    )
      return false;
  return true;
}
export function progress(db, id, today = day()) {
  const orders = db.orders.filter(
    (o) => o.customer === id && o.status === "Completed",
  );
  const passes = db.passes.filter(
    (o) => o.customer === id && o.status !== "Cancelled",
  );
  const dates = Array.from(
    new Set([
      ...orders.map((o) => o.date),
      ...passes.flatMap((p) => p.collected),
    ]),
  ).sort();
  let streak = 0,
    best = 0,
    prev;
  for (const date of dates) {
    streak = prev && unbroken(db, prev, date) ? streak + 1 : 1;
    best = Math.max(best, streak);
    prev = date;
  }
  if (prev && prev < today && !unbroken(db, prev, today)) streak = 0;
  const spend =
    Math.round(
      [...orders, ...passes].reduce((sum, o) => sum + o.amount, 0) * 100,
    ) / 100;
  const days = dates.length;
  const level = db.rules.reduce(
    (l, r, i) =>
      best >= r.streak || days >= r.days || spend >= r.spend ? i + 1 : l,
    0,
  );
  return {
    streak,
    best,
    days,
    spend,
    level,
    discount: db.rules[level - 1]?.discount || 0,
    visits: orders.length,
    lastVisit: prev || "",
    items: orders.reduce(
      (s, o) => s + o.items.reduce((s, i) => s + i.qty, 0),
      0,
    ),
  };
}
