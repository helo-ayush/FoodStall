// The bag: eat here or pack it, extras, packing charges, codes and payment.
import { useEffect, useRef, useState } from "react";
import {
  BadgePercent,
  Pencil,
  X,
  ShoppingBag,
  Smartphone,
  Store,
  ArrowRight,
  Gift,
  UtensilsCrossed,
} from "lucide-react";
import { Modal, Stepper, describe, request } from "../_ui/kit";
import { useCount } from "./motion";
import { money } from "../../lib/model.mjs";
import { offerText, lineKey } from "../../lib/pricing.mjs";

function Codes({ db, offer, setOffer, issue, saving, subtotal, notify }) {
  const [code, setCode] = useState("");
  async function apply(value) {
    const wanted = value.trim().toUpperCase();
    if (!wanted) return;
    try {
      const result = await request({ action: "coupon", code: wanted });
      setOffer(result.offer);
      setCode("");
    } catch (e) {
      notify(e.message);
    }
  }
  if (offer)
    return (
      <div className={"applied" + (issue || !saving ? " warn" : "")}>
        <BadgePercent size={24} />
        <span>
          <b>
            {offer.code} {issue || !saving ? "not used" : "applied"}
          </b>
          <small>
            {issue ||
              (saving
                ? "You save " + money(saving)
                : "Your loyalty discount is bigger, so we used that.")}
          </small>
        </span>
        <button
          className="iconBtn"
          aria-label="Remove code"
          onClick={() => setOffer(null)}
        >
          <X size={16} />
        </button>
      </div>
    );
  const usable = db.offers.filter(
    (o) => !(o.firstOnly && o.orders > 0) && !(o.once && o.used),
  );
  return (
    <div className="codes">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(code);
        }}
      >
        <BadgePercent size={20} />
        <input
          value={code}
          maxLength={16}
          aria-label="Offer code"
          placeholder="Enter offer code"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <button disabled={!code}>Apply</button>
      </form>
      {usable.map((o) => (
        <div key={o.id} className="codeRow">
          <span>
            <b>{o.code}</b>
            <small>
              {o.min > subtotal
                ? "Add " + money(o.min - subtotal) + " more to use it"
                : offerText(o)}
            </small>
          </span>
          <button
            type="button"
            disabled={o.min > subtotal}
            onClick={() => apply(o.code)}
          >
            Apply
          </button>
        </div>
      ))}
    </div>
  );
}

// Asked here, at checkout: nothing is chosen for the customer.
function EatChoice({ mode, setType, takeExtra, asked }) {
  const options = [
    ["eat", "Eat here", "Served at the stall", UtensilsCrossed],
    [
      "take",
      "Takeaway",
      takeExtra > 0 ? "Packing +" + money(takeExtra) : "Packed to go",
      ShoppingBag,
    ],
  ];
  return (
    <div className="eatPick" role="radiogroup" aria-label="Eat here or takeaway">
      {options.map(([id, label, hint, Icon]) => (
        <button
          key={id + asked}
          type="button"
          role="radio"
          aria-checked={mode === id}
          className={asked && !mode ? "asking" : ""}
          onClick={() => setType(id)}
        >
          <i>
            <Icon size={22} />
          </i>
          <b>{label}</b>
          <small>{hint}</small>
        </button>
      ))}
    </div>
  );
}

export default function Cart({
  db,
  priced,
  problems,
  mode,
  setType,
  takeExtra,
  table,
  setTable,
  note,
  setNote,
  offer,
  setOffer,
  offerIssue,
  payChoice,
  setPay,
  setQty,
  edit,
  place,
  busy,
  blocked,
  notify,
  close,
}) {
  const s = db.settings;
  const rows = priced.rows;
  const asks = s.types.eat && s.types.take;
  // Counts the times the button was pressed before choosing.
  const [asked, setAsked] = useState(0);
  const choice = useRef();
  function press() {
    // Show what is wrong rather than doing nothing.
    if (faults)
      return list.current
        ?.querySelector(".errorText")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (mode) return place();
    setAsked((n) => n + 1);
    choice.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  // After the render, which restarts the shake with fresh buttons.
  useEffect(() => {
    if (asked)
      choice.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [asked]);
  const faults = problems.filter(Boolean).length;
  const stopped = !db.state.open || blocked;
  const paused = db.state.reason === "paused";
  const list = useRef();
  const total = useCount(priced.amount);
  const saved = priced.coupon + priced.loyalty;
  // The nearest code this bag is not yet big enough for.
  const goal = db.offers
    .filter(
      (o) =>
        !(o.firstOnly && o.orders > 0) &&
        !(o.once && o.used) &&
        o.min > priced.subtotal,
    )
    .sort((a, b) => a.min - b.min)[0];
  return (
    <Modal
      title="Your bag"
      close={close}
      kind="drawer"
      className="bag"
      footer={
        rows.length > 0 && (
          <button
            className="btn wide green place"
            disabled={busy || stopped}
            onClick={press}
          >
            <span className="placeTotal">
              <b>{money(total)}</b>
              <small>total</small>
            </span>
            <span>
              {!db.state.open
                ? paused
                  ? "Order at the counter"
                  : "Stall is closed"
                : faults
                  ? faults === 1
                    ? "Fix 1 item above"
                    : "Fix " + faults + " items above"
                  : busy
                  ? "Placing…"
                  : !mode
                    ? "Eat here or takeaway?"
                    : !db.me
                    ? "Sign in to order"
                    : payChoice === "counter"
                      ? "Place order"
                      : "Pay and order"}
              <ArrowRight size={18} />
            </span>
          </button>
        )
      }
    >
      {!rows.length ? (
        <div className="empty">
          <span>
            <ShoppingBag size={40} />
          </span>
          <h3>Your bag is empty</h3>
          <button className="btn" onClick={close}>
            See the menu
          </button>
        </div>
      ) : (
        <>
          {paused && (
            <p className="bagStop">
              <b>Phone orders are paused.</b>{" "}
              {s.pauseNote || "Please order at the counter."}
            </p>
          )}
          {!offer && goal && (
            <p className="nudge" style={{ "--to": priced.subtotal / goal.min }}>
              <span>
                <Gift size={17} /> Add {money(goal.min - priced.subtotal)} more
                to unlock {goal.code}
              </span>
              <i />
            </p>
          )}

          {(asks || (mode === "eat" && s.tables > 0)) && (
          <section className="bagCard" ref={choice}>
            {asks && (
              <>
                <h3>Where will you have it?</h3>
                <EatChoice
                  mode={mode}
                  setType={setType}
                  takeExtra={takeExtra}
                  asked={asked}
                />
              </>
            )}
            {mode === "eat" && s.tables > 0 && (
              <div className="tablePick">
                <span>
                  Table <small>(optional)</small>
                </span>
                <div>
                  {Array.from({ length: s.tables }, (_, i) =>
                    String(i + 1),
                  ).map((n) => (
                    <button
                      key={n}
                      aria-pressed={table === n}
                      onClick={() => setTable(table === n ? "" : n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
          )}

          <section className="bagCard">
            <ul className="bagLines" ref={list}>
              {rows.map((r, i) => (
                <li key={lineKey(r.line)}>
                  {r.product.image ? (
                    <img src={r.product.image} alt="" />
                  ) : (
                    <span className="noPicture">{r.product.name[0]}</span>
                  )}
                  <div>
                    <b>{r.product.name}</b>
                    <small>
                      {describe({ options: r.options, note: r.line.note })}
                    </small>
                    {r.packing > 0 && (
                      <small className="packTag">
                        +{money(r.packing)} packing
                      </small>
                    )}
                    <button className="editLine" onClick={() => edit(r.line)}>
                      <Pencil size={11} /> Edit
                    </button>
                    {problems[i] && (
                      <small className="errorText">{problems[i]}</small>
                    )}
                  </div>
                  <div>
                    <Stepper
                      small
                      value={r.line.qty}
                      onChange={(n) => setQty(r.line, n)}
                      label={r.product.name}
                    />
                    <strong>{money(r.total)}</strong>
                  </div>
                </li>
              ))}
            </ul>
            <button className="addMore" onClick={close}>
              + Add more items
            </button>
            <input
              className="bagNote"
              aria-label="Note for the cook"
              value={note}
              maxLength={150}
              placeholder="Note for the cook (optional)"
              onChange={(e) => setNote(e.target.value)}
            />
          </section>

          <section className="bagCard">
            <Codes
              db={db}
              offer={offer}
              setOffer={setOffer}
              issue={offerIssue}
              saving={priced.coupon}
              subtotal={priced.subtotal}
              notify={notify}
            />
          </section>

          <section className="bagCard billCard">
            <h3>Bill details</h3>
            <dl className="billRows">
              <div>
                <dt>Food and extras</dt>
                <dd>{money(priced.subtotal)}</dd>
              </div>
              {priced.loyalty > 0 && (
                <div className="save">
                  <dt>
                    Loyalty level {db.me.level} ({db.me.discount}% off)
                  </dt>
                  <dd>−{money(priced.loyalty)}</dd>
                </div>
              )}
              {priced.coupon > 0 && (
                <div className="save">
                  <dt>{offer.code}</dt>
                  <dd>−{money(priced.coupon)}</dd>
                </div>
              )}
              {mode === "take" && (
                <div>
                  <dt>Packing</dt>
                  <dd>{priced.packing ? money(priced.packing) : "Free"}</dd>
                </div>
              )}
              {priced.bagFee > 0 && (
                <div>
                  <dt>Carry bag</dt>
                  <dd>{money(priced.bagFee)}</dd>
                </div>
              )}
              {priced.rounding !== 0 && (
                <div>
                  <dt>Round off</dt>
                  <dd>
                    {priced.rounding > 0 ? "+" : "−"}
                    {money(Math.abs(priced.rounding))}
                  </dd>
                </div>
              )}
              <div className="grand">
                <dt>To pay</dt>
                <dd>{money(priced.amount)}</dd>
              </div>
            </dl>
            {saved > 0 && (
              <p className="saved">You’re saving {money(saved)} on this order</p>
            )}
          </section>

          {s.payments.online && s.payments.counter && (
            <section className="bagCard">
              <h3>How will you pay?</h3>
              <div className="payPick" role="radiogroup" aria-label="Payment">
                <button
                  role="radio"
                  aria-checked={payChoice === "online"}
                  onClick={() => setPay("online")}
                >
                  <Smartphone size={22} />
                  <span>
                    <b>Pay now</b>
                    <small>UPI or card</small>
                  </span>
                </button>
                <button
                  role="radio"
                  aria-checked={payChoice === "counter"}
                  onClick={() => setPay("counter")}
                >
                  <Store size={22} />
                  <span>
                    <b>At the counter</b>
                    <small>Cash or UPI</small>
                  </span>
                </button>
              </div>
            </section>
          )}
          {blocked && (
            <p className="errorText">
              Check your previous payment first, or choose “At the counter”.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
