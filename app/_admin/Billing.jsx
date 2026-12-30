// The counter till: tap photos, take the money, hand over a token.
import { useEffect, useRef, useState } from "react";
import {
  UserRound,
  Trash2,
  Printer,
  ChevronRight,
  PenLine,
  Banknote,
  QrCode,
  CreditCard,
  Clock,
  Utensils,
  ShoppingBag,
  Plus,
  ReceiptText,
  LayoutGrid,
  Check,
} from "lucide-react";
import {
  Modal,
  Stepper,
  SearchBox,
  Receipt,
  Qr,
  printNode,
  describe,
} from "../_ui/kit";
import {
  PageHead,
  Seg,
  Blank,
  Photo,
  CategoryIcon,
  intent,
  useMedia,
  reducedMotion,
} from "./parts";
import QuickPick from "./QuickPick";
import PickCustomer from "./PickCustomer";
import PassSale from "./PassSale";
import { money, tokenText } from "../../lib/model.mjs";
import {
  bill,
  price,
  lineKey,
  groupsFor,
  canTakeAway,
  selectionProblem,
  offerProblem,
  offerStats,
  offerRunning,
} from "../../lib/pricing.mjs";
import { upiLink } from "../../lib/qr.mjs";

const ways = [
  ["Cash", "Cash", Banknote],
  ["UPI", "UPI", QrCode],
  ["Card", "Card", CreditCard],
  ["Later", "Pay later", Clock],
];

// A half-made bill stays put while staff look at another screen.
let kept = null;

// The dish photo hops from its tile into the bill.
function fly(tile) {
  if (!tile || reducedMotion()) return;
  requestAnimationFrame(() => {
    const image = tile.querySelector("img"),
      target =
        document.querySelector(".admin .a-cartBar") ||
        document.querySelector(".admin .a-bill > header");
    if (!image || !target) return;
    const a = image.getBoundingClientRect(),
      b = target.getBoundingClientRect(),
      dot = image.cloneNode();
    dot.className = "flying";
    dot.style.left = a.left + a.width / 2 - 32 + "px";
    dot.style.top = a.top + a.height / 2 - 32 + "px";
    document.body.append(dot);
    const dx = b.left + Math.min(b.width / 2, 120) - (a.left + a.width / 2),
      dy = b.top + b.height / 2 - (a.top + a.height / 2);
    dot.animate(
      [
        { transform: "none", opacity: 1 },
        {
          transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 70}px) scale(0.9)`,
          opacity: 1,
          offset: 0.5,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0.4 },
      ],
      { duration: 520, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    ).onfinish = () => dot.remove();
  });
}

function Counter({ ctx, head }) {
  const { db, run, busy, notify } = ctx,
    s = db.settings;
  const [cart, setCart] = useState(kept?.cart || []),
    // Kept while staff look elsewhere, unless that choice has been switched off.
    [type, setType] = useState(
      s.types[kept?.type] ? kept.type : s.types.eat ? "eat" : "take",
    ),
    [table, setTable] = useState(kept?.table || ""),
    [who, setWho] = useState(kept?.who || ""),
    [guest, setGuest] = useState(kept?.guest || ""),
    [code, setCode] = useState(kept?.code || ""),
    [note, setNote] = useState(kept?.note || ""),
    [method, setMethod] = useState("Cash"),
    [received, setReceived] = useState(""),
    [category, setCategory] = useState(""),
    [query, setQuery] = useState(""),
    [sheet, setSheet] = useState(null),
    [picking, setPicking] = useState(false),
    [viewing, setViewing] = useState(false),
    [done, setDone] = useState(null);
  const paper = useRef(),
    payBox = useRef(null),
    tile = useRef(null);
  const wide = useMedia("(min-width: 1000px)");
  useEffect(() => {
    kept = { cart, type, table, who, guest, code, note };
  }, [cart, type, table, who, guest, code, note]);

  const customer = db.users.find((u) => u.id === who);
  const lines = cart.filter((l) =>
    db.products.some((p) => p.id === l.id && !p.archived),
  );
  const offer = db.offers.find((o) => o.code === code) || null;
  const subtotal = bill(db, lines, { type }).subtotal;
  const issue =
    offer &&
    (offerProblem(offer, {
      subtotal,
      today: db.date,
      ...offerStats(db.orders, offer.code, customer?.id),
    }) ||
      (!customer && (offer.firstOnly || offer.once)
        ? "Choose a customer account for this code."
        : null));
  const priced = bill(db, lines, {
    type,
    discount: customer?.discount || 0,
    offer: issue ? null : offer,
  });
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const change = Number(received) - priced.amount;
  const short = method === "Cash" && received !== "" && change < 0;

  const active = db.products.filter((p) => !p.archived);
  const q = query.trim().toLowerCase();
  const shown = active.filter(
    (p) =>
      (!category || p.category === category) &&
      (p.name + " " + (p.hindi || "")).toLowerCase().includes(q),
  );
  const offers = db.offers.filter((o) => offerRunning(o, db.date));

  const taken = {};
  const problems = priced.rows.map((r) => {
    const p = r.product;
    taken[p.id] = (taken[p.id] || 0) + r.line.qty;
    if (p.soldOut) return "Sold out";
    if (p.left !== null && taken[p.id] > p.left)
      return "Only " + p.left + " left";
    if (type === "take" && !canTakeAway(p)) return "Eat here only";
    return selectionProblem(p, db.groups, r.line.options) || "";
  });
  const blocked = problems.find(Boolean);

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
  function tap(p, el) {
    tile.current = el;
    if (groupsFor(p, db.groups).length) return setSheet({ product: p });
    put({ id: p.id, qty: 1, options: [], note: "" });
    fly(el);
  }

  function reset() {
    setCart([]);
    setType(s.types.eat ? "eat" : "take");
    setTable("");
    setWho("");
    setGuest("");
    setCode("");
    setNote("");
    setReceived("");
    setMethod("Cash");
  }
  async function complete() {
    if (short) return notify("Cash received is less than the bill.");
    const result = await run({
      action: "counter",
      type,
      table,
      note,
      customer: who,
      guest: who ? "" : guest,
      code: priced.coupon ? code : "",
      method,
      amount: priced.amount,
      items: lines.map(({ id, qty, options, note }) => ({
        id,
        qty,
        options,
        note,
      })),
    });
    if (result?.receipt) {
      setViewing(false);
      setDone({
        order: result.receipt,
        change: method === "Cash" && received !== "" ? change : 0,
      });
      reset();
    }
  }

  const content = (
    <>
      <Seg
        value={type}
        onChange={setType}
        label="Eat here or takeaway"
        className="big"
        items={[
          s.types.eat && [
            "eat",
            <>
              <Utensils size={17} /> Eat here
            </>,
          ],
          s.types.take && [
            "take",
            <>
              <ShoppingBag size={17} /> Takeaway
            </>,
          ],
        ].filter(Boolean)}
      />
      {type === "eat" && s.tables > 0 && (
        <select
          value={table}
          aria-label="Table"
          onChange={(e) => setTable(e.target.value)}
        >
          <option value="">No table number</option>
          {Array.from({ length: s.tables }, (_, i) => (
            <option key={i} value={String(i + 1)}>
              Table {i + 1}
            </option>
          ))}
        </select>
      )}
      <div className="a-whoRow">
        <button className="a-who" onClick={() => setPicking(true)}>
          <UserRound size={18} />
          <span>
            {customer ? customer.name : "Walk-in"}
            {customer?.discount > 0 && (
              <small>{customer.discount}% loyalty</small>
            )}
          </span>
          <ChevronRight size={16} />
        </button>
        {!customer && (
          <input
            value={guest}
            maxLength={40}
            placeholder="Name (optional)"
            aria-label="Walk-in name"
            onChange={(e) => setGuest(e.target.value)}
          />
        )}
      </div>

      {!lines.length ? (
        <Blank icon={ReceiptText} title="Bill is empty">
          <p>Tap a dish to add it.</p>
        </Blank>
      ) : (
        <>
          <ul className="a-lines">
            {priced.rows.map((r, i) => (
              <li key={lineKey(r.line)}>
                <Photo src={r.product.image} />
                <div>
                  <p>
                    <b>{r.product.name}</b>
                    <strong>{money(r.total)}</strong>
                  </p>
                  {describe({ options: r.options, note: r.line.note }) && (
                    <small>
                      {describe({ options: r.options, note: r.line.note })}
                    </small>
                  )}
                  {problems[i] && (
                    <small className="errorText">{problems[i]}</small>
                  )}
                  <span className="a-lineTools">
                    <Stepper
                      small
                      value={r.line.qty}
                      onChange={(n) => setQty(r.line, n)}
                      label={r.product.name}
                    />
                    {(groupsFor(r.product, db.groups).length > 0 ||
                      r.product.allowNote !== false) && (
                      <button
                        className="btn text"
                        onClick={() =>
                          setSheet({
                            product: r.product,
                            line: r.line,
                            index: cart.findIndex(
                              (l) => lineKey(l) === lineKey(r.line),
                            ),
                          })
                        }
                      >
                        <PenLine size={14} /> Change
                      </button>
                    )}
                    <button
                      className="a-remove"
                      aria-label={"Remove " + r.product.name}
                      onClick={() => setQty(r.line, 0)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <div className="a-billExtra">
            <input
              value={note}
              maxLength={150}
              aria-label="Note for the kitchen"
              placeholder="Note for the kitchen (optional)"
              onChange={(e) => setNote(e.target.value)}
            />
            {offers.length > 0 && (
              <select
                value={code}
                aria-label="Offer code"
                onChange={(e) => setCode(e.target.value)}
              >
                <option value="">No offer code</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.code}>
                    {o.code} · {o.title}
                  </option>
                ))}
              </select>
            )}
            {issue && <p className="errorText">{issue}</p>}
            {offer && !issue && !priced.coupon && (
              <p className="a-quiet">
                Their loyalty discount saves more, so {code} is not used.
              </p>
            )}
          </div>

          <dl className="a-totals">
            <div>
              <dt>Food and extras</dt>
              <dd>{money(priced.subtotal)}</dd>
            </div>
            {priced.loyalty + priced.coupon > 0 && (
              <div className="save">
                <dt>{priced.coupon ? code + " discount" : "Loyalty"}</dt>
                <dd>−{money(priced.loyalty + priced.coupon)}</dd>
              </div>
            )}
            {type === "take" && priced.packing + priced.bagFee > 0 && (
              <div>
                <dt>Packing</dt>
                <dd>{money(priced.packing + priced.bagFee)}</dd>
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
          </dl>

          {method === "Cash" && (
            <div className="a-cash" ref={payBox}>
              <label>
                <span>Cash given</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={received}
                  placeholder={String(priced.amount)}
                  onChange={(e) => setReceived(e.target.value)}
                />
              </label>
              <div className="a-chips">
                <button
                  aria-pressed={received === String(priced.amount)}
                  onClick={() => setReceived(String(priced.amount))}
                >
                  Exact
                </button>
                {[50, 100, 200, 500, 2000]
                  .filter((n) => n > priced.amount)
                  .slice(0, 3)
                  .map((n) => (
                    <button
                      key={n}
                      aria-pressed={received === String(n)}
                      onClick={() => setReceived(String(n))}
                    >
                      {money(n)}
                    </button>
                  ))}
              </div>
              {received !== "" && (
                <p className={"a-change" + (change < 0 ? " short" : "")}>
                  {change < 0 ? "Still short" : "Give back"}
                  <b>{money(Math.abs(change))}</b>
                </p>
              )}
            </div>
          )}
          {method === "UPI" && (
            <div className="a-upi" ref={payBox}>
              {s.upi ? (
                <>
                  <Qr
                    size={180}
                    label="UPI payment code"
                    text={upiLink({
                      upi: s.upi,
                      payee: s.payee || s.name,
                      amount: priced.amount,
                      note: "Stall bill",
                    })}
                  />
                  <small>
                    Scan to pay {money(priced.amount)} · {s.upi}
                  </small>
                </>
              ) : (
                <small>Add your UPI ID in Settings to show a QR here.</small>
              )}
            </div>
          )}
        </>
      )}
    </>
  );

  // Show the cash box or the QR as soon as that way of paying is tapped.
  function payBy(key) {
    setMethod(key);
    requestAnimationFrame(() =>
      payBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  }

  const footer = (
    <div className="a-billFoot">
      {lines.length > 0 && (
        <div className="a-ways" role="group" aria-label="How are they paying">
          {ways.map(([key, label, Icon]) => (
            <button
              key={key}
              aria-pressed={method === key}
              onClick={() => payBy(key)}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </div>
      )}
      <p>
        <span>Total</span>
        <b key={priced.amount}>{money(priced.amount)}</b>
      </p>
      <button
        className={"btn wide a-charge" + (method === "Later" ? " teal" : "")}
        disabled={busy || db.closed || !lines.length || !!blocked || short}
        onClick={complete}
      >
        <Check size={20} />
        {db.closed
          ? "Stall closed today"
          : blocked
            ? "Fix the items above"
            : short
              ? "Cash is short"
              : method === "Later"
                ? "Send to kitchen, pay later"
                : "Paid, send to kitchen"}
      </button>
    </div>
  );

  const clear = count > 0 && (
    <button className="btn text danger" onClick={reset}>
      <Trash2 size={15} /> Clear
    </button>
  );

  return (
    <>
      <div className="a-pos">
        <div className="a-posMenu">
          {head}
          <div className="a-posBar">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="Search dishes"
            />
            <div className="a-chips scroll">
              <button
                aria-pressed={!category}
                onClick={() => setCategory("")}
              >
                <LayoutGrid size={16} /> All
              </button>
              {s.categories
                .filter((c) => active.some((p) => p.category === c.id))
                .map((c) => (
                  <button
                    key={c.id}
                    aria-pressed={category === c.id}
                    onClick={() => setCategory(c.id)}
                  >
                    <CategoryIcon name={c.icon} size={16} /> {c.name}
                  </button>
                ))}
            </div>
          </div>
          <div className="a-tiles" key={category}>
            {shown.map((p) => {
              const n = lines
                .filter((l) => l.id === p.id)
                .reduce((t, l) => t + l.qty, 0);
              return (
                <button
                  key={p.id}
                  className={"a-tile" + (n ? " on" : "")}
                  data-reveal=""
                  disabled={p.soldOut}
                  onClick={(e) => tap(p, e.currentTarget)}
                >
                  <Photo src={p.image} />
                  <b>{p.name}</b>
                  <span className="a-tilePrice">
                    {money(price(p))}
                    {!!p.offer && <del>{money(p.price)}</del>}
                  </span>
                  <span className="a-tileNote">
                    {p.soldOut
                      ? ""
                      : p.left !== null && p.left <= 10
                        ? p.left + " left"
                        : groupsFor(p, db.groups).length
                          ? "Has extras"
                          : ""}
                  </span>
                  {p.soldOut ? (
                    <em>Sold out</em>
                  ) : n > 0 ? (
                    <i key={n}>{n}</i>
                  ) : (
                    <i className="add">
                      <Plus size={18} strokeWidth={2.6} />
                    </i>
                  )}
                </button>
              );
            })}
          </div>
          {!shown.length && (
            <Blank title="No dish matches">
              <p>Try another word or pick “All”.</p>
            </Blank>
          )}
        </div>

        {wide && (
          <aside className="a-bill" aria-label="Current bill" data-reveal="">
            <header>
              <h2>
                Current bill
                {count > 0 && <b key={count}>{count}</b>}
              </h2>
              {clear}
            </header>
            <div className="a-billBody">{content}</div>
            {footer}
          </aside>
        )}
      </div>

      {!wide && count > 0 && (
        <button className="a-cartBar" onClick={() => setViewing(true)}>
          <span>
            <b key={count}>{count}</b>
            {count === 1 ? "item" : "items"} · <strong>{money(priced.amount)}</strong>
          </span>
          <span>
            View bill <ChevronRight size={18} />
          </span>
        </button>
      )}
      {!wide && viewing && (
        <Modal
          title="Current bill"
          kind="sheet"
          className="a-billSheet"
          close={() => setViewing(false)}
          footer={footer}
        >
          <div className="a-billBody">
            {content}
            {clear}
          </div>
        </Modal>
      )}

      {sheet && (
        <QuickPick
          db={db}
          product={
            db.products.find((p) => p.id === sheet.product.id) || sheet.product
          }
          line={sheet.line}
          close={() => setSheet(null)}
          save={(line) => {
            put(line, sheet.line ? sheet.index : null);
            if (!sheet.line) fly(tile.current);
            setSheet(null);
          }}
        />
      )}
      {picking && (
        <PickCustomer
          users={db.users}
          close={() => setPicking(false)}
          choose={(id) => {
            setWho(id);
            setPicking(false);
          }}
        />
      )}
      {done && (
        <Modal
          title="Sent to the kitchen"
          close={() => setDone(null)}
          footer={
            <div className="a-pairButtons">
              <button
                className="btn ghost"
                onClick={() => printNode(paper.current, "receipt")}
              >
                <Printer size={16} /> Print bill
              </button>
              <button className="btn" autoFocus onClick={() => setDone(null)}>
                Next customer
              </button>
            </div>
          }
        >
          <div className="a-stub">
            <span>
              <Check size={32} strokeWidth={3} />
            </span>
            <small>Token</small>
            <strong className="a-bigToken">{tokenText(done.order.token)}</strong>
            {done.change > 0 && <p>Give back {money(done.change)}</p>}
            {!done.order.paid && (
              <p className="due">Collect {money(done.order.amount)} later</p>
            )}
          </div>
          <details className="a-slip">
            <summary>See the bill</summary>
            <Receipt order={done.order} settings={s} innerRef={paper} />
          </details>
        </Modal>
      )}
    </>
  );
}

export default function Billing({ ctx }) {
  const [mode, setMode] = useState(intent.sellPass ? "pass" : "food");
  useEffect(() => {
    intent.sellPass = false;
  }, []);
  // The heading sits beside the bill, not above it, so the bill gets the full
  // height of the screen and its button is never below the fold.
  const head = (
    <PageHead
      title="Billing"
      hint={
        mode === "food"
          ? "Tap dishes, take the money, hand over the token."
          : "Sell a tiffin pass to someone at the counter."
      }
    >
      <Seg
        value={mode}
        onChange={setMode}
        label="What are you selling"
        items={[
          ["food", "Food"],
          ["pass", "Tiffin pass"],
        ]}
      />
    </PageHead>
  );
  return mode === "food" ? (
    <Counter ctx={ctx} head={head} />
  ) : (
    <>
      {head}
      <PassSale ctx={ctx} />
    </>
  );
}
