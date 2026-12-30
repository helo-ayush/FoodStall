// Every setting the stall has, in small groups that each save on their own.
import { useEffect, useRef, useState } from "react";
import {
  Printer,
  Store,
  Clock,
  ShoppingBag,
  Smartphone,
  ReceiptText,
  Wallet,
  Award,
  QrCode,
  PlugZap,
  Check,
  Bell,
} from "lucide-react";
import { Toggle, Field, Upload, Qr, printNode, chime } from "../_ui/kit";
import { LogoMark } from "../_ui/icons";
import { PageHead, Card, Seg } from "./parts";

const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const parts = [
  ["stall", "Stall details", Store],
  ["hours", "Opening hours", Clock],
  ["ordering", "Eat here & packing", ShoppingBag],
  ["phone", "Phone orders", Smartphone],
  ["bills", "Bills & alerts", ReceiptText],
  ["payments", "Payments", Wallet],
  ["loyalty", "Loyalty", Award],
  ["poster", "Order poster", QrCode],
  ["services", "Services", PlugZap],
];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const part = (id) => ({
  id: "set-" + id,
  title: parts.find((p) => p[0] === id)[1],
  icon: parts.find((p) => p[0] === id)[2],
});

function SaveButton({ dirty, busy }) {
  return (
    <button
      className={"btn a-save" + (dirty ? "" : " done")}
      disabled={busy || !dirty}
    >
      {!dirty && <Check size={17} />}
      {dirty ? "Save changes" : "Saved"}
    </button>
  );
}

function Section({ ctx, id, hint, section, values, saved, children }) {
  const card = part(id);
  return (
    <Card {...card} hint={hint}>
      <form
        className="a-form"
        onSubmit={(e) => {
          e.preventDefault();
          ctx.run(
            { action: "settings", section, values: values() },
            card.title + " saved",
          );
        }}
      >
        {children}
        <SaveButton dirty={!same(values(), saved())} busy={ctx.busy} />
      </form>
    </Card>
  );
}

const stallKeys = [
  "name",
  "hindi",
  "tagline",
  "location",
  "phone",
  "logo",
  "receiptNote",
];
const stallValues = (s) =>
  Object.fromEntries(stallKeys.map((k) => [k, (s[k] || "").trim()]));

function StallDetails({ ctx }) {
  const [d, setD] = useState(() => ({ ...ctx.db.settings }));
  const field = (key, label, max, extra) => (
    <Field label={label}>
      <input
        value={d[key] || ""}
        maxLength={max}
        onChange={(e) => setD({ ...d, [key]: e.target.value })}
        {...extra}
      />
    </Field>
  );
  // The banner is edited under Offers, so keep whatever is live.
  const values = () => ({
    ...stallValues(d),
    announcement: ctx.db.settings.announcement,
  });
  return (
    <Section
      ctx={ctx}
      id="stall"
      hint="Shown to customers and printed on bills."
      section="stall"
      values={values}
      saved={() => ({
        ...stallValues(ctx.db.settings),
        announcement: ctx.db.settings.announcement,
      })}
    >
      <div className="a-logoRow">
        <span>
          {d.logo ? (
            <img src={d.logo} alt="Current logo" />
          ) : (
            <LogoMark size={58} />
          )}
        </span>
        <Upload
          label="logo"
          image={d.logo}
          notify={ctx.notify}
          onChange={(logo) => setD((old) => ({ ...old, logo }))}
        />
      </div>
      <div className="a-pair">
        {field("name", "Stall name", 40, { required: true })}
        {field("hindi", "Name in Hindi", 40, { lang: "hi" })}
      </div>
      {field("tagline", "Short line under the name", 80)}
      <div className="a-pair">
        {field("location", "Where you are", 100)}
        {field("phone", "Stall phone", 20, { type: "tel" })}
      </div>
      {field("receiptNote", "Last line on the bill", 100)}
    </Section>
  );
}

const hourValues = (hours) =>
  hours.map((h) => ({ open: h.open, close: h.close, off: !!h.off }));

function Hours({ ctx }) {
  const [hours, setHours] = useState(() => hourValues(ctx.db.settings.hours));
  const change = (i, patch) =>
    setHours((list) =>
      list.map((h, n) => (n === i ? { ...h, ...patch } : h)),
    );
  return (
    <Section
      ctx={ctx}
      id="hours"
      hint="Phone orders are only taken inside these hours."
      section="hours"
      values={() => ({ hours })}
      saved={() => ({ hours: hourValues(ctx.db.settings.hours) })}
    >
      <ul className="a-hourList">
        {[1, 2, 3, 4, 5, 6, 0].map((i) => (
          <li className={hours[i].off ? "off" : ""} key={i}>
            <label className="a-day">
              <input
                type="checkbox"
                role="switch"
                checked={!hours[i].off}
                onChange={(e) => change(i, { off: !e.target.checked })}
              />
              <i aria-hidden="true" />
              <b>{days[i].slice(0, 3)}</b>
            </label>
            {hours[i].off ? (
              <span className="a-closed">Closed all day</span>
            ) : (
              <span className="a-times">
                <input
                  type="time"
                  aria-label={days[i] + " opens"}
                  value={hours[i].open}
                  required
                  onChange={(e) => change(i, { open: e.target.value })}
                />
                <em>to</em>
                <input
                  type="time"
                  aria-label={days[i] + " closes"}
                  value={hours[i].close}
                  required
                  onChange={(e) => change(i, { close: e.target.value })}
                />
              </span>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn text"
        onClick={() => setHours((list) => list.map(() => ({ ...list[1] })))}
      >
        Copy Monday to every day
      </button>
    </Section>
  );
}

// The server saves all ordering choices at once, so each card sends what is
// already saved plus only its own changes.
const orderingValues = (s) => ({
  types: { eat: !!s.types.eat, take: !!s.types.take },
  tables: Number(s.tables) || 0,
  packing: {
    mode: s.packing.mode,
    amount: s.packing.mode === "free" ? 0 : Number(s.packing.amount) || 0,
  },
  bagFee: Number(s.bagFee) || 0,
  packingCap: Number(s.packingCap) || 0,
  roundOff: !!s.roundOff,
  stackCoupons: !!s.stackCoupons,
  prepPerOrder: Number(s.prepPerOrder) || 0,
  customerCancel: !!s.customerCancel,
  unpaidOrders: Number(s.unpaidOrders) || 0,
  maxPieces: Number(s.maxPieces) || 0,
  notifyReady: !!s.notifyReady,
  sound: !!s.sound,
});

function useOrdering(ctx, keys) {
  const [d, setD] = useState(() => structuredClone(ctx.db.settings));
  const set = (patch) => setD((old) => ({ ...old, ...patch }));
  const saved = () => orderingValues(ctx.db.settings);
  const values = () => {
    const out = saved(),
      mine = orderingValues(d);
    for (const key of keys) out[key] = mine[key];
    return out;
  };
  const number = (key, label, hint) => (
    <Field label={label} hint={hint}>
      <input
        type="number"
        inputMode="numeric"
        min="0"
        value={d[key] ?? 0}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </Field>
  );
  const toggle = (key, label, hint) => (
    <Toggle
      label={label}
      hint={hint}
      checked={d[key]}
      onChange={(v) => set({ [key]: v })}
    />
  );
  return { d, set, saved, values, number, toggle };
}

function EatAndPack({ ctx }) {
  const { d, set, saved, values, number } = useOrdering(ctx, [
    "types",
    "tables",
    "packing",
    "bagFee",
    "packingCap",
  ]);
  return (
    <Section
      ctx={ctx}
      id="ordering"
      section="ordering"
      values={values}
      saved={saved}
    >
      <Toggle
        label="Eat here"
        checked={d.types.eat}
        onChange={(eat) => set({ types: { ...d.types, eat } })}
      />
      <Toggle
        label="Takeaway"
        checked={d.types.take}
        onChange={(take) => set({ types: { ...d.types, take } })}
      />
      {number("tables", "Table numbers to choose from", "0 hides the list")}
      <div className="field">
        <span>Usual packing charge for takeaway</span>
        <Seg
          value={d.packing.mode}
          onChange={(mode) => set({ packing: { ...d.packing, mode } })}
          label="Default packing charge"
          items={[
            ["free", "Free"],
            ["unit", "Per piece"],
            ["line", "Per dish"],
            ["percent", "Percent"],
          ]}
        />
        <small>A single dish can have its own rule, set under Menu.</small>
      </div>
      {d.packing.mode !== "free" && (
        <Field
          label={d.packing.mode === "percent" ? "Percent (%)" : "Charge (₹)"}
        >
          <input
            type="number"
            min="0"
            step="0.5"
            value={d.packing.amount}
            onChange={(e) =>
              set({ packing: { ...d.packing, amount: e.target.value } })
            }
          />
        </Field>
      )}
      <div className="a-pair">
        {number("bagFee", "Carry bag (₹ per order)")}
        {number("packingCap", "Most packing per order (₹)", "0 means no limit")}
      </div>
    </Section>
  );
}

function PhoneRules({ ctx }) {
  const { saved, values, number, toggle } = useOrdering(ctx, [
    "unpaidOrders",
    "maxPieces",
    "prepPerOrder",
    "customerCancel",
  ]);
  return (
    <Section
      ctx={ctx}
      id="phone"
      hint="Limits that protect you from orders nobody collects."
      section="ordering"
      values={values}
      saved={saved}
    >
      <div className="a-pair">
        {number(
          "unpaidOrders",
          "Unpaid orders one person can have",
          "0 means no limit",
        )}
        {number("maxPieces", "Most items in one phone order", "0 means no limit")}
      </div>
      {number(
        "prepPerOrder",
        "Minutes each order adds to the wait",
        "Used for the waiting time customers see.",
      )}
      {toggle(
        "customerCancel",
        "Customers can cancel",
        "Only until you start cooking.",
      )}
    </Section>
  );
}

function BillsAndAlerts({ ctx }) {
  const { saved, values, toggle } = useOrdering(ctx, [
    "roundOff",
    "stackCoupons",
    "notifyReady",
    "sound",
  ]);
  return (
    <Section
      ctx={ctx}
      id="bills"
      section="ordering"
      values={values}
      saved={saved}
    >
      {toggle("roundOff", "Round bills to whole rupees")}
      {toggle(
        "stackCoupons",
        "Give offer code and loyalty together",
        "Off gives whichever saves the customer more.",
      )}
      {toggle(
        "notifyReady",
        "WhatsApp when food is ready",
        "To people who said yes to messages.",
      )}
      {toggle("sound", "Ring a bell for new orders")}
      <button
        type="button"
        className="btn text"
        onClick={() => chime([659, 880, 1109])}
      >
        <Bell size={16} /> Hear the bell
      </button>
    </Section>
  );
}

const paymentValues = (s) => ({
  payments: { online: !!s.payments.online, counter: !!s.payments.counter },
  upi: (s.upi || "").trim(),
  payee: (s.payee || "").trim(),
});

function Payments({ ctx }) {
  const [d, setD] = useState(() => paymentValues(ctx.db.settings));
  return (
    <Section
      ctx={ctx}
      id="payments"
      section="payments"
      values={() => paymentValues(d)}
      saved={() => paymentValues(ctx.db.settings)}
    >
      <Toggle
        label="Pay online from the phone"
        checked={d.payments.online}
        onChange={(online) =>
          setD({ ...d, payments: { ...d.payments, online } })
        }
      />
      <Toggle
        label="Pay at the counter"
        checked={d.payments.counter}
        onChange={(counter) =>
          setD({ ...d, payments: { ...d.payments, counter } })
        }
      />
      <div className="a-pair">
        <Field
          label="UPI ID for the counter QR"
          hint="Leave blank to hide the QR"
        >
          <input
            value={d.upi}
            maxLength={80}
            placeholder="yourstall@bank"
            onChange={(e) => setD({ ...d, upi: e.target.value })}
          />
        </Field>
        <Field label="Name shown in the UPI app">
          <input
            value={d.payee}
            maxLength={40}
            onChange={(e) => setD({ ...d, payee: e.target.value })}
          />
        </Field>
      </div>
    </Section>
  );
}

function Loyalty({ ctx }) {
  const [rules, setRules] = useState(() => structuredClone(ctx.db.rules));
  const change = (i, key, value) =>
    setRules((list) =>
      list.map((r, n) => (n === i ? { ...r, [key]: value } : r)),
    );
  const numbers = (list) =>
    list.map((r) => ({
      streak: Number(r.streak),
      days: Number(r.days),
      spend: Number(r.spend),
      discount: Number(r.discount),
    }));
  return (
    <Card
      {...part("loyalty")}
      hint="A customer reaches a level by meeting any one of its targets."
    >
      <form
        className="a-form"
        onSubmit={(e) => {
          e.preventDefault();
          ctx.run(
            { action: "rules", rules: numbers(rules) },
            "Loyalty levels saved",
          );
        }}
      >
        <div className="a-levels">
          {rules.map((r, i) => (
            <fieldset key={i}>
              <legend>
                <Award size={16} /> Level {i + 1}
              </legend>
              {[
                ["discount", "Discount %", 0],
                ["spend", "Spent ₹", 1],
                ["days", "Visit days", 1],
                ["streak", "Days in a row", 1],
              ].map(([key, label, min]) => (
                <label className="field" key={key}>
                  <span>{label}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={min}
                    required
                    value={r[key]}
                    onChange={(e) => change(i, key, e.target.value)}
                  />
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <SaveButton
          dirty={!same(numbers(rules), numbers(ctx.db.rules))}
          busy={ctx.busy}
        />
      </form>
    </Card>
  );
}

// The logo in flat colour. A printed copy of LogoMark loses its gradient,
// because the gradient it points to is hidden on the page while printing.
function PosterMark({ logo }) {
  if (logo) return <img className="a-posterLogo" src={logo} alt="" />;
  return (
    <svg width="60" height="60" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="15" fill="#8f5532" />
      <path d="M10 25h28c0 8.5-6 14-14 14S10 33.5 10 25Z" fill="#fff" />
      <path
        d="M18 20c-3-4 3-5 0-9m7 9c-3-4 3-5 0-9m7 9c-3-4 3-5 0-9"
        fill="none"
        stroke="#f3d9a0"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Poster({ ctx }) {
  const s = ctx.db.settings;
  const paper = useRef();
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(location.origin + "/"), []);
  return (
    <Card {...part("poster")} hint="Print it and put it on the counter.">
      <div className="a-posterWrap">
        <div className="poster" ref={paper}>
          <PosterMark logo={s.logo} />
          <h2>{s.name}</h2>
          <span lang="hi">{s.hindi}</span>
          <p>Scan, order, get your token</p>
          {url && <Qr text={url} size={180} label={"Link to " + url} />}
          <small>{url}</small>
        </div>
        <button
          className="btn ghost"
          onClick={() => printNode(paper.current, "poster")}
        >
          <Printer size={16} /> Print poster
        </button>
        {(url.includes("localhost") || url.includes("127.0.0.1")) && (
          <p className="a-warn">
            This address only works on this computer. Print it again once the
            site is online.
          </p>
        )}
      </div>
    </Card>
  );
}

function Services({ ctx }) {
  const { providers } = ctx.db;
  const rows = [
    ["Google sign-in", "google", "GOOGLE_CLIENT_ID"],
    ["Razorpay payments", "razorpay", "RAZORPAY_KEY_ID"],
    ["WhatsApp messages", "whatsapp", "WHATSAPP_TOKEN, WHATSAPP_PHONE_ID"],
  ];
  return (
    <Card
      {...part("services")}
      hint="Keys live in the .env.local file, never in the browser."
    >
      <ul className="a-keys">
        {rows.map(([label, key, variable]) => (
          <li key={key}>
            <span>
              <b>{label}</b>
              <small>
                {variable} · {providers[key].id}
              </small>
            </span>
            <em
              className={"a-status " + (providers[key].dummy ? "soon" : "on")}
            >
              {providers[key].dummy ? "Practice" : "Live"}
            </em>
          </li>
        ))}
      </ul>
      {providers.demo && (
        <p className="a-quiet">
          Demo mode: sign-in, payments and messages are stand-ins, and data stays
          on this computer.
        </p>
      )}
    </Card>
  );
}

export default function StallSettings({ ctx }) {
  const jump = (id) =>
    document
      .getElementById("set-" + id)
      .scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <>
      <PageHead title="Settings" hint="Each card saves on its own." />
      <div className="a-settings">
        <nav aria-label="Settings groups">
          {parts.map(([id, label, Icon]) => (
            <button key={id} onClick={() => jump(id)}>
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <div>
          <StallDetails ctx={ctx} />
          <Hours ctx={ctx} />
          <EatAndPack ctx={ctx} />
          <PhoneRules ctx={ctx} />
          <BillsAndAlerts ctx={ctx} />
          <Payments ctx={ctx} />
          <Loyalty ctx={ctx} />
          <Poster ctx={ctx} />
          <Services ctx={ctx} />
        </div>
      </div>
    </>
  );
}
