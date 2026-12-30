// The screen that stays up all day: new orders, what is cooking, and what is
// waiting to go out. One big button on every order moves it on.
import { useEffect, useRef, useState } from "react";
import {
  Printer,
  Undo2,
  X,
  Banknote,
  QrCode,
  CreditCard,
  BellRing,
  Flame,
  PackageCheck,
  ShoppingBag,
  Utensils,
  Clock,
  Check,
  CircleCheckBig,
  ArrowRight,
  Ticket as TicketIcon,
  CalendarDays,
} from "lucide-react";
import { Modal, Receipt, printNode, SearchBox, Qr } from "../_ui/kit";
import { PageHead, Seg, Blank, useFlip, useMedia } from "./parts";
import Refunds from "./Refunds";
import { money, time, tokenText, flow, pretty } from "../../lib/model.mjs";
import { kitchenOrders } from "../../lib/pricing.mjs";
import { upiLink } from "../../lib/qr.mjs";

const lanes = [
  {
    key: "New",
    title: "New",
    action: "Start cooking",
    next: "Preparing",
    icon: BellRing,
    next_icon: Flame,
    empty: "New orders show up here by themselves.",
  },
  {
    key: "Preparing",
    title: "Cooking",
    action: "Mark ready",
    next: "Ready",
    icon: Flame,
    next_icon: PackageCheck,
    empty: "Nothing on the stove.",
  },
  {
    key: "Ready",
    title: "Ready",
    action: "Handed over",
    next: "Completed",
    icon: PackageCheck,
    next_icon: CircleCheckBig,
    empty: "Nothing waiting to be picked up.",
  },
];
const reasons = ["Out of stock", "Customer asked", "Duplicate order"];
const ways = [
  ["Cash", Banknote],
  ["UPI", QrCode],
  ["Card", CreditCard],
];
const said = {
  Preparing: "is cooking",
  Ready: "is ready and on the token board",
  Completed: "is handed over",
};

const span = (mins) =>
  mins < 60
    ? mins + " min"
    : mins < 1440
      ? Math.floor(mins / 60) + "h " + (mins % 60) + "m"
      : Math.floor(mins / 1440) + "d";

function Order({ o, lane, who, now, busy, act }) {
  const since = o.status === "Ready" ? o.times?.Ready || o.created : o.created;
  const mins = Math.max(0, Math.round((now - since) / 60000));
  const late =
    o.status === "Ready" ? "" : mins >= 15 ? "late" : mins >= 8 ? "slow" : "";
  const fresh = o.status === "New" && now - o.created < 120000;
  const at = flow.indexOf(o.status);
  const waitsForMoney = lane.next === "Completed" && !o.paid;
  const Way = o.type === "take" ? ShoppingBag : Utensils;
  const Next = lane.next_icon;
  return (
    <article
      className={"a-order " + lane.key + (fresh ? " fresh" : "")}
      data-flip={o.id}
      aria-label={"Token " + tokenText(o.token)}
    >
      <header>
        <div className="a-token">
          <small>Token</small>
          <strong>{tokenText(o.token)}</strong>
        </div>
        <div className="a-orderMeta">
          <span className={"a-way " + o.type}>
            <Way size={16} />
            {o.type === "take" ? "Takeaway" : "Eat here"}
            {o.table ? " · Table " + o.table : ""}
          </span>
          <span className={"a-timer " + late} title={"Ordered " + time(o.created)}>
            <Clock size={14} />
            {o.status === "Ready" ? "Ready " + span(mins) : span(mins)}
          </span>
        </div>
      </header>
      <p className="a-orderWho">
        {who} ·{" "}
        {o.pass
          ? "Tiffin pass"
          : o.channel === "online"
            ? "Phone order"
            : "Counter"}
      </p>
      <ul className="a-orderItems">
        {o.items.map((i, n) => (
          <li key={n}>
            <b>{i.qty}</b>
            <div>
              <span>{i.name}</span>
              {(i.options?.length > 0 || i.note) && (
                <p>
                  {i.options?.map((x) => (
                    <em key={x.id}>{x.name}</em>
                  ))}
                  {i.note && <em className="note">“{i.note}”</em>}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {o.note && <p className="a-cookNote">“{o.note}”</p>}
      {o.paid ? (
        <p className="a-paidLine">
          {o.pass ? <TicketIcon size={15} /> : <Check size={15} />}
          {o.pass
            ? "Paid with a tiffin pass"
            : money(o.amount) + " paid by " + o.method}
        </p>
      ) : (
        <div className="a-due">
          <p>
            <span>Payment due</span>
            <b>{money(o.amount)}</b>
          </p>
          <div>
            {ways.map(([method, Icon]) => (
              <button
                key={method}
                disabled={busy}
                aria-label={"Collect " + money(o.amount) + " by " + method}
                onClick={() => act.pay(o, method)}
              >
                <Icon size={17} /> {method}
              </button>
            ))}
          </div>
        </div>
      )}
      <footer>
        <button
          className={
            "btn wide a-advance " +
            (lane.next === "Ready"
              ? "green"
              : lane.next === "Completed"
                ? "teal"
                : "")
          }
          disabled={busy || waitsForMoney}
          onClick={() => act.move(o, lane.next)}
        >
          <Next size={19} />
          {waitsForMoney ? "Take payment first" : lane.action}
          {!waitsForMoney && <ArrowRight size={18} className="go" />}
        </button>
        <div className="a-orderTools">
          {at > 0 && (
            <button
              disabled={busy}
              aria-label={"Move token " + tokenText(o.token) + " back a step"}
              onClick={() => act.back(o, flow[at - 1])}
            >
              <Undo2 size={15} /> Back a step
            </button>
          )}
          <button
            aria-label={"Print slip for token " + tokenText(o.token)}
            onClick={() => act.show(o)}
          >
            <Printer size={15} /> Slip
          </button>
          <button
            className="danger"
            aria-label={"Cancel token " + tokenText(o.token)}
            onClick={() => act.cancel(o)}
          >
            <X size={15} /> Cancel
          </button>
        </div>
      </footer>
    </article>
  );
}

export default function Kitchen({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings;
  const [view, setView] = useState("live"),
    [tab, setTab] = useState("New"),
    [now, setNow] = useState(Date.now()),
    [cancelling, setCancelling] = useState(null),
    [reason, setReason] = useState(""),
    [shown, setShown] = useState(null),
    [upi, setUpi] = useState(null),
    [date, setDate] = useState(db.date),
    [query, setQuery] = useState("");
  const paper = useRef(),
    swipe = useRef(null);
  const narrow = useMedia("(max-width: 899px)");
  const board = useFlip();
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => setNow(Date.now()), [db]);

  const who = (o) =>
    db.users.find((u) => u.id === o.customer)?.name || o.guest || "Walk-in";
  const open = kitchenOrders(db.orders, db.date);
  const inLane = (key) =>
    open.filter((o) => o.status === key).sort((a, b) => a.created - b.created);
  const done = db.orders.filter(
    (o) => o.date === db.date && o.status === "Completed",
  ).length;

  const act = {
    move: (o, next) =>
      run(
        { action: "status", id: o.id, status: next },
        "Token " + tokenText(o.token) + " " + said[next],
      ),
    back: (o, previous) =>
      run(
        { action: "status", id: o.id, status: previous },
        "Token " + tokenText(o.token) + " moved back",
      ),
    pay: (o, method) =>
      method === "UPI" && s.upi
        ? setUpi(o)
        : run(
            { action: "pay", id: o.id, method },
            money(o.amount) + " collected by " + method,
          ),
    show: setShown,
    cancel: (o) => {
      setReason("");
      setCancelling(o);
    },
  };

  // A sideways flick moves between the three lists on a phone.
  const flick = narrow && {
    onTouchStart: (e) =>
      (swipe.current = [e.touches[0].clientX, e.touches[0].clientY]),
    onTouchEnd: (e) => {
      if (!swipe.current) return;
      const dx = e.changedTouches[0].clientX - swipe.current[0],
        dy = e.changedTouches[0].clientY - swipe.current[1];
      swipe.current = null;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      const i = lanes.findIndex((l) => l.key === tab) + (dx < 0 ? 1 : -1);
      if (lanes[i]) setTab(lanes[i].key);
    },
  };

  const history = db.orders
    .filter((o) => o.date === date)
    .filter((o) =>
      (
        tokenText(o.token) +
        " " +
        who(o) +
        " " +
        o.items.map((i) => i.name).join(" ")
      )
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.token - a.token);
  const taken = history
    .filter((o) => o.paid && o.status !== "Cancelled")
    .reduce((t, o) => t + o.amount, 0);

  return (
    <>
      <PageHead
        title="Kitchen"
        hint={done + (done === 1 ? " order" : " orders") + " handed over today"}
      >
        <Seg
          value={view}
          onChange={setView}
          label="Kitchen view"
          items={[
            ["live", "Live orders"],
            ["history", "Past orders"],
          ]}
        />
      </PageHead>

      <Refunds ctx={ctx} compact={view === "live"} />

      {view === "live" ? (
        <>
          {narrow && (
            <div className="a-laneTabs">
              <Seg
                value={tab}
                onChange={setTab}
                label="Order stage"
                items={lanes.map((l) => {
                  const n = inLane(l.key).length;
                  return [
                    l.key,
                    <>
                      {l.title}
                      <b key={n} className={"a-count " + l.key}>
                        {n}
                      </b>
                    </>,
                  ];
                })}
              />
            </div>
          )}
          <div className="a-board" ref={board} {...(flick || {})}>
            {lanes
              .filter((l) => !narrow || l.key === tab)
              .map((lane) => {
                const list = inLane(lane.key);
                return (
                  <section
                    key={lane.key}
                    className={"a-lane " + lane.key}
                    aria-label={lane.title + " orders"}
                  >
                    {!narrow && (
                      <h2>
                        <lane.icon size={19} />
                        {lane.title}
                        <b key={list.length}>{list.length}</b>
                      </h2>
                    )}
                    {list.map((o) => (
                      <Order
                        key={o.id}
                        o={o}
                        lane={lane}
                        who={who(o)}
                        now={now}
                        busy={busy}
                        act={act}
                      />
                    ))}
                    {!list.length && (
                      <div className="a-laneEmpty">
                        <lane.icon size={30} strokeWidth={1.6} />
                        <p>{lane.empty}</p>
                      </div>
                    )}
                  </section>
                );
              })}
          </div>
        </>
      ) : (
        <section className="a-card a-history">
          <div className="a-toolRow">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="Token, name or dish"
            />
            <label className="a-datePick">
              <CalendarDays size={18} />
              <input
                type="date"
                aria-label="Day"
                value={date}
                max={db.date}
                onChange={(e) => setDate(e.target.value || db.date)}
              />
            </label>
          </div>
          <p className="a-quiet">
            {pretty(date)}: {history.length}{" "}
            {history.length === 1 ? "order" : "orders"}, {money(taken)} collected
          </p>
          {history.length ? (
            <ul className="a-pastList">
              {history.map((o) => (
                <li key={o.id}>
                  <button onClick={() => setShown(o)}>
                    <strong>{tokenText(o.token)}</strong>
                    <span>
                      <b>{who(o)}</b>
                      <small>
                        {o.items.map((i) => i.qty + " × " + i.name).join(", ")}
                      </small>
                      {o.reason && (
                        <small className="why">Cancelled: {o.reason}</small>
                      )}
                    </span>
                    <time>{time(o.created)}</time>
                    <span className="a-pastEnd">
                      <b>{money(o.amount)}</b>
                      <em className={"a-state " + o.status}>
                        {o.status === "Preparing" ? "Cooking" : o.status}
                      </em>
                      {!o.paid && o.status !== "Cancelled" && (
                        <em className="a-state due">Unpaid</em>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Blank icon={CalendarDays} title="No orders found">
              <p>Try another day or clear the search.</p>
            </Blank>
          )}
        </section>
      )}

      {cancelling && (
        <Modal
          title={"Cancel token " + tokenText(cancelling.token) + "?"}
          close={() => setCancelling(null)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              await run(
                { action: "cancel", id: cancelling.id, reason },
                "Order cancelled",
              );
              setCancelling(null);
            }}
          >
            <p className="a-label">Why? (optional)</p>
            <div className="a-chips">
              {reasons.map((r) => (
                <button
                  type="button"
                  key={r}
                  aria-pressed={reason === r}
                  onClick={() => setReason(reason === r ? "" : r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              value={reason}
              maxLength={100}
              aria-label="Reason"
              placeholder="Or type a reason"
              onChange={(e) => setReason(e.target.value)}
            />
            {cancelling.paid && cancelling.amount > 0 && (
              <p className="a-warn">
                {money(cancelling.amount)} was already paid. It will be listed
                under “Refunds to give”.
              </p>
            )}
            {cancelling.pass && (
              <p className="a-warn">
                This is a tiffin pass pickup. The holder can collect again
                today.
              </p>
            )}
            <div className="a-pairButtons">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setCancelling(null)}
              >
                Keep order
              </button>
              <button className="btn danger" disabled={busy}>
                Cancel order
              </button>
            </div>
          </form>
        </Modal>
      )}
      {upi && (
        <Modal
          title={"Collect " + money(upi.amount)}
          eyebrow={"Token " + tokenText(upi.token)}
          close={() => setUpi(null)}
        >
          <div className="stack a-middle">
            <div className="a-qr">
              <Qr
                size={220}
                label="UPI payment code"
                text={upiLink({
                  upi: s.upi,
                  payee: s.payee || s.name,
                  amount: upi.amount,
                  note: "Token " + tokenText(upi.token),
                })}
              />
            </div>
            <b>{s.upi}</b>
            <p className="a-quiet">
              Check the money reached your UPI app before you confirm.
            </p>
            <button
              className="btn wide green"
              disabled={busy}
              onClick={async () => {
                await run(
                  { action: "pay", id: upi.id, method: "UPI" },
                  money(upi.amount) + " collected by UPI",
                );
                setUpi(null);
              }}
            >
              <Check size={18} /> Money received
            </button>
          </div>
        </Modal>
      )}
      {shown && (
        <Modal
          title={"Token " + tokenText(shown.token)}
          close={() => setShown(null)}
          footer={
            <button
              className="btn wide"
              onClick={() => printNode(paper.current, "receipt")}
            >
              <Printer size={17} /> Print slip
            </button>
          }
        >
          <Receipt order={shown} settings={s} innerRef={paper} />
        </Modal>
      )}
    </>
  );
}
