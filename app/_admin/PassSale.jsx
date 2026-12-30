// Selling a tiffin pass over the counter, for when the customer pays in person.
import { useRef, useState } from "react";
import {
  Check,
  UserRound,
  ChevronRight,
  CalendarCheck,
  Printer,
  Banknote,
  QrCode,
  CreditCard,
  Clock,
} from "lucide-react";
import { Modal, Qr, printNode } from "../_ui/kit";
import { Blank, Photo, Avatar } from "./parts";
import { Choices, toggleChoice } from "./QuickPick";
import PickCustomer from "./PickCustomer";
import { money, pretty, hour12 } from "../../lib/model.mjs";
import {
  defaultSelection,
  groupsFor,
  selectionProblem,
  passEnd,
  openDay,
} from "../../lib/pricing.mjs";
import { upiLink } from "../../lib/qr.mjs";

const ways = [
  ["Cash", Banknote],
  ["UPI", QrCode],
  ["Card", CreditCard],
];

export default function PassSale({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings;
  const plans = db.plans.filter((p) => p.active);
  const [planId, setPlanId] = useState(plans[0]?.id || ""),
    [who, setWho] = useState(""),
    [method, setMethod] = useState("Cash"),
    [picks, setPicks] = useState({}),
    [picking, setPicking] = useState(false),
    [done, setDone] = useState(null);
  const paper = useRef();
  const plan = plans.find((p) => p.id === planId) || null;
  const customer = db.users.find((u) => u.id === who);
  // A pass covers free choices only.
  const free = db.groups.map((g) => ({
    ...g,
    options: g.options.filter((o) => !o.price),
  }));
  const dishes = (plan?.items || [])
    .map((it) => ({
      it,
      product: db.products.find((p) => p.id === it.id && !p.archived),
    }))
    .filter((d) => d.product);
  const chosen = (p) => picks[p.id] ?? defaultSelection(p, free);
  const problem = dishes
    .map((d) =>
      picks[d.product.id]
        ? selectionProblem(d.product, free, picks[d.product.id])
        : null,
    )
    .find(Boolean);
  const start = openDay(s.hours, db.date);
  const has =
    customer &&
    plan &&
    db.passes.find(
      (p) =>
        p.customer === customer.id &&
        p.plan === plan.id &&
        p.status !== "Cancelled" &&
        p.end >= db.date,
    );

  async function sell() {
    const choices = Object.fromEntries(
      dishes
        .filter((d) => picks[d.product.id])
        .map((d) => [d.product.id, picks[d.product.id]]),
    );
    const result = await run({
      action: "counter",
      plan: plan.id,
      customer: who,
      method,
      amount: plan.amount,
      choices,
    });
    if (result?.receipt) {
      setDone({ pass: result.receipt, name: customer?.name });
      setWho("");
      setPicks({});
      setMethod("Cash");
    }
  }

  if (!plans.length)
    return (
      <section className="a-card">
        <Blank icon={CalendarCheck} title="No passes on sale">
          <p>Create a tiffin pass under Passes, then sell it here.</p>
        </Blank>
      </section>
    );

  return (
    <div className="a-passSale">
      <div className="a-planPick" role="radiogroup" aria-label="Which pass">
        {plans.map((p) => (
          <button
            key={p.id}
            role="radio"
            aria-checked={p.id === planId}
            data-reveal=""
            onClick={() => {
              setPlanId(p.id);
              setPicks({});
            }}
          >
            <span className="a-planShots">
              {p.items.slice(0, 3).map((it) => (
                <Photo
                  key={it.id}
                  src={db.products.find((x) => x.id === it.id)?.image}
                />
              ))}
            </span>
            <span className="a-planText">
              <b>{p.name}</b>
              <small>
                {p.duration} days · pickup {hour12(p.from)} to {hour12(p.to)}
              </small>
              <strong>{money(p.amount)}</strong>
            </span>
            <i>
              <Check size={16} strokeWidth={3} />
            </i>
          </button>
        ))}
      </div>

      <section className="a-card a-sale" data-reveal="">
        <h2>Sell this pass</h2>
        <button className="a-whoBig" onClick={() => setPicking(true)}>
          {customer ? (
            <Avatar name={customer.name} />
          ) : (
            <span className="a-avatar walk">
              <UserRound size={19} />
            </span>
          )}
          <span>
            <b>{customer ? customer.name : "Choose the customer"}</b>
            <small>
              {customer
                ? customer.phone || customer.email
                : "A pass needs a customer account"}
            </small>
          </span>
          <ChevronRight size={18} />
        </button>
        {has && (
          <p className="a-warn">
            They already have this pass until {pretty(has.end)}.
          </p>
        )}

        {dishes.map(({ it, product }) => {
          const groups = groupsFor(product, free);
          return (
            <div className="a-passDish" key={it.id}>
              <p>
                <b>{it.qty} ×</b> {product.name} <small>every day</small>
              </p>
              <Choices
                groups={groups}
                picks={chosen(product)}
                onPick={(g, id) =>
                  setPicks((all) => ({
                    ...all,
                    [product.id]: toggleChoice(chosen(product), g, id),
                  }))
                }
              />
            </div>
          );
        })}

        {plan && (
          <p className="a-passDates">
            <Clock size={16} />
            First pickup {pretty(start)}, last pickup{" "}
            {pretty(passEnd(s.hours, start, plan.duration))}
          </p>
        )}

        <div className="a-ways three" role="group" aria-label="Payment">
          {ways.map(([key, Icon]) => (
            <button
              key={key}
              aria-pressed={method === key}
              onClick={() => setMethod(key)}
            >
              <Icon size={20} />
              {key}
            </button>
          ))}
        </div>
        {method === "UPI" && s.upi && plan && (
          <div className="a-upi">
            <Qr
              size={170}
              label="UPI payment code"
              text={upiLink({
                upi: s.upi,
                payee: s.payee || s.name,
                amount: plan.amount,
                note: "Tiffin pass",
              })}
            />
            <small>
              Scan to pay {money(plan.amount)} · {s.upi}
            </small>
          </div>
        )}
        {problem && <p className="errorText">{problem}</p>}
        <button
          className="btn wide a-charge"
          disabled={busy || db.closed || !plan || !customer || !!problem}
          onClick={sell}
        >
          <span>
            {db.closed
              ? "Stall closed today"
              : !customer
                ? "Choose a customer first"
                : "Money taken, sell pass"}
          </span>
          {plan && <b>{money(plan.amount)}</b>}
        </button>
      </section>

      {picking && (
        <PickCustomer
          users={db.users}
          walkIn={false}
          close={() => setPicking(false)}
          choose={(id) => {
            setWho(id);
            setPicking(false);
          }}
        />
      )}
      {done && (
        <Modal
          title="Pass sold"
          close={() => setDone(null)}
          footer={
            <div className="a-pairButtons">
              <button
                className="btn ghost"
                onClick={() => printNode(paper.current, "receipt")}
              >
                <Printer size={16} /> Print slip
              </button>
              <button className="btn" onClick={() => setDone(null)}>
                Done
              </button>
            </div>
          }
        >
          <div className="a-stub">
            <span>
              <CalendarCheck size={30} />
            </span>
            <strong>{done.name}</strong>
            <p>First pickup is {pretty(done.pass.start)}.</p>
          </div>
          <div className="receipt" ref={paper}>
            <b>{s.name}</b>
            <span>{s.location}</span>
            <hr />
            <strong>TIFFIN PASS</strong>
            <span>{done.pass.name}</span>
            <span>{done.name}</span>
            <hr />
            {done.pass.items.map((i) => (
              <p key={i.id}>
                <span>
                  {i.qty} × {i.name}
                </span>
                <span>daily</span>
              </p>
            ))}
            <p>
              <span>Pickup</span>
              <span>
                {hour12(done.pass.from)} to {hour12(done.pass.to)}
              </span>
            </p>
            <p>
              <span>From</span>
              <span>{pretty(done.pass.start)}</span>
            </p>
            <p>
              <span>Until</span>
              <span>{pretty(done.pass.end)}</span>
            </p>
            <hr />
            <p className="grand">
              <span>PAID</span>
              <span>{money(done.pass.amount)}</span>
            </p>
            <span>{done.pass.method}</span>
          </div>
        </Modal>
      )}
    </div>
  );
}
