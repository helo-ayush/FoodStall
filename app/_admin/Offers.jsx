// Ways to bring people back: discount codes, a banner on the menu, and
// WhatsApp messages to people who said yes.
import { useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Send,
  Eye,
  EyeOff,
  BadgePercent,
  Megaphone,
  MessageCircle,
  CheckCheck,
  Users,
} from "lucide-react";
import { Modal, Toggle, Field } from "../_ui/kit";
import { PageHead, Card, Seg, Confirm, Blank, useUnsaved } from "./parts";
import {
  pretty,
  time,
  day,
  shift,
  firstName,
  money,
} from "../../lib/model.mjs";
import { offerText } from "../../lib/pricing.mjs";

function standing(o, today) {
  if (!o.active) return ["off", "Switched off"];
  if (o.from && today < o.from) return ["soon", "Starts " + pretty(o.from)];
  if (o.until && today > o.until) return ["off", "Ended"];
  if (o.limit && o.uses >= o.limit) return ["off", "All used up"];
  return ["on", "Running"];
}

function Deal({ kind, value }) {
  return (
    <div className="a-deal">
      <b>
        {kind === "percent" ? (value || 0) + "%" : money(Number(value) || 0)}
      </b>
      <small>OFF</small>
    </div>
  );
}

function OfferEditor({ ctx, offer, close }) {
  const { run, busy } = ctx;
  const [d, setD] = useState(() => ({
    code: "",
    title: "",
    kind: "percent",
    value: "",
    min: "",
    cap: "",
    from: "",
    until: "",
    limit: "",
    once: false,
    firstOnly: false,
    active: true,
    public: true,
    ...offer,
    ...(offer.id && {
      min: offer.min || "",
      cap: offer.cap || "",
      limit: offer.limit || "",
    }),
  }));
  const set = (patch) => setD((old) => ({ ...old, ...patch }));
  const [leave, question] = useUnsaved(d, close);
  const input = (key, extra) => (
    <input
      value={d[key]}
      onChange={(e) => set({ [key]: e.target.value })}
      {...extra}
    />
  );
  async function save(e) {
    e.preventDefault();
    const ok = await run(
      {
        ...d,
        action: "offer",
        id: offer.id,
        value: Number(d.value),
        min: Number(d.min) || 0,
        cap: Number(d.cap) || 0,
        limit: Number(d.limit) || 0,
      },
      "Offer saved",
    );
    if (ok) close();
  }
  return (
    <Modal
      title={offer.id ? "Edit " + offer.code : "New offer"}
      close={leave}
      kind="sheet"
      className="a-offerEditor"
      footer={
        <button className="btn wide" form="offerForm" disabled={busy}>
          Save offer
        </button>
      }
    >
      <div className="a-ticketPreview" aria-hidden="true">
        <Deal kind={d.kind} value={d.value} />
        <div>
          <b>{d.code || "CODE"}</b>
          <span>{d.title || "Your offer title"}</span>
          <small>
            {Number(d.value)
              ? offerText({
                  kind: d.kind,
                  value: Number(d.value),
                  cap: Number(d.cap),
                  min: Number(d.min),
                })
              : "Set the discount below"}
          </small>
        </div>
      </div>
      <form className="a-editorForm" id="offerForm" onSubmit={save}>
        <section>
          <h3>The deal</h3>
          <div className="a-pair">
            <Field label="Code" hint="3 to 16 letters or numbers">
              <input
                required
                minLength={3}
                value={d.code}
                maxLength={16}
                placeholder="CHAI10"
                onChange={(e) =>
                  set({
                    code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                  })
                }
              />
            </Field>
            <Field label="Title">
              {input("title", {
                required: true,
                maxLength: 60,
                placeholder: "e.g. Evening chai deal",
              })}
            </Field>
          </div>
          <Seg
            value={d.kind}
            onChange={(kind) => set({ kind })}
            label="Discount type"
            items={[
              ["percent", "Percent off"],
              ["flat", "Rupees off"],
            ]}
          />
          <div className="a-pair three">
            <Field label={d.kind === "percent" ? "Percent (%)" : "Rupees (₹)"}>
              {input("value", {
                type: "number",
                inputMode: "numeric",
                min: 1,
                max: d.kind === "percent" ? 90 : 10000,
                required: true,
              })}
            </Field>
            <Field label="Minimum order (₹)">
              {input("min", { type: "number", min: 0, placeholder: "None" })}
            </Field>
            {d.kind === "percent" && (
              <Field label="Most it takes off (₹)">
                {input("cap", { type: "number", min: 0, placeholder: "No cap" })}
              </Field>
            )}
          </div>
        </section>
        <section>
          <h3>How long</h3>
          <div className="a-pair three">
            <Field label="Starts">{input("from", { type: "date" })}</Field>
            <Field label="Ends">{input("until", { type: "date" })}</Field>
            <Field label="Total uses">
              {input("limit", {
                type: "number",
                min: 0,
                placeholder: "No limit",
              })}
            </Field>
          </div>
        </section>
        <section>
          <h3>Who can use it</h3>
          <Toggle
            label="Once per person"
            checked={d.once}
            onChange={(once) => set({ once })}
          />
          <Toggle
            label="First order only"
            checked={d.firstOnly}
            onChange={(firstOnly) => set({ firstOnly })}
          />
          <Toggle
            label="Show it on the customer menu"
            hint="Off means only people you tell the code to."
            checked={d.public}
            onChange={(v) => set({ public: v })}
          />
          <Toggle
            label="Switched on"
            checked={d.active}
            onChange={(active) => set({ active })}
          />
        </section>
      </form>
      {question}
    </Modal>
  );
}

function Coupons({ ctx }) {
  const { db, run, busy } = ctx;
  const [editing, setEditing] = useState(null),
    [removing, setRemoving] = useState(null);
  return (
    <>
      <div className="a-toolRow">
        <p className="a-quiet">Codes work on phones and at the counter.</p>
        <button className="btn" onClick={() => setEditing({})}>
          <Plus size={18} /> New offer
        </button>
      </div>
      <div className="a-coupons">
        {db.offers.map((o) => {
          const [tone, text] = standing(o, db.date);
          return (
            <article
              className={"a-coupon " + tone}
              key={o.id}
              data-reveal=""
              aria-label={o.code}
            >
              <header>
                <Deal kind={o.kind} value={o.value} />
                <div>
                  <b>{o.code}</b>
                  <h3>{o.title}</h3>
                  <p>{offerText(o)}</p>
                </div>
              </header>
              <div className="a-couponBody">
                <p className="a-tags">
                  <span className={"a-status " + tone}>{text}</span>
                  <span>
                    {o.public ? <Eye size={13} /> : <EyeOff size={13} />}
                    {o.public ? "On the menu" : "Private"}
                  </span>
                  {o.once && <span>Once each</span>}
                  {o.firstOnly && <span>First order</span>}
                  {o.until && <span>Ends {pretty(o.until)}</span>}
                </p>
                <p className="a-used">
                  Used <b>{o.uses}</b>
                  {o.limit ? " of " + o.limit : ""}{" "}
                  {o.uses === 1 && !o.limit ? "time" : "times"}
                  {o.limit > 0 && (
                    <i>
                      <b
                        style={{
                          width: Math.min(100, (o.uses / o.limit) * 100) + "%",
                        }}
                      />
                    </i>
                  )}
                </p>
              </div>
              <footer>
                <Toggle
                  label={o.active ? "On" : "Off"}
                  checked={o.active}
                  disabled={busy}
                  onChange={(active) =>
                    run(
                      { action: "toggleOffer", id: o.id, active },
                      o.code + (active ? " is on" : " is off"),
                    )
                  }
                />
                <button
                  className="iconBtn"
                  aria-label={"Edit " + o.code}
                  onClick={() => setEditing(o)}
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="iconBtn"
                  aria-label={"Delete " + o.code}
                  onClick={() => setRemoving(o)}
                >
                  <Trash2 size={16} />
                </button>
              </footer>
            </article>
          );
        })}
      </div>
      {!db.offers.length && (
        <Blank icon={BadgePercent} title="No offers yet">
          <p>Make a code to give your regulars a reason to come back.</p>
        </Blank>
      )}
      {editing && (
        <OfferEditor ctx={ctx} offer={editing} close={() => setEditing(null)} />
      )}
      {removing && (
        <Confirm
          title={"Delete " + removing.code + "?"}
          yes="Delete offer"
          busy={busy}
          close={() => setRemoving(null)}
          onYes={async () => {
            await run(
              { action: "removeOffer", id: removing.id },
              "Offer deleted",
            );
            setRemoving(null);
          }}
        >
          <p>The code stops working. Past bills keep their discount.</p>
        </Confirm>
      )}
    </>
  );
}

function Banner({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings;
  const [text, setText] = useState(s.announcement || "");
  const save = (announcement) =>
    run(
      {
        action: "settings",
        section: "stall",
        values: { ...s, announcement },
      },
      announcement ? "Banner is live" : "Banner taken down",
    );
  return (
    <div className="a-bannerGrid">
      <Card
        title="Banner on the menu"
        hint="One line at the top of the customer site."
        icon={Megaphone}
      >
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            save(text.trim());
          }}
        >
          <Field label="What should it say?" hint={text.length + " of 140"}>
            <textarea
              rows={2}
              value={text}
              maxLength={140}
              placeholder="e.g. Fresh jalebi from 5 pm today"
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <div className="a-chips">
            {[
              "Fresh jalebi from 5 pm today",
              "Rainy day? Hot chai is ready",
              "Closed this Sunday. See you Monday",
            ].map((line) => (
              <button type="button" key={line} onClick={() => setText(line)}>
                {line}
              </button>
            ))}
          </div>
          <div className="a-pairButtons">
            <button
              type="button"
              className="btn ghost"
              disabled={busy || !s.announcement}
              onClick={() => {
                setText("");
                save("");
              }}
            >
              Take it down
            </button>
            <button
              className="btn"
              disabled={
                busy || !text.trim() || text.trim() === (s.announcement || "")
              }
            >
              Put it up
            </button>
          </div>
        </form>
      </Card>
      <Card title="How it looks" hint={s.announcement ? "Live now" : "Preview"}>
        <div className="a-siteMock">
          <header>
            <b>{s.name}</b>
            <i />
          </header>
          {text.trim() ? (
            <p>
              <Megaphone size={15} /> {text}
            </p>
          ) : (
            <p className="none">No banner</p>
          )}
          <span />
          <span />
          <span />
        </div>
      </Card>
    </div>
  );
}

const groups = [
  ["all", "Everyone", "Said yes to offers"],
  ["regular", "Regulars", "3 visits or more"],
  ["loyal", "Loyalty members", "Have a discount level"],
  ["lapsed", "Missing", "Not seen for 2 weeks"],
  ["new", "New faces", "1 visit or none"],
];
// Mirrors the server's audience rules so the count is right before sending.
function reach(users, key, today) {
  const stopped = new Set(users.flatMap((u) => u.stopped || []));
  const chosen = users.filter((u) => {
    if (!u.optIn || !u.phone || stopped.has(u.phone)) return false;
    if (key === "loyal") return u.level > 0;
    if (key === "regular") return u.visits >= 3;
    if (key === "lapsed")
      return !u.lastVisit || u.lastVisit < shift(today, -14);
    if (key === "new") return u.visits <= 1;
    return true;
  });
  return [...new Map(chosen.map((u) => [u.phone, u])).values()];
}
const starters = [
  [
    "Weekend deal",
    "Hi {name}! This weekend at {stall}: use {code} on your order. See you at the stall.",
  ],
  [
    "We miss you",
    "{name}, your usual is waiting at {stall}. Show code {code} for a treat.",
  ],
  [
    "New on the menu",
    "Hi {name}, something new just landed on the {stall} menu. Come try it today!",
  ],
];

function WhatsApp({ ctx }) {
  const { db, run, busy, notify } = ctx,
    s = db.settings;
  const live = db.offers.filter((o) => standing(o, db.date)[0] === "on");
  const [audience, setAudience] = useState("all"),
    [message, setMessage] = useState(starters[0][1]),
    // Not a first-order code: regulars would find it refused.
    [code, setCode] = useState(live.find((o) => !o.firstOnly)?.code || ""),
    [confirm, setConfirm] = useState(false);
  const people = reach(db.users, audience, db.date);
  const sample = people[0];
  const fill = (text) =>
    text
      .replaceAll("{name}", sample ? firstName(sample.name) : "there")
      .replaceAll("{stall}", s.name)
      .replaceAll("{code}", code || "CODE");
  const when = (stamp) => pretty(day(stamp)) + ", " + time(stamp);
  const many = people.length === 1 ? "person" : "people";

  return (
    <>
      {db.providers.whatsapp.dummy && (
        <p className="a-demo">
          Practice mode: messages are recorded here and not actually sent.
        </p>
      )}
      <div className="a-whatsapp">
        <Card title="Write a message" icon={MessageCircle}>
          <p className="a-label">1. Who gets it?</p>
          <div className="a-audience" role="radiogroup" aria-label="Send to">
            {groups.map(([key, label, hint]) => (
              <button
                key={key}
                role="radio"
                aria-checked={audience === key}
                onClick={() => setAudience(key)}
              >
                <b>{reach(db.users, key, db.date).length}</b>
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </div>
          <p className="a-label">2. What does it say?</p>
          <div className="a-chips">
            {starters.map(([label, text]) => (
              <button
                key={label}
                aria-pressed={message === text}
                onClick={() => setMessage(text)}
              >
                {label}
              </button>
            ))}
          </div>
          <textarea
            rows={4}
            maxLength={600}
            aria-label="Message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="a-chips small">
            <span>Add:</span>
            {[
              ["{name}", "Their name"],
              ["{stall}", "Stall name"],
              ["{code}", "Offer code"],
            ].map(([tag, label]) => (
              <button
                key={tag}
                onClick={() => setMessage((m) => m.trimEnd() + " " + tag)}
              >
                <Plus size={13} /> {label}
              </button>
            ))}
          </div>
          <Field label="Offer code in this message">
            <select value={code} onChange={(e) => setCode(e.target.value)}>
              <option value="">No code</option>
              {live.map((o) => (
                <option key={o.id} value={o.code}>
                  {o.code} · {offerText(o)}
                </option>
              ))}
            </select>
          </Field>
          {live.find((o) => o.code === code)?.firstOnly && (
            <p className="a-quiet">
              This code only works on a first order. People who have ordered
              before will find it refused.
            </p>
          )}
          <button
            className="btn wide whatsapp a-send"
            disabled={busy || !people.length || !message.trim()}
            onClick={() => {
              if (message.includes("{code}") && !code)
                return notify("Pick an offer code, or remove {code}.");
              setConfirm(true);
            }}
          >
            <Send size={18} /> Send to {people.length} {many}
          </button>
        </Card>

        <div className="a-stackCol">
          <Card title="Preview" hint={sample ? "For " + sample.name : ""}>
            <div className="a-chat">
              <header>{s.name}</header>
              <p>
                {fill(message) || "…"}
                <span>
                  {time(Date.now())} <CheckCheck size={14} />
                </span>
              </p>
            </div>
          </Card>
          <Card title="Sent" icon={Send}>
            {db.broadcasts.length ? (
              <ul className="a-sent">
                {db.broadcasts.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <p>{b.message}</p>
                    <small>
                      <Users size={12} /> {b.sent} sent
                      {b.failed ? ", " + b.failed + " failed" : ""} ·{" "}
                      {when(b.created)}
                      {b.code ? " · " + b.code : ""}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="a-quiet">Nothing sent yet.</p>
            )}
            <details className="a-log">
              <summary>
                Every message, including “your order is ready” (
                {db.messages.length})
              </summary>
              <ul className="a-sent">
                {db.messages.slice(0, 30).map((m) => (
                  <li key={m.id}>
                    <p>
                      <b>
                        {m.name} · +91 {m.to}
                      </b>
                      {m.text}
                    </p>
                    <small>
                      {when(m.created)} · {m.status}
                    </small>
                  </li>
                ))}
              </ul>
            </details>
          </Card>
        </div>
      </div>

      {confirm && (
        <Modal
          title={"Send to " + people.length + " " + many + "?"}
          close={() => setConfirm(false)}
        >
          <div className="stack">
            <div className="a-chat">
              <p>{fill(message)}</p>
            </div>
            <p className="a-quiet">
              Only people who ticked “send me offers” get it.
            </p>
            <div className="a-pairButtons">
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Not yet
              </button>
              <button
                className="btn whatsapp"
                disabled={busy}
                onClick={async () => {
                  const sent = await run({
                    action: "broadcast",
                    audience,
                    message,
                    code,
                  });
                  if (sent)
                    notify(
                      sent.messages +
                        (sent.messages === 1 ? " message" : " messages") +
                        (db.providers.whatsapp.dummy
                          ? " recorded (practice mode)"
                          : " sent"),
                    );
                  setConfirm(false);
                }}
              >
                <Send size={17} /> Send now
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export default function Offers({ ctx }) {
  const [tab, setTab] = useState("codes");
  return (
    <>
      <PageHead title="Offers" hint="Give people a reason to come back.">
        <Seg
          value={tab}
          onChange={setTab}
          label="Offer tools"
          items={[
            ["codes", "Offer codes"],
            ["banner", "Menu banner"],
            ["whatsapp", "WhatsApp"],
          ]}
        />
      </PageHead>
      <div className="a-swap" key={tab}>
        {tab === "codes" ? (
          <Coupons ctx={ctx} />
        ) : tab === "banner" ? (
          <Banner ctx={ctx} />
        ) : (
          <WhatsApp ctx={ctx} />
        )}
      </div>
    </>
  );
}
