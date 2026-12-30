// Who comes to the stall: how often, what they like, and whether they want
// offers on WhatsApp.
import { useState } from "react";
import {
  Download,
  MessageCircle,
  Phone,
  ChevronRight,
  Users,
  UserCheck,
  Repeat,
  CalendarX,
  BellOff,
} from "lucide-react";
import { Modal, SearchBox, downloadCsv } from "../_ui/kit";
import { PageHead, Blank, Avatar, CountUp, Confirm } from "./parts";
import { money, pretty, shift, tokenText } from "../../lib/model.mjs";

export default function Customers({ ctx }) {
  const { db, run, busy } = ctx;
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [openId, setOpen] = useState(null),
    [stopping, setStopping] = useState(false);
  const q = query.trim().toLowerCase();
  const tests = {
    all: () => true,
    opted: (u) => u.optIn && u.phone,
    regular: (u) => u.visits >= 3,
    lapsed: (u) => u.visits > 0 && u.lastVisit < shift(db.date, -14),
  };
  const list = db.users
    .filter(tests[filter])
    .filter((u) =>
      [u.name, u.email, u.phone].some((v) => v?.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.spend - a.spend);
  const opted = db.users.filter(tests.opted);
  const open = db.users.find((u) => u.id === openId);
  const orders = open ? db.orders.filter((o) => o.customer === open.id) : [];
  const passes = open ? db.passes.filter((p) => p.customer === open.id) : [];
  const likes = Object.entries(
    orders
      .filter((o) => o.status !== "Cancelled")
      .flatMap((o) => o.items)
      .reduce((m, i) => {
        m[i.name] = (m[i.name] || 0) + i.qty;
        return m;
      }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return (
    <>
      <PageHead title="Customers" hint="Tap a person to see what they order.">
        <button
          className="btn ghost"
          disabled={!opted.length}
          onClick={() =>
            downloadCsv("whatsapp-opt-ins.csv", [
              ["Name", "WhatsApp", "Visits", "Spent"],
              ...opted.map((u) => [u.name, "91" + u.phone, u.visits, u.spend]),
            ])
          }
        >
          <Download size={16} /> WhatsApp list
        </button>
      </PageHead>

      <div className="a-filters" role="group" aria-label="Show">
        {[
          ["all", "All customers", Users],
          ["opted", "Want offers", UserCheck],
          ["regular", "Regulars", Repeat],
          ["lapsed", "Not seen lately", CalendarX],
        ].map(([key, label, Icon]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            data-reveal=""
          >
            <span>
              <Icon size={19} />
            </span>
            <b>
              <CountUp value={db.users.filter(tests[key]).length} />
            </b>
            <small>{label}</small>
          </button>
        ))}
      </div>

      <div className="a-toolRow">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="Name, phone or email"
        />
      </div>

      {list.length ? (
        <section className="a-card a-peopleTable" data-reveal="">
          <div className="a-peopleHead" aria-hidden="true">
            <span>Customer</span>
            <span>WhatsApp</span>
            <span>Visits</span>
            <span>Spent</span>
            <span>Loyalty</span>
            <span>Last visit</span>
          </div>
          <ul>
            {list.map((u) => (
              <li key={u.id}>
                <button onClick={() => setOpen(u.id)}>
                  <span className="who">
                    <Avatar name={u.name} />
                    <span>
                      <b>{u.name}</b>
                      <small>{u.email}</small>
                    </span>
                  </span>
                  <span className="wa">
                    {u.phone ? (
                      <em className={u.optIn ? "yes" : ""}>
                        <MessageCircle size={14} /> {u.phone}
                      </em>
                    ) : (
                      <em className="none">No number</em>
                    )}
                  </span>
                  <span className="num">
                    {u.visits}
                    <i> visits</i>
                  </span>
                  <span className="num strong">{money(u.spend)}</span>
                  <span className="num">
                    {u.discount ? (
                      <em className="level">{u.discount}% off</em>
                    ) : (
                      <em className="none">None yet</em>
                    )}
                  </span>
                  <span className="num last">
                    {u.lastVisit ? pretty(u.lastVisit) : "Never"}
                  </span>
                  <ChevronRight size={18} className="go" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <Blank icon={Users} title="Nobody matches">
          <p>Try another filter or search.</p>
        </Blank>
      )}

      {open && (
        <Modal title={open.name} close={() => setOpen(null)} kind="drawer">
          <div className="a-person">
            <div className="a-personTop">
              <Avatar name={open.name} size={64} />
              <div>
                <p>{open.email}</p>
                {open.phone ? (
                  <a href={"tel:+91" + open.phone}>
                    <Phone size={14} /> +91 {open.phone}
                  </a>
                ) : (
                  <p>No phone number</p>
                )}
                <span className={"a-status " + (open.optIn ? "on" : "off")}>
                  {open.optIn ? "Wants offers" : "No offers"}
                </span>
              </div>
            </div>
            <dl className="a-facts">
              <div>
                <dt>Visits</dt>
                <dd>{open.visits}</dd>
              </div>
              <div>
                <dt>Spent</dt>
                <dd>{money(open.spend)}</dd>
              </div>
              <div>
                <dt>Discount</dt>
                <dd>{open.discount || 0}%</dd>
              </div>
              <div>
                <dt>Best streak</dt>
                <dd>{open.best}</dd>
              </div>
            </dl>
            {likes.length > 0 && (
              <>
                <h3>Favourites</h3>
                <div className="a-tags">
                  {likes.map(([name, n]) => (
                    <span key={name}>
                      {name} × {n}
                    </span>
                  ))}
                </div>
              </>
            )}
            {passes.length > 0 && (
              <>
                <h3>Tiffin passes</h3>
                <ul className="a-history2">
                  {passes.map((p) => {
                    const dead = p.status === "Cancelled" || p.end < db.date;
                    return (
                      <li key={p.id} className={dead ? "dead" : ""}>
                        <span>
                          <b>{p.name}</b>
                          <small>
                            {p.status === "Cancelled"
                              ? "Cancelled"
                              : p.end < db.date
                                ? "Ended " + pretty(p.end)
                                : "Runs until " + pretty(p.end)}
                          </small>
                        </span>
                        <strong>{money(p.amount)}</strong>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <h3>Orders</h3>
            {orders.length ? (
              <ul className="a-history2">
                {orders.slice(0, 20).map((o) => (
                  <li
                    key={o.id}
                    className={o.status === "Cancelled" ? "dead" : ""}
                  >
                    <span>
                      <b>{o.items.map((i) => i.name).join(", ")}</b>
                      <small>
                        {pretty(o.date)} · Token {tokenText(o.token)} ·{" "}
                        {o.status}
                      </small>
                    </span>
                    <strong>{money(o.amount)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="a-quiet">No orders yet.</p>
            )}
            {open.optIn && (
              <button
                className="btn text danger"
                onClick={() => setStopping(true)}
              >
                <BellOff size={16} /> Stop sending them offers
              </button>
            )}
          </div>
          {stopping && (
            <Confirm
              title="Stop offers?"
              yes="Stop offers"
              busy={busy}
              close={() => setStopping(false)}
              onYes={async () => {
                await run(
                  { action: "optOut", id: open.id },
                  "They will not get offers any more",
                );
                setStopping(false);
              }}
            >
              <p>
                {open.name} will not get WhatsApp offers. Only they can switch
                it back on.
              </p>
            </Confirm>
          )}
        </Modal>
      )}
    </>
  );
}
