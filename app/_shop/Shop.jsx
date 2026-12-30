import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  UtensilsCrossed,
  Ticket,
  CalendarCheck,
  MonitorPlay,
  MapPin,
  Phone,
  Store,
  ArrowRight,
  Clock3,
  CircleAlert,
  RotateCcw,
  SlidersHorizontal,
  ChefHat,
} from "lucide-react";
import { Modal, Stepper, describe, pendingKey } from "../_ui/kit";
import Header from "./Header";
import Menu from "./Menu";
import Customize from "./Customize";
import Cart from "./Cart";
import Tokens from "./Tokens";
import Passes from "./Passes";
import Profile from "./Profile";
import { fly, confetti, useReveal, useCount } from "./motion";
import {
  money,
  pretty,
  tokenText,
  hour12,
  statusText,
} from "../../lib/model.mjs";
import { request } from "../_ui/kit";
import {
  bill,
  lineKey,
  groupsFor,
  defaultSelection,
  selectionProblem,
  canTakeAway,
  offerProblem,
} from "../../lib/pricing.mjs";

const nav = [
  ["/", "Menu", UtensilsCrossed],
  ["/orders", "My orders", Ticket],
  ["/memberships", "Meal pass", CalendarCheck],
];
const saved = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

function SideCart({ priced, count, setQty, open }) {
  const total = useCount(priced.amount);
  return (
    <aside className="sideCart" aria-label="Your bag">
      <header>
        <h3>Your bag</h3>
        {count > 0 && (
          <span>
            {count} {count === 1 ? "item" : "items"}
          </span>
        )}
      </header>
      {!count ? (
        <div className="sideEmpty">
          <ShoppingBag size={34} />
          <b>Nothing here yet</b>
          <p>Tap ADD on anything that looks good.</p>
        </div>
      ) : (
        <>
          <ul>
            {priced.rows.map((r) => (
              <li key={lineKey(r.line)}>
                <div>
                  <b>{r.product.name}</b>
                  <small>
                    {describe({ options: r.options, note: r.line.note })}
                  </small>
                  <strong>{money(r.total)}</strong>
                </div>
                <Stepper
                  small
                  value={r.line.qty}
                  onChange={(n) => setQty(r.line, n)}
                  label={r.product.name}
                />
              </li>
            ))}
          </ul>
          <div className="sideTotal">
            <span>
              To pay
              {priced.packing > 0 && (
                <small>includes {money(priced.packing)} packing</small>
              )}
            </span>
            <b>{money(total)}</b>
          </div>
          <button className="btn wide green" onClick={open}>
            Checkout <ArrowRight size={17} />
          </button>
        </>
      )}
    </aside>
  );
}

function Done({ done, db, close }) {
  const host = useRef();
  const failed = done.status === "Cancelled";
  useEffect(() => {
    if (failed) return;
    const id = setTimeout(() => confetti(host.current), 250);
    return () => clearTimeout(id);
  }, []);
  return (
    <Modal title="Order status" close={close} className="doneModal" bare>
      <div className={"done" + (failed ? " failed" : "")} ref={host}>
        {failed ? (
          <>
            <span className="doneIcon">
              <CircleAlert size={44} />
            </span>
            <h2>We couldn’t take this order</h2>
            <p>{done.reason}</p>
            <p>
              <b>{money(done.amount)}</b> will be refunded to you. Your bag is
              still saved.
            </p>
          </>
        ) : (
          <>
            <svg className="tick" viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="36" />
              <path d="M24 41.500 35.500 53 57 30" />
            </svg>
            <h2>{done.plan ? "Your pass is ready!" : "Order placed!"}</h2>
            {done.plan ? (
              <>
                <strong className="passTitle">{done.name}</strong>
                <p>
                  Starts {pretty(done.start)} · collect {hour12(done.from)} to{" "}
                  {hour12(done.to)}
                </p>
              </>
            ) : (
              <>
                <small>Your token number</small>
                <strong className="bigToken">{tokenText(done.token)}</strong>
                <p>
                  {done.type === "take" ? "Takeaway" : "Eat here"}
                  {done.table ? " · Table " + done.table : ""} ·{" "}
                  {money(done.amount)}
                </p>
                <div className="doneTags">
                  <span className={"stamp" + (done.paid ? " green" : "")}>
                    {done.paid ? "Paid" : "Pay at the counter"}
                  </span>
                  <span className="stamp">
                    <Clock3 size={13} />
                    {db.queue.minutes
                      ? "About " + db.queue.minutes + " min"
                      : "Starting now"}
                  </span>
                </div>
              </>
            )}
          </>
        )}
        <Link
          className="btn wide"
          href={done.plan ? "/memberships" : "/orders"}
          onClick={close}
        >
          {failed
            ? "See details"
            : done.plan
              ? "See my pass"
              : "Track my order"}
        </Link>
        <button className="btn text" onClick={close}>
          Back to menu
        </button>
      </div>
    </Modal>
  );
}

export default function Shop({ ctx }) {
  const { db, path, run, busy, notify, signIn } = ctx;
  const [cart, setCart] = useState(() => saved("dr.cart", [])),
    // Asked afresh for every order, at checkout.
    [type, setType] = useState(""),
    [table, setTable] = useState(""),
    [note, setNote] = useState(""),
    [offer, setOffer] = useState(null),
    [pay, setPay] = useState("online"),
    [sheet, setSheet] = useState(null),
    [again, setAgain] = useState(null),
    [open, setOpen] = useState(false),
    [done, setDone] = useState(null),
    [query, setQuery] = useState("");
  const [favs, setFavs] = useState(() => saved("dr.favs", []));
  const page = useRef();
  const [dock, setDock] = useState(null);
  useReveal(page, path);

  useEffect(() => {
    localStorage.setItem("dr.cart", JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);

  // "" until the customer says eat here or takeaway. A stall offering only one
  // of the two never has to ask.
  const allowed = db.settings.types;
  const only = allowed.eat && allowed.take ? "" : allowed.eat ? "eat" : "take";
  const mode = only || (allowed[type] ? type : "");
  const payments = db.settings.payments;
  const payChoice =
    pay === "counter" && payments.counter
      ? "counter"
      : payments.online
        ? "online"
        : "counter";

  const lines = cart.filter((l) => db.products.some((p) => p.id === l.id));
  const priced = useMemo(
    () =>
      bill(db, lines, {
        type: mode,
        discount: db.me?.discount || 0,
        offer:
          offer &&
          !offerProblem(offer, {
            subtotal: bill(db, lines, { type: mode }).subtotal,
            today: db.date,
            uses: offer.uses,
            orders: offer.orders,
            used: offer.used,
          })
            ? offer
            : null,
      }),
    [db, cart, mode, offer],
  );
  const offerIssue =
    offer &&
    offerProblem(offer, {
      subtotal: priced.subtotal,
      today: db.date,
      uses: offer.uses,
      orders: offer.orders,
      used: offer.used,
    });

  const waitingFor = useRef(new Set());
  useEffect(() => {
    const gone = db.orders.find(
      (o) => o.status === "Cancelled" && waitingFor.current.has(o.id),
    );
    waitingFor.current = new Set(
      db.orders
        .filter((o) => !["Completed", "Cancelled"].includes(o.status))
        .map((o) => o.id),
    );
    // My orders shows the ticket itself, and says so when they cancel it there.
    if (gone && path !== "/orders")
      notify(
        "Token " +
          tokenText(gone.token) +
          " was cancelled. The details are in My orders.",
      );
  }, [db.orders]);

  // What stops each line from being ordered right now.
  const taken = {};
  const problems = priced.rows.map((r) => {
    const p = r.product;
    taken[p.id] = (taken[p.id] || 0) + r.line.qty;
    if (p.soldOut) return "Sold out today. Please remove it.";
    if (p.left !== null && taken[p.id] > p.left)
      return "Only " + p.left + " left today.";
    const picked = selectionProblem(p, db.groups, r.line.options);
    if (picked) return picked;
    if (mode === "take" && !canTakeAway(p))
      return allowed.eat
        ? "Can’t be packed. Choose “Eat here” or remove it."
        : "Eating here is off right now. Please remove it.";
    return "";
  });
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = useCount(priced.amount);
  // What taking it away would add, shown before the choice is made.
  const packed = allowed.take ? bill(db, lines, { type: "take" }) : null;
  const takeExtra = packed ? packed.packing + packed.bagFee : 0;
  const qtyOf = (id) =>
    lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0);

  function put(line, replace = null) {
    setCart((previous) => {
      const next = previous.slice();
      if (replace !== null) next.splice(replace, 1);
      const same = next.findIndex((l) => lineKey(l) === lineKey(line));
      if (same >= 0)
        next[same] = {
          ...next[same],
          qty: Math.min(99, next[same].qty + line.qty),
        };
      else next.splice(replace ?? next.length, 0, line);
      return next;
    });
  }
  const setQty = (line, qty) =>
    setCart((previous) =>
      qty <= 0
        ? previous.filter((l) => lineKey(l) !== lineKey(line))
        : previous.map((l) =>
            lineKey(l) === lineKey(line) ? { ...l, qty } : l,
          ),
    );

  // Dishes with choices always ask what to add before they reach the cart.
  function add(product, button) {
    if (product.soldOut) return;
    if (!groupsFor(product, db.groups).length) {
      put({ id: product.id, qty: 1, options: [], note: "" });
      fly(button, product.image);
      return;
    }
    const last = [...lines].reverse().find((l) => l.id === product.id);
    if (last) setAgain({ product, last });
    else setSheet({ product });
  }
  // The minus button on a dish card takes from the last way it was ordered.
  function less(product) {
    const last = [...lines].reverse().find((l) => l.id === product.id);
    if (last) setQty(last, last.qty - 1);
  }
  function reorder(order) {
    let skipped = 0;
    for (const item of order.items) {
      const p = db.products.find((x) => x.id === item.id);
      if (!p || p.soldOut) {
        skipped++;
        continue;
      }
      const ids = (item.options || []).map((o) => o.id);
      put({
        id: p.id,
        qty: item.qty,
        options: selectionProblem(p, db.groups, ids)
          ? defaultSelection(p, db.groups)
          : ids,
        note: item.note || "",
      });
    }
    setOpen(true);
    if (skipped)
      notify(skipped + " item(s) aren’t available today and were left out.");
  }
  function toggleFav(id) {
    const next = favs.includes(id)
      ? favs.filter((x) => x !== id)
      : [...favs, id];
    setFavs(next);
    localStorage.setItem("dr.favs", JSON.stringify(next));
  }

  function finish(receipt) {
    setDone(receipt);
    setOpen(false);
    if (!receipt.plan && receipt.status !== "Cancelled") {
      setCart([]);
      setNote("");
      setOffer(null);
      setType("");
      setTable("");
    }
  }

  // The code in the bag is a copy, and the stall may change or end it
  // meanwhile. It is looked up again when the bag is opened, after a checkout
  // that did not go through, and when who is asking changes.
  const [recheck, setRecheck] = useState(0);
  const who = db.me?.email;
  useEffect(() => {
    if (!offer) return;
    let on = true;
    request({ action: "coupon", code: offer.code })
      // Only if that code is still the one applied by the time of the reply.
      .then(
        (r) =>
          on &&
          setOffer((now) => (now?.code === offer.code ? r.offer : now)),
      )
      .catch((e) => {
        // Only a refusal ends the code, not a lost connection.
        if (!on || e.status !== 400) return;
        setOffer((now) => (now?.code === offer.code ? null : now));
        notify(offer.code + " no longer works, so it was removed.");
      });
    return () => {
      on = false;
    };
  }, [who, db.orders?.length, open, recheck]);

  // A payment that lost its way back is checked before another one starts.
  const key = pendingKey(db);
  const outstanding = key && localStorage.getItem(key);
  const checked = useRef(null);
  async function recover() {
    const result = await run({
      action: "recover",
      razorpay_order_id: outstanding,
    });
    if (result?.receipt) finish(result.receipt);
    else if (result?.state === "pending")
      notify("Payment is still processing. Check again shortly.");
    else if (result?.state === "unpaid")
      notify("No payment went through. Your bag is saved.");
  }
  useEffect(() => {
    if (outstanding && !busy && checked.current !== outstanding) {
      checked.current = outstanding;
      recover();
    }
  }, [outstanding, busy]);

  async function place() {
    if (!db.me) {
      setOpen(false);
      return signIn(() => setOpen(true));
    }
    const result = await run({
      action: "checkout",
      type: mode,
      table,
      note,
      code: offer && priced.coupon ? offer.code : "",
      pay: payChoice,
      items: lines.map(({ id, qty, options, note }) => ({
        id,
        qty,
        options,
        note,
      })),
      amount: priced.amount,
    });
    if (result?.receipt) finish(result.receipt);
    else setRecheck((n) => n + 1);
  }
  async function buyPass(plan, choices) {
    if (!db.me) return signIn();
    const result = await run({
      action: "checkout",
      plan: plan.id,
      choices,
      amount: plan.amount,
    });
    if (result?.receipt) finish(result.receipt);
  }

  function search(value) {
    setQuery(value);
    if (value && path !== "/") document.querySelector('.island a.logo')?.click();
  }

  const state = db.state;
  const words = db.products
    .filter((p) => !p.soldOut && (allowed.eat || canTakeAway(p)))
    .map((p) => p.name);
  const closedText =
    state.reason === "paused"
      ? "Online orders are paused"
      : state.reason === "closed"
        ? "Closed for today"
        : state.reason === "off"
          ? "Weekly off today"
          : state.opens
            ? "Opens at " + hour12(state.opens)
            : "Closed for the night";

  const home = path === "/";
  const cooking = db.me
    ? db.orders.filter(
        (o) =>
          !["Completed", "Cancelled"].includes(o.status) && o.date === db.date,
      )
    : [];
  const next = cooking.find((o) => o.status === "Ready") || cooking.at(-1);
  const alerts = (
    <>
      {outstanding && !busy && (
        <div className="banner warn">
          <CircleAlert size={22} />
          <span>
            <b>Your last payment isn’t confirmed yet.</b> Check it before paying
            again.
          </span>
          <button className="btn small" onClick={recover}>
            Check payment
          </button>
        </div>
      )}
      {!state.open && (
        <div className="banner closed">
          <Store size={22} />
          <span>
            <b>{closedText}.</b>{" "}
            {state.reason === "paused"
              ? db.settings.pauseNote || "Please order at the counter."
              : state.reason === "closed"
                ? "Meal passes get an extra day for this."
                : "Have a look at the menu meanwhile."}
          </span>
        </div>
      )}
    </>
  );

  return (
    <div className={"shop" + (home && !query ? " home" : "")}>
      <Header
        ctx={ctx}
        query={query}
        setQuery={search}
        words={words}
        count={count}
        total={total}
        live={cooking.length}
        openBag={() => setOpen(true)}
        dock={setDock}
      />

      <main className="page" ref={page} key={path}>
        {path !== "/" && <div className="wrap narrow">{alerts}</div>}
        {path === "/orders" ? (
          <Tokens ctx={ctx} reorder={reorder} />
        ) : path === "/memberships" ? (
          <Passes ctx={ctx} buy={buyPass} />
        ) : path === "/profile" ? (
          <Profile ctx={ctx} />
        ) : (
          <Menu
            db={
              // With eating here off, dishes that cannot be packed are hidden.
              allowed.eat
                ? db
                : { ...db, products: db.products.filter(canTakeAway) }
            }
            {...{
              add,
              less,
              qtyOf,
              favs,
              toggleFav,
              query,
              setQuery,
              mode,
              notify,
              dock,
              alerts,
            }}
            view={(product) => setSheet({ product })}
            side={
              <SideCart
                priced={priced}
                count={count}
                setQty={setQty}
                open={() => setOpen(true)}
              />
            }
          />
        )}
      </main>

      <footer className="foot">
        <div className="wrap">
          <div className="footBrand">
            <b>{db.settings.name}</b>
            <p>{db.settings.tagline}</p>
          </div>
          <div>
            <h4>Visit</h4>
            {db.settings.location && (
              <span>
                <MapPin size={15} /> {db.settings.location}
              </span>
            )}
            {db.settings.phone && (
              <span>
                <Phone size={15} /> {db.settings.phone}
              </span>
            )}
          </div>
          <div>
            <h4>Explore</h4>
            {nav.map(([href, label]) => (
              <Link key={href} href={href}>
                {label}
              </Link>
            ))}
          </div>
          <div>
            <h4>At the stall</h4>
            <Link href="/board">
              <MonitorPlay size={15} /> Token screen
            </Link>
            <Link href="/admin">
              <Store size={15} /> Owner login
            </Link>
          </div>
        </div>
        <p className="wrap footLine">100% pure vegetarian · No home delivery</p>
      </footer>

      {next && path !== "/orders" && !open && (
        <Link
          className={
            "liveCard" +
            (next.status === "Ready" ? " ready" : "") +
            (count > 0 && home ? " lifted" : "")
          }
          href="/orders"
        >
          <i>
            <ChefHat size={20} />
          </i>
          <span>
            <b>Token {tokenText(next.token)}</b>
            <small>{statusText[next.status]}</small>
          </span>
          <ArrowRight size={18} />
        </Link>
      )}
      {count > 0 && path === "/" && !open && (
        <button className="bagBar" data-cart onClick={() => setOpen(true)}>
          <span>
            <b key={count}>
              {count} {count === 1 ? "item" : "items"}
            </b>
            <small>{money(total)}</small>
          </span>
          <span>
            View bag <ArrowRight size={18} />
          </span>
        </button>
      )}

      {again && (
        <Modal
          title={again.product.name}
          eyebrow="Add one more"
          close={() => setAgain(null)}
          kind="sheet"
        >
          <div className="stack">
            <p className="lastPick">
              Last time you chose{" "}
              <b>
                {describe({
                  ...again.last,
                  options: db.groups
                    .flatMap((g) => g.options)
                    .filter((o) => again.last.options.includes(o.id)),
                }) || "no extras"}
              </b>
            </p>
            <button
              className="btn wide green"
              onClick={() => {
                put({ ...again.last, qty: 1 });
                setAgain(null);
                notify("Added one more " + again.product.name);
              }}
            >
              <RotateCcw size={16} /> Repeat that
            </button>
            <button
              className="btn ghost wide"
              onClick={() => {
                setSheet({ product: again.product });
                setAgain(null);
              }}
            >
              <SlidersHorizontal size={16} /> Choose again
            </button>
          </div>
        </Modal>
      )}
      {sheet && (
        <Customize
          db={db}
          type={mode}
          product={
            db.products.find((p) => p.id === sheet.product.id) || sheet.product
          }
          line={sheet.line}
          close={() => {
            setSheet(null);
            if (sheet.line) setOpen(true);
          }}
          save={(line, button) => {
            put(line, sheet.line ? sheet.index : null);
            if (sheet.line) setOpen(true);
            else fly(button, sheet.product.image);
            setSheet(null);
          }}
        />
      )}
      {open && !sheet && (
        <Cart
          {...{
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
            place,
            busy,
            notify,
          }}
          blocked={!!outstanding && payChoice === "online"}
          close={() => setOpen(false)}
          edit={(line) => {
            const index = cart.findIndex((l) => lineKey(l) === lineKey(line));
            setSheet({
              product: db.products.find((p) => p.id === line.id),
              line,
              index,
            });
          }}
        />
      )}
      {done && <Done done={done} db={db} close={() => setDone(null)} />}
    </div>
  );
}
