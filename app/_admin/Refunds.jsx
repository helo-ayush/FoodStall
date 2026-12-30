// Money the stall owes back, for cancelled food orders and cancelled passes.
import { useState } from "react";
import { Undo2, Check, ChevronDown } from "lucide-react";
import { money, tokenText, pretty } from "../../lib/model.mjs";
import { sum } from "./parts";

export function refundsDue(db) {
  const who = (row) =>
    db.users.find((u) => u.id === row.customer)?.name || row.guest || "Walk-in";
  const phone = (row) => db.users.find((u) => u.id === row.customer)?.phone;
  const line = (row, title) => ({
    id: row.id,
    title,
    amount: row.amount,
    method: row.method,
    reason: row.reason,
    date: row.date,
    who: who(row),
    phone: phone(row),
  });
  return [
    ...db.orders
      .filter((o) => o.refund === "due")
      .map((o) => line(o, "Token " + tokenText(o.token))),
    ...db.passes
      .filter((p) => p.refund === "due")
      .map((p) => line(p, "Pass: " + p.name)),
  ];
}

// `compact` keeps it to one line, so the kitchen's orders stay on screen.
export default function Refunds({ ctx, compact = false }) {
  const { db, run, busy } = ctx,
    list = refundsDue(db);
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const shown = !compact || open;
  return (
    <section
      className={"a-refunds" + (compact ? " compact" : "")}
      data-reveal=""
      aria-label="Refunds to give"
    >
      <header>
        <span>
          <Undo2 size={20} />
        </span>
        <div>
          <h2>Refunds to give: {money(sum(list, "amount"))}</h2>
          <small>
            {compact
              ? list.length + (list.length === 1 ? " person" : " people") +
                " waiting for money back"
              : "Give the money back, then mark it done."}
          </small>
        </div>
        {compact && (
          <button
            className="btn small ghost"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide" : "Show"} <ChevronDown size={15} />
          </button>
        )}
      </header>
      <ul hidden={!shown}>
        {list.map((r) => (
          <li key={r.id}>
            <b>{money(r.amount)}</b>
            <span>
              <strong>
                {r.title} · {r.who}
              </strong>
              <small>
                Paid by {r.method} on {pretty(r.date)}
                {r.phone ? " · " + r.phone : ""}
                {r.reason ? " · " + r.reason : ""}
              </small>
            </span>
            <button
              className="btn small ghost"
              disabled={busy}
              onClick={() =>
                run({ action: "refunded", id: r.id }, "Marked as refunded")
              }
            >
              <Check size={15} /> Money returned
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
