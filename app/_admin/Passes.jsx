// Tiffin passes: who is collecting today, the passes on sale, and everyone
// who holds one.
import { useState } from "react";
import Link from "next/link";
import {
  Plus,
  Pencil,
  Check,
  Utensils,
  ShoppingBag,
  CalendarCheck,
  HandCoins,
  Undo2,
  Hourglass,
  CalendarClock,
  Ticket,
} from "lucide-react";
import { Modal, Toggle, Field, Stepper, SearchBox } from "../_ui/kit";
import {
  PageHead,
  Card,
  Seg,
  Stat,
  Confirm,
  Blank,
  Photo,
  Avatar,
  intent,
  useUnsaved,
} from "./parts";
import { money, pretty, hour12, tokenText } from "../../lib/model.mjs";

function PlanEditor({ ctx, plan, close }) {
  const { db, run, busy, notify } = ctx;
  const [d, setD] = useState(() => ({
    name: "",
    amount: "",
    duration: 30,
    from: "08:00",
    to: "11:00",
    active: true,
    ...plan,
    items: plan.items ? plan.items.map((i) => ({ ...i })) : [],
  }));
  const set = (patch) => setD((old) => ({ ...old, ...patch }));
  const qty = (id) => d.items.find((i) => i.id === id)?.qty || 0;
  // A removed dish still in the pass is listed so that it can be taken out.
  const dishes = db.products.filter((p) => !p.archived || qty(p.id));
  const [leave, question] = useUnsaved(d, close);
  const setQty = (id, n) =>
    set({
      items:
        n <= 0
          ? d.items.filter((i) => i.id !== id)
          : qty(id)
            ? d.items.map((i) => (i.id === id ? { id, qty: n } : i))
            : [...d.items, { id, qty: n }],
    });
  const usual =
    d.items.reduce((s, i) => {
      const p = dishes.find((x) => x.id === i.id);
      return s + (p ? (p.offer || p.price) * i.qty : 0);
    }, 0) * (Number(d.duration) || 0);
  async function save(e) {
    e.preventDefault();
    if (!d.items.length) return notify("Choose at least one dish.");
    const ok = await run(
      {
        ...d,
        action: "plan",
        id: plan.id,
        amount: Number(d.amount),
        duration: Number(d.duration),
      },
      "Pass saved",
    );
    if (ok) close();
  }
  return (
    <Modal
      title={plan.id ? "Edit pass" : "New tiffin pass"}
      close={leave}
      kind="sheet"
      footer={
        <button className="btn wide" form="planForm" disabled={busy}>
          Save pass
        </button>
      }
    >
      <form className="a-editorForm" id="planForm" onSubmit={save}>
        <section>
          <h3>What they get each day</h3>
          <div className="a-planDishes">
            {dishes.map((p) => (
              <div key={p.id} className={qty(p.id) ? "on" : ""}>
                <Photo src={p.image} />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.archived
                      ? "Removed from the menu"
                      : money(p.offer || p.price)}
                  </small>
                </span>
                <Stepper
                  small
                  max={20}
                  value={qty(p.id)}
                  onChange={(n) => setQty(p.id, n)}
                  label={p.name}
                />
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3>Name and price</h3>
          <Field label="Pass name">
            <input
              required
              maxLength={60}
              value={d.name}
              placeholder="e.g. Chai & Samosa Evenings"
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
          <div className="a-pair">
            <Field
              label="Price (₹)"
              hint={usual ? "Without a pass: " + money(usual) : ""}
            >
              <input
                type="number"
                inputMode="numeric"
                min="1"
                required
                value={d.amount}
                onChange={(e) => set({ amount: e.target.value })}
              />
            </Field>
            <Field label="How many days">
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="365"
                required
                value={d.duration}
                onChange={(e) => set({ duration: e.target.value })}
              />
            </Field>
          </div>
        </section>
        <section>
          <h3>Pickup time</h3>
          <div className="a-pair">
            <Field label="From">
              <input
                type="time"
                required
                value={d.from}
                onChange={(e) => set({ from: e.target.value })}
              />
            </Field>
            <Field label="Until">
              <input
                type="time"
                required
                value={d.to}
                onChange={(e) => set({ to: e.target.value })}
              />
            </Field>
          </div>
          <Toggle
            label="On sale"
            checked={d.active}
            onChange={(active) => set({ active })}
          />
        </section>
      </form>
      {question}
    </Modal>
  );
}

const stateOf = (p, today) =>
  p.status === "Cancelled"
    ? "cancelled"
    : p.end < today
      ? "ended"
      : (p.start || p.date) > today
        ? "later"
        : "running";

export default function Passes({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings;
  const [editing, setEditing] = useState(null),
    [query, setQuery] = useState(""),
    [show, setShow] = useState("running"),
    [cancelling, setCancelling] = useState(null),
    [reason, setReason] = useState("");
  const today = db.date;
  const who = (p) => db.users.find((u) => u.id === p.customer);
  const running = db.passes.filter((p) => stateOf(p, today) === "running");
  const q = query.trim().toLowerCase();
  const list = running
    .filter((p) => (who(p)?.name + " " + p.name).toLowerCase().includes(q))
    .sort(
      (a, b) =>
        a.collected.includes(today) - b.collected.includes(today) ||
        a.from.localeCompare(b.from),
    );
  const picked = running.filter((p) => p.collected.includes(today)).length;
  const upcoming = db.passes.filter((p) => stateOf(p, today) === "later").length;
  const holders = db.passes.filter((p) => stateOf(p, today) === show);
  const ticketFor = (p) =>
    db.orders.find(
      (o) => o.pass === p.id && o.date === today && o.status !== "Cancelled",
    );
  const collect = (p, checked, type) =>
    run(
      { action: "collect", id: p.id, date: today, checked, type },
      checked
        ? "Sent to the kitchen for " + (who(p)?.name || "the customer")
        : "Pickup undone",
    );

  return (
    <>
      <PageHead
        title="Tiffin passes"
        hint={
          db.closed
            ? "Closed today. Every running pass has an extra day."
            : "Tick people off as they collect."
        }
      >
        <Link
          className="btn ghost"
          href="/admin/billing"
          onClick={() => (intent.sellPass = true)}
        >
          <HandCoins size={17} /> Sell a pass
        </Link>
        <button className="btn" onClick={() => setEditing({})}>
          <Plus size={18} /> New pass
        </button>
      </PageHead>

      <div className="a-stats">
        <Stat icon={Ticket} label="Running passes" value={running.length} />
        <Stat
          tone="good"
          icon={CalendarCheck}
          label="Collected today"
          value={picked}
        />
        <Stat
          tone={running.length - picked ? "warn" : ""}
          icon={Hourglass}
          label="Yet to collect"
          value={running.length - picked}
        />
        <Stat icon={CalendarClock} label="Start later" value={upcoming} />
      </div>

      <div className="a-grid-wide">
        <Card title="Today’s pickups" hint={picked + " of " + running.length}>
          {running.length > 0 && (
            <i className="a-progress">
              <b style={{ width: (picked / running.length) * 100 + "%" }} />
            </i>
          )}
          {running.length > 5 && (
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="Find a person"
            />
          )}
          <ul className="a-pickups">
            {list.map((p) => {
              const got = p.collected.includes(today);
              const ticket = ticketFor(p);
              const name = who(p)?.name || "Customer";
              return (
                <li key={p.id} className={got ? "got" : ""}>
                  <Avatar name={name} size={46} />
                  <div>
                    <b>{name}</b>
                    <p>
                      {p.items.map((i) => i.qty + " × " + i.name).join(", ")}
                    </p>
                    <small>
                      {hour12(p.from)} to {hour12(p.to)} · ends {pretty(p.end)}
                      {who(p)?.phone ? " · " + who(p).phone : ""}
                    </small>
                  </div>
                  <span className="a-pickActions">
                    {got ? (
                      <>
                        <em>
                          <Check size={16} strokeWidth={3} />
                          {ticket
                            ? "Token " + tokenText(ticket.token)
                            : "Collected"}
                        </em>
                        <button
                          className="btn text"
                          aria-label={"Undo pickup for " + name}
                          disabled={busy || db.closed}
                          onClick={() => collect(p, false)}
                        >
                          <Undo2 size={15} /> Undo
                        </button>
                      </>
                    ) : (
                      <>
                        {s.types.eat && (
                          <button
                            className="btn small green"
                            aria-label={name + " is collecting to eat here"}
                            disabled={busy || db.closed}
                            onClick={() => collect(p, true, "eat")}
                          >
                            <Utensils size={15} /> Eat here
                          </button>
                        )}
                        {s.types.take && (
                          <button
                            className="btn small ghost"
                            aria-label={name + " is collecting as takeaway"}
                            disabled={busy || db.closed}
                            onClick={() => collect(p, true, "take")}
                          >
                            <ShoppingBag size={15} /> Takeaway
                          </button>
                        )}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {!list.length && (
            <Blank icon={CalendarCheck} title="No pickups today">
              <p>{q ? "No one matches that." : "Passes you sell show here."}</p>
            </Blank>
          )}
        </Card>

        <Card title="Passes on sale">
          <ul className="a-plans">
            {db.plans.map((p) => (
              <li key={p.id} className={p.active ? "" : "off"}>
                <div>
                  <span className="a-planShots">
                    {p.items.slice(0, 3).map((it) => (
                      <Photo
                        key={it.id}
                        src={db.products.find((x) => x.id === it.id)?.image}
                      />
                    ))}
                  </span>
                  <span>
                    <b>{p.name}</b>
                    <small>
                      {p.duration} days · {hour12(p.from)} to {hour12(p.to)}
                    </small>
                  </span>
                </div>
                <footer>
                  <strong>{money(p.amount)}</strong>
                  <Toggle
                    label={p.active ? "On sale" : "Hidden"}
                    checked={p.active}
                    disabled={busy}
                    onChange={(active) =>
                      run(
                        { ...p, action: "plan", active },
                        p.name + (active ? " is on sale" : " is hidden"),
                      )
                    }
                  />
                  <button
                    className="iconBtn"
                    aria-label={"Edit " + p.name}
                    onClick={() => setEditing(p)}
                  >
                    <Pencil size={16} />
                  </button>
                </footer>
              </li>
            ))}
          </ul>
          {!db.plans.length && (
            <Blank title="No passes yet">
              <button className="btn" onClick={() => setEditing({})}>
                Create one
              </button>
            </Blank>
          )}
        </Card>
      </div>

      <Card
        title="Everyone with a pass"
        action={
          <Seg
            value={show}
            onChange={setShow}
            label="Which passes"
            items={[
              ["running", "Running"],
              ["later", "Later"],
              ["ended", "Ended"],
              ["cancelled", "Cancelled"],
            ]}
          />
        }
      >
        {holders.length ? (
          <ul className="a-holders">
            {holders.map((p) => (
              <li key={p.id}>
                <Avatar name={who(p)?.name || "Customer"} />
                <span>
                  <b>{who(p)?.name || "Customer"}</b>
                  <small>
                    {p.name} · {pretty(p.start || p.date)} to {pretty(p.end)}
                  </small>
                </span>
                <strong>{money(p.amount)}</strong>
                {show === "cancelled" ? (
                  <em
                    className={
                      "a-status " + (p.refund === "due" ? "soon" : "off")
                    }
                  >
                    {p.refund === "due"
                      ? "Refund due"
                      : p.refund === "done"
                        ? "Refunded"
                        : "Cancelled"}
                  </em>
                ) : show === "ended" ? (
                  <em className="a-status off">Ended</em>
                ) : (
                  <button
                    className="btn text danger"
                    aria-label={"Cancel pass of " + (who(p)?.name || "customer")}
                    onClick={() => {
                      setReason("");
                      setCancelling(p);
                    }}
                  >
                    Cancel pass
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="a-quiet">None here.</p>
        )}
      </Card>

      {editing && (
        <PlanEditor ctx={ctx} plan={editing} close={() => setEditing(null)} />
      )}
      {cancelling && (
        <Confirm
          title="Cancel this pass?"
          yes="Cancel pass"
          busy={busy}
          close={() => setCancelling(null)}
          onYes={async () => {
            if (
              await run(
                { action: "cancel", id: cancelling.id, reason },
                "Pass cancelled",
              )
            )
              setCancelling(null);
          }}
        >
          <p>
            {who(cancelling)?.name || "The customer"} can no longer collect{" "}
            {cancelling.name}.
            {cancelling.paid && cancelling.amount > 0
              ? " " +
                money(cancelling.amount) +
                " will be listed under refunds to give."
              : ""}
          </p>
          <input
            value={reason}
            maxLength={100}
            aria-label="Reason"
            placeholder="Reason (optional)"
            onChange={(e) => setReason(e.target.value)}
          />
        </Confirm>
      )}
    </>
  );
}
