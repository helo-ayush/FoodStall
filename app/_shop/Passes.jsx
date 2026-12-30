// Prepaid meal passes: one tick for every day collected.
import { useState } from "react";
import { Clock3, Check, CalendarCheck, CalendarDays } from "lucide-react";
import { Modal } from "../_ui/kit";
import { ChoiceGroup, toggle } from "./Customize";
import { money, pretty, shift, hour12 } from "../../lib/model.mjs";
import {
  price,
  groupsFor,
  defaultSelection,
  selectionProblem,
} from "../../lib/pricing.mjs";

// A pass covers each dish with its free choices, so those are asked before
// paying. Choices with only one answer are not worth a question.
function freeGroups(db) {
  return db.groups.map((g) => ({
    ...g,
    options: g.options.filter((o) => !o.price),
  }));
}
function asks(dish, free) {
  return groupsFor(dish, free).filter(
    (g) => g.options.length > (g.kind === "one" ? 1 : 0),
  );
}

function PassChoices({ db, plan, dishes, close, pay, busy }) {
  const free = freeGroups(db);
  const [picks, setPicks] = useState(() =>
    Object.fromEntries(dishes.map((d) => [d.id, defaultSelection(d, free)])),
  );
  const problem = dishes
    .map((d) => selectionProblem(d, free, picks[d.id]))
    .find(Boolean);
  return (
    <Modal
      title="How do you like it?"
      close={close}
      kind="sheet"
      footer={
        <>
          {problem && <p className="errorText">{problem}</p>}
          <button
            className="btn wide"
            disabled={busy || !!problem}
            onClick={() => pay(picks)}
          >
            Pay {money(plan.amount)}
          </button>
        </>
      }
    >
      <p className="passAsk">
        This is how {plan.name} is made for you every day.
      </p>
      {dishes.map((d) => {
        const groups = asks(d, free);
        if (!groups.length) return null;
        return (
          <section key={d.id}>
            <h3 className="passDish">{d.name}</h3>
            {groups.map((g) => (
              <ChoiceGroup
                key={g.id}
                g={g}
                name={d.id + g.id}
                picks={picks[d.id]}
                choose={(group, id) =>
                  setPicks((all) => ({
                    ...all,
                    [d.id]: toggle(all[d.id], group, id),
                  }))
                }
              />
            ))}
          </section>
        );
      })}
    </Modal>
  );
}

function PassCard({ p, today, closed }) {
  const start = p.start || p.date;
  const cancelled = p.status === "Cancelled";
  const days = Array.from({ length: p.duration + p.credits.length }, (_, i) =>
    shift(start, i),
  );
  const state = (d) =>
    p.collected.includes(d)
      ? "got"
      : p.credits.includes(d)
        ? "holiday"
        : d < today
          ? "missed"
          : d === today
            ? "due"
            : "";
  return (
    <article className={"myPass" + (cancelled ? " off" : "")} data-reveal>
      <header>
        <div>
          <h3>{p.name}</h3>
          <small>
            {p.items.map((i) => i.qty + " × " + i.name).join(", ")} ·{" "}
            {hour12(p.from)} to {hour12(p.to)}
          </small>
        </div>
        <span className={"stamp" + (cancelled ? "" : " green")}>
          {cancelled
            ? p.refund === "done"
              ? "Cancelled, refunded"
              : "Cancelled"
            : p.end < today
              ? "Ended"
              : start > today
                ? start === shift(today, 1)
                  ? "From tomorrow"
                  : "From " + pretty(start)
                : p.collected.includes(today)
                  ? "Collected today"
                  : closed
                    ? "Closed today"
                    : "Pick up today"}
        </span>
      </header>
      {cancelled ? (
        <p>
          {p.reason}
          {p.refund === "due" ? " Your money will be refunded." : ""}
        </p>
      ) : (
        <>
          <ol>
            {days.map((d, i) => (
              <li
                key={d}
                className={state(d)}
                title={pretty(d) + (state(d) ? " · " + state(d) : "")}
              >
                {state(d) === "got" ? <Check size={14} /> : i + 1}
              </li>
            ))}
          </ol>
          <footer>
            <span>
              {p.collected.length} of {p.duration} collected
            </span>
            <span>
              {pretty(start)} to {pretty(p.end)}
            </span>
          </footer>
        </>
      )}
    </article>
  );
}

export default function Passes({ ctx, buy }) {
  const { db, busy } = ctx;
  const [asking, setAsking] = useState(null);
  function get(plan, dishes) {
    const free = freeGroups(db);
    if (db.me && dishes.some((d) => asks(d, free).length))
      return setAsking({ plan, dishes });
    buy(plan);
  }
  // Up to three photographs of what the plans serve, for the top of the page.
  const art = [
    ...new Set(
      db.plans
        .flatMap((plan) => plan.items)
        .map((i) => db.products.find((p) => p.id === i.id)?.image)
        .concat(db.products.filter((p) => p.best).map((p) => p.image))
        .filter((src) => src && !/svg$/.test(src)),
    ),
  ].slice(0, 3);
  return (
    <div className="wrap">
      <section className="passHero">
        <div>
          <span className="stamp">
            <CalendarCheck size={13} /> Meal pass
          </span>
          <h1>
            Eat every day. <em>Pay once.</em>
          </h1>
          <p>
            Pick a plan, collect your food daily at the stall. It starts the
            next day we are open. A day you skip isn’t refunded, and if the
            stall shuts you get the day back.
          </p>
        </div>
        <div className="passArt" aria-hidden="true">
          {art.map((src) => (
            <img key={src} src={src} alt="" />
          ))}
        </div>
      </section>
      {db.passes.map((p) => (
        <PassCard
          key={p.id}
          p={p}
          today={db.date}
          closed={db.closed || db.state.reason === "off"}
        />
      ))}
      <div className="planGrid">
        {db.plans.map((plan) => {
          const dishes = plan.items
            .map((i) => ({
              ...db.products.find((p) => p.id === i.id),
              qty: i.qty,
            }))
            .filter((d) => d.id);
          const usual =
            dishes.reduce((s, d) => s + price(d) * d.qty, 0) * plan.duration;
          // A photograph reads better across the card than a drawing.
          const lead = dishes
            .filter((d) => d.image)
            .sort((a, b) => /svg$/.test(a.image) - /svg$/.test(b.image))[0];
          return (
            <article className="planCard" key={plan.id} data-reveal>
              <div className="planPhoto">
                {lead && <img src={lead.image} alt="" />}
                {usual > plan.amount && (
                  <span className="badge save">
                    Save {money(usual - plan.amount)}
                  </span>
                )}
              </div>
              <div className="planText">
                <h3>{plan.name}</h3>
                <p>{dishes.map((d) => d.qty + " × " + d.name).join(" + ")}</p>
                <ul>
                  <li>
                    <CalendarDays size={15} /> {plan.duration} days
                  </li>
                  <li>
                    <Clock3 size={15} /> {hour12(plan.from)} to{" "}
                    {hour12(plan.to)}
                  </li>
                </ul>
                <div className="planPrice">
                  <b>{money(plan.amount)}</b>
                  {usual > plan.amount && <del>{money(usual)}</del>}
                  <small>
                    {money(Math.round(plan.amount / plan.duration))} a day
                  </small>
                </div>
                {db.settings.payments.online ? (
                  <button
                    className="btn wide"
                    disabled={busy}
                    onClick={() => get(plan, dishes)}
                  >
                    Get this pass
                  </button>
                ) : (
                  <p className="passAtCounter">Buy this pass at the counter</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!db.plans.length && (
        <div className="empty">
          <span>
            <CalendarCheck size={40} />
          </span>
          <h3>No passes on sale right now</h3>
        </div>
      )}
      {asking && (
        <PassChoices
          db={db}
          {...asking}
          busy={busy}
          close={() => setAsking(null)}
          pay={(choices) => {
            setAsking(null);
            buy(asking.plan, choices);
          }}
        />
      )}
    </div>
  );
}
