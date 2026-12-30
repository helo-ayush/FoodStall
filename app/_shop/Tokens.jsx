// Live orders and past orders.
import { useState } from "react";
import Link from "next/link";
import {
  Check,
  RotateCcw,
  ClipboardList,
  ChefHat,
  ShoppingBag,
  PartyPopper,
  ChevronDown,
  Ticket,
} from "lucide-react";
import { Modal, describe } from "../_ui/kit";
import {
  money,
  pretty,
  time,
  tokenText,
  flow,
  statusText,
} from "../../lib/model.mjs";

const steps = [
  ["New", "Received", ClipboardList],
  ["Preparing", "Cooking", ChefHat],
  ["Ready", "Ready", ShoppingBag],
  ["Completed", "Enjoy", PartyPopper],
];

// What sits between the dishes and the total, so that the sum adds up.
function extras(o) {
  const rows = [];
  if (o.loyalty?.amount)
    rows.push(["Member discount", "−" + money(o.loyalty.amount)]);
  if (o.coupon?.amount)
    rows.push([o.coupon.code, "−" + money(o.coupon.amount)]);
  const packing = (o.packing || 0) + (o.bagFee || 0);
  if (packing) rows.push(["Packing", money(packing)]);
  if (o.rounding)
    rows.push([
      "Round off",
      (o.rounding < 0 ? "−" : "") + money(Math.abs(o.rounding)),
    ]);
  return rows;
}

function Lines({ order }) {
  return (
    <ul className="orderLines">
      {order.items.map((i, n) => (
        <li key={n}>
          <span>
            <b>{i.qty} ×</b> {i.name}
            {describe(i) && <small>{describe(i)}</small>}
          </span>
          <span>{money((i.unit ?? i.price) * i.qty)}</span>
        </li>
      ))}
      {extras(order).map(([label, amount]) => (
        <li className="sumRow" key={label}>
          <span>{label}</span>
          <span>{amount}</span>
        </li>
      ))}
    </ul>
  );
}

function Live({ order, db, askCancel }) {
  const at = flow.indexOf(order.status);
  const ready = order.status === "Ready";
  return (
    <article className={"liveOrder" + (ready ? " ready" : "")} data-reveal>
      <header>
        <div>
          <small>Token</small>
          <strong>{tokenText(order.token)}</strong>
        </div>
        <div>
          <h3 aria-live="polite">{statusText[order.status]}</h3>
          <p>
            {ready
              ? "Show this number at the counter"
              : order.wait
                ? "About " + order.wait + " min to go"
                : "Almost there"}
          </p>
          <span>
            {order.type === "take" ? "Takeaway" : "Eat here"}
            {order.table ? " · Table " + order.table : ""}
          </span>
        </div>
      </header>
      <ol className="progress" style={{ "--done": Math.max(0, at) / 3 }}>
        {steps.map(([key, label, Icon], i) => (
          <li key={key} className={i < at ? "done" : i === at ? "now" : ""}>
            <i>{i < at ? <Check size={18} /> : <Icon size={18} />}</i>
            {label}
          </li>
        ))}
      </ol>
      <Lines order={order} />
      <footer>
        <b>
          {money(order.amount)}
          <span className={"stamp" + (order.paid ? " green" : "")}>
            {order.paid ? "Paid" : "Pay at counter"}
          </span>
        </b>
        {db.settings.customerCancel && order.status === "New" && (
          <button className="btn text danger" onClick={() => askCancel(order)}>
            Cancel order
          </button>
        )}
      </footer>
    </article>
  );
}

export default function Tokens({ ctx, reorder }) {
  const { db, signIn, run, busy } = ctx;
  const [cancelling, setCancelling] = useState(null);
  if (!db.me)
    return (
      <div className="wrap narrow">
        <div className="empty">
          <span>
            <Ticket size={40} />
          </span>
          <h3>Your orders live here</h3>
          <p>Sign in to follow your token.</p>
          <button className="btn" onClick={() => signIn()}>
            Sign in
          </button>
        </div>
      </div>
    );
  const live = db.orders.filter(
    (o) => !["Completed", "Cancelled"].includes(o.status) && o.date === db.date,
  );
  // A ticket cancelled today stays in view, so that nobody waits for it.
  const dropped = db.orders.filter(
    (o) => o.status === "Cancelled" && o.date === db.date,
  );
  const past = db.orders.filter(
    (o) => !live.includes(o) && !dropped.includes(o),
  );
  return (
    <div className="wrap narrow">
      <h1 className="pageTitle">My orders</h1>
      {live.map((o) => (
        <Live key={o.id} order={o} db={db} askCancel={setCancelling} />
      ))}
      {dropped.map((o) => (
        <article className="droppedOrder" key={o.id}>
          <div>
            <b>Token {tokenText(o.token)} was cancelled</b>
            <p>
              {o.reason
                ? "Reason: " + o.reason.replace(/\.+$/, "") + ". "
                : ""}
              {o.refund === "due"
                ? money(o.amount) + " will be refunded."
                : o.refund === "done"
                  ? "Your money has been refunded."
                  : "Nothing is owed."}
            </p>
          </div>
          <button className="btn small ghost" onClick={() => reorder(o)}>
            <RotateCcw size={14} /> Order again
          </button>
        </article>
      ))}
      {!live.length && (
        <div className="empty card">
          <span>
            <ChefHat size={40} />
          </span>
          <h3>Nothing cooking right now</h3>
          <Link className="btn" href="/">
            Order something tasty
          </Link>
        </div>
      )}
      {past.length > 0 && <h2 className="subTitle">Earlier</h2>}
      {past.map((o) => (
        <details className="pastOrder" key={o.id} data-reveal>
          <summary>
            <b>#{tokenText(o.token)}</b>
            <span>
              {o.items.map((i) => i.name).join(", ")}
              <small>
                {pretty(o.date)} · {time(o.created)}
                {o.status === "Cancelled"
                  ? " · Cancelled" +
                    (o.refund === "due"
                      ? ", refund pending"
                      : o.refund === "done"
                        ? ", refunded"
                        : "")
                  : ""}
              </small>
            </span>
            <strong>{money(o.amount)}</strong>
            <ChevronDown size={18} />
          </summary>
          <Lines order={o} />
          <button className="btn small ghost" onClick={() => reorder(o)}>
            <RotateCcw size={14} /> Order this again
          </button>
        </details>
      ))}
      {cancelling && (
        <Modal
          title={"Cancel token " + tokenText(cancelling.token) + "?"}
          close={() => setCancelling(null)}
        >
          <div className="stack">
            <p>
              {cancelling.paid && cancelling.amount > 0
                ? "The stall will refund " + money(cancelling.amount) + "."
                : "Nothing has been charged."}
            </p>
            <button
              className="btn wide danger"
              disabled={busy}
              onClick={async () => {
                await run(
                  { action: "cancel", id: cancelling.id },
                  "Order cancelled",
                );
                setCancelling(null);
              }}
            >
              Yes, cancel it
            </button>
            <button className="btn text" onClick={() => setCancelling(null)}>
              Keep my order
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
