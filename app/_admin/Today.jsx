// The day at a glance: money, orders, what sells, and the switches that open
// or shut the stall.
import { useRef, useState } from "react";
import Link from "next/link";
import {
  Download,
  Printer,
  DoorClosed,
  DoorOpen,
  Wallet,
  ShoppingBag,
  Hourglass,
  Utensils,
  BellRing,
  Flame,
  PackageCheck,
  CalendarCheck,
  Clock,
  TrendingUp,
  CalendarDays,
  Trophy,
  CirclePlus,
  CreditCard,
  PackageOpen,
  Store,
  ChevronRight,
  Banknote,
  QrCode,
  Globe,
  TicketPercent,
} from "lucide-react";
import { Modal, printNode, downloadCsv, describe } from "../_ui/kit";
import {
  PageHead,
  Card,
  Stat,
  Seg,
  Confirm,
  Bars,
  RankBars,
  Photo,
  Blank,
  sum,
} from "./parts";
import Refunds from "./Refunds";
import { kitchenOrders } from "../../lib/pricing.mjs";
import {
  money,
  shift,
  pretty,
  time,
  tokenText,
  hour12,
} from "../../lib/model.mjs";

const hourOf = (stamp) => new Date(stamp + 19800000).getUTCHours();
const clock = (h) => (h % 12 || 12) + (h < 12 ? "am" : "pm");
const weekday = (date) =>
  new Date(date).toLocaleDateString("en-IN", {
    weekday: "short",
    timeZone: "UTC",
  });
const payIcon = {
  Cash: Banknote,
  UPI: QrCode,
  Card: CreditCard,
  Online: Globe,
  Coupon: TicketPercent,
};

function tally(orders, most = 6) {
  const dishes = {},
    extras = {};
  for (const o of orders)
    for (const i of o.items) {
      const d = (dishes[i.id] ||= {
        label: i.name,
        image: i.image,
        value: 0,
        amount: 0,
      });
      d.value += i.qty;
      d.amount += (i.unit ?? i.price) * i.qty;
      for (const x of i.options || []) {
        const e = (extras[x.id] ||= { label: x.name, value: 0, amount: 0 });
        e.value += i.qty;
        e.amount += x.price * i.qty;
      }
    }
  const rank = (map) =>
    Object.values(map)
      .sort((a, b) => b.value - a.value)
      .slice(0, most)
      .map((r) => ({
        ...r,
        text: r.value + " sold" + (r.amount ? " · " + money(r.amount) : ""),
      }));
  return {
    dishes: rank(dishes),
    extras: rank(extras).map((r) => ({
      ...r,
      text: r.value + "×" + (r.amount ? " · " + money(r.amount) : ""),
    })),
  };
}

export default function Today({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings,
    today = db.date;
  const [range, setRange] = useState("today"),
    [note, setNote] = useState(s.pauseNote || ""),
    [confirm, setConfirm] = useState(false);
  const report = useRef();

  const good = db.orders.filter((o) => o.status !== "Cancelled");
  const todays = good.filter((o) => o.date === today);
  // A pass pickup is already paid for, so it is not a new sale.
  const sales = todays.filter((o) => !(o.pass && !o.amount));
  const paid = todays.filter((o) => o.paid),
    unpaid = todays.filter((o) => !o.paid),
    collected = sum(paid, "amount");
  const cancelled = db.orders.filter(
    (o) => o.date === today && o.status === "Cancelled",
  ).length;
  const passSales = sum(
    db.passes.filter((p) => p.date === today && p.status !== "Cancelled"),
    "amount",
  );
  const take = sales.filter((o) => o.type === "take"),
    eat = sales.length - take.length;
  const packing = sum(take, "packing") + sum(take, "bagFee");

  const open = kitchenOrders(db.orders, today);
  const count = (status) => open.filter((o) => o.status === status).length;
  const running = db.passes.filter(
    (p) =>
      p.status !== "Cancelled" && (p.start || p.date) <= today && p.end >= today,
  );
  const pickedUp = running.filter((p) => p.collected.includes(today)).length;
  // The day cannot be closed while any pass pickup is ticked, so say so first.
  const ticked = db.passes.filter(
    (p) => p.status !== "Cancelled" && p.collected.includes(today),
  ).length;

  const methods = ["Cash", "UPI", "Card", "Online", "Coupon"]
    .map((m) => ({
      label: m,
      icon: payIcon[m],
      value: sum(
        paid.filter((o) => o.method === m),
        "amount",
      ),
    }))
    .filter((m) => m.value > 0 || ["Cash", "UPI"].includes(m.label));

  const now = hourOf(Date.now());
  const hours = sales.map((o) => hourOf(o.created));
  let first = hours.length ? Math.min(...hours) : 9,
    last = hours.length ? Math.max(...hours) : 20;
  // A few empty hours around a short day keep the bars from looking stretched.
  while (last - first < 7 && (first > 0 || last < 23)) {
    if (first > 0) first--;
    if (last - first < 7 && last < 23) last++;
  }
  const hourly = Array.from({ length: last - first + 1 }, (_, i) => {
    const h = first + i,
      here = sales.filter((o) => hourOf(o.created) === h);
    return {
      label: clock(h),
      tip:
        clock(h) +
        " · " +
        here.length +
        (here.length === 1 ? " order" : " orders"),
      value: sum(here, "amount"),
    };
  });
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = shift(today, i - 6);
    return {
      label: weekday(d),
      tip: pretty(d),
      value: sum(
        good.filter((o) => o.date === d && o.paid),
        "amount",
      ),
    };
  });
  const sold = tally(
    range === "today"
      ? todays
      : good.filter((o) => o.date >= shift(today, -6)),
  );
  const low = db.products.filter(
    (p) => !p.archived && (p.soldOut || (p.left !== null && p.left <= 10)),
  );

  const name = (o) =>
    db.users.find((u) => u.id === o.customer)?.name || o.guest || "Walk-in";
  function exportDay() {
    downloadCsv("sales-" + today + ".csv", [
      [
        "Token",
        "Time",
        "Customer",
        "Type",
        "Table",
        "Items",
        "Food",
        "Discount",
        "Packing",
        "Total",
        "Payment",
        "Status",
      ],
      ...db.orders
        .filter((o) => o.date === today)
        .sort((a, b) => a.token - b.token)
        .map((o) => [
          tokenText(o.token),
          time(o.created),
          name(o),
          o.type === "take" ? "Takeaway" : "Eat here",
          o.table,
          o.items
            .map(
              (i) =>
                i.qty +
                " x " +
                i.name +
                (describe(i) ? " (" + describe(i) + ")" : ""),
            )
            .join("; "),
          o.subtotal,
          (o.loyalty?.amount || 0) + (o.coupon?.amount || 0),
          o.packing + o.bagFee,
          o.amount,
          o.paid ? o.method : "Unpaid",
          o.status,
        ]),
    ]);
  }

  const hour = now < 12 ? "morning" : now < 17 ? "afternoon" : "evening";

  return (
    <>
      <PageHead title={"Good " + hour} hint={"Here is " + pretty(today) + "."}>
        <button
          className="btn small ghost"
          onClick={() => printNode(report.current, "report")}
        >
          <Printer size={16} /> Print summary
        </button>
        <button className="btn small ghost" onClick={exportDay}>
          <Download size={16} /> Orders CSV
        </button>
      </PageHead>

      <Refunds ctx={ctx} />

      <div className="a-now">
        {[
          ["new", "New orders", count("New"), BellRing, "/admin/kitchen"],
          ["cooking", "Cooking", count("Preparing"), Flame, "/admin/kitchen"],
          ["ready", "Ready", count("Ready"), PackageCheck, "/admin/kitchen"],
          [
            "passes",
            "Tiffin pickups",
            pickedUp + "/" + running.length,
            CalendarCheck,
            "/admin/passes",
          ],
        ].map(([tone, label, value, Icon, href]) => (
          <Link key={tone} href={href} className={"a-nowTile " + tone} data-reveal="">
            <span>
              <Icon size={20} />
            </span>
            <b>{value}</b>
            <small>{label}</small>
            <ChevronRight size={18} className="go" />
          </Link>
        ))}
      </div>

      <div className="a-stats">
        <Stat
          tone="hero"
          icon={Wallet}
          label="Money collected"
          value={collected}
          format={money}
          sub={
            passSales
              ? "+ " + money(passSales) + " from tiffin passes"
              : paid.length + " paid orders today"
          }
        />
        <Stat
          icon={ShoppingBag}
          label="Orders"
          value={sales.length}
          sub={
            (sales.length
              ? "Average " +
                money(Math.round(sum(sales, "amount") / sales.length))
              : "None yet") + (cancelled ? " · " + cancelled + " cancelled" : "")
          }
        />
        <Stat
          tone={unpaid.length ? "warn" : ""}
          icon={Hourglass}
          label="Still to collect"
          value={sum(unpaid, "amount")}
          format={money}
          sub={
            unpaid.length
              ? unpaid.length +
                (unpaid.length === 1 ? " order" : " orders") +
                " not paid"
              : "Everyone has paid"
          }
        />
        <div className="a-stat" data-reveal="">
          <span className="a-statIcon">
            <Utensils size={20} />
          </span>
          <span className="a-statLabel">Eat here · Takeaway</span>
          <b>
            {eat} <i>·</i> {take.length}
          </b>
          <span className="a-split" aria-hidden="true">
            {eat > 0 && <i className="eat" style={{ flexGrow: eat }} />}
            {take.length > 0 && (
              <i className="take" style={{ flexGrow: take.length }} />
            )}
          </span>
          <small>{money(packing)} from packing</small>
        </div>
      </div>

      <div className="a-grid-wide">
        <Card title="Sales by hour" hint="Today" icon={Clock}>
          {sales.length ? (
            <Bars data={hourly} label="Sales by hour today" mark={clock(now)} />
          ) : (
            <Blank icon={TrendingUp} title="No sales yet">
              <p>The first order will show up here.</p>
            </Blank>
          )}
        </Card>
        <Card title="Last 7 days" hint="Money collected" icon={CalendarDays}>
          <Bars
            data={week}
            label="Money collected in the last seven days"
            mark={weekday(today)}
          />
        </Card>
      </div>

      <div className="a-grid2">
        <Card
          title="Top sellers"
          icon={Trophy}
          action={
            <Seg
              value={range}
              onChange={setRange}
              label="Period"
              items={[
                ["today", "Today"],
                ["week", "7 days"],
              ]}
            />
          }
        >
          <RankBars rows={sold.dishes} ranked empty="Nothing sold yet" />
        </Card>
        <Card
          title="Extras people add"
          hint="Times added · money earned"
          icon={CirclePlus}
        >
          <RankBars rows={sold.extras} empty="No extras sold yet" />
        </Card>
      </div>

      <div className="a-grid3">
        <Card title="How they paid" icon={CreditCard}>
          <RankBars rows={methods} />
        </Card>
        <Card
          title="Running low"
          icon={PackageOpen}
          action={
            <Link className="btn text" href="/admin/menu">
              Menu
            </Link>
          }
        >
          {low.length ? (
            <ul className="a-low">
              {low.map((p) => (
                <li key={p.id}>
                  <Photo src={p.image} />
                  <span>
                    <b>{p.name}</b>
                    <small className={p.soldOut ? "out" : ""}>
                      {p.soldOut ? "Sold out" : "Only " + p.left + " left"}
                    </small>
                  </span>
                  {p.soldOutOn === today && (
                    <button
                      className="btn small ghost"
                      disabled={busy}
                      onClick={() =>
                        run(
                          { action: "soldout", id: p.id, soldOut: false },
                          p.name + " is back on",
                        )
                      }
                    >
                      Back on
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Blank icon={PackageCheck} title="All stocked">
              <p>Nothing is running out.</p>
            </Blank>
          )}
        </Card>
        <Card title="Stall controls" icon={Store} className="a-controls">
          <p className="a-hours">
            <Clock size={17} />
            <span>
              Open today{" "}
              <b>
                {db.state.allDay
                  ? "all day"
                  : hour12(db.state.from) + " to " + hour12(db.state.closes)}
              </b>
            </span>
            <Link href="/admin/settings">Change</Link>
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run({ action: "pause", paused: s.paused, note }, "Message saved");
            }}
          >
            <label className="field">
              <span>Message customers see while paused</span>
              <div className="a-joined">
                <input
                  value={note}
                  maxLength={120}
                  placeholder="e.g. Back in 20 minutes"
                  onChange={(e) => setNote(e.target.value)}
                />
                <button
                  className="btn ghost"
                  disabled={busy || note === (s.pauseNote || "")}
                >
                  Save
                </button>
              </div>
            </label>
          </form>
          <button
            className={"btn wide " + (db.closed ? "green" : "ghost a-closeDay")}
            disabled={busy}
            onClick={() =>
              db.closed
                ? run(
                    { action: "reopen", date: today },
                    "The stall is open again",
                  )
                : setConfirm(true)
            }
          >
            {db.closed ? <DoorOpen size={17} /> : <DoorClosed size={17} />}
            {db.closed ? "Reopen today" : "Close for the whole day"}
          </button>
        </Card>
      </div>

      <div hidden>
        <div className="dayReport" ref={report}>
          <h1>{s.name}</h1>
          <p>Day summary · {pretty(today)}</p>
          <table>
            <tbody>
              {[
                ["Orders", sales.length],
                ["Cancelled", cancelled],
                ["Money collected", money(collected)],
                ["Still to collect", money(sum(unpaid, "amount"))],
                ["Tiffin passes sold", money(passSales)],
                ["Packing charges", money(packing)],
                [
                  "Discounts given",
                  money(
                    todays.reduce(
                      (t, o) =>
                        t +
                        (o.loyalty?.amount || 0) +
                        (o.coupon?.amount || 0),
                      0,
                    ),
                  ),
                ],
                ...methods.map((m) => [m.label, money(m.value)]),
              ].map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Dishes sold</h2>
          <table>
            <tbody>
              {tally(todays, 500).dishes.map((d) => (
                <tr key={d.label}>
                  <th>{d.label}</th>
                  <td>{d.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {confirm && ticked > 0 && (
        <Modal title="Undo pickups first" close={() => setConfirm(false)}>
          <div className="stack center">
            <p>
              {ticked} tiffin {ticked === 1 ? "pickup is" : "pickups are"}{" "}
              already ticked today. Undo {ticked === 1 ? "it" : "them"} under
              Passes, then close the stall.
            </p>
            <Link className="btn wide" href="/admin/passes">
              Go to passes
            </Link>
          </div>
        </Modal>
      )}
      {confirm && !ticked && (
        <Confirm
          title="Close for today?"
          yes="Close the stall"
          no="Stay open"
          busy={busy}
          close={() => setConfirm(false)}
          onYes={async () => {
            if (
              await run(
                { action: "close", date: today },
                "Closed for today. Pass holders got an extra day.",
              )
            )
              setConfirm(false);
          }}
        >
          <p>
            Phones and the counter both stop taking orders. Every running tiffin
            pass gets one more day. You can reopen later today.
          </p>
        </Confirm>
      )}
    </>
  );
}
