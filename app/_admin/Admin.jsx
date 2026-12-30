// The owner's side: a sidebar on a computer, a bottom bar on a phone, and the
// open or paused switch within reach on every screen.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  ChefHat,
  ReceiptIndianRupee,
  UtensilsCrossed,
  CirclePlus,
  BadgePercent,
  Users,
  CalendarCheck,
  Settings,
  Store,
  MonitorPlay,
  LogOut,
  Ellipsis,
  BellRing,
  X,
  Play,
  ChevronRight,
  Plus,
} from "lucide-react";
import { LogoMark } from "../_ui/icons";
import { Modal, chime } from "../_ui/kit";
import { useReveal, useMedia } from "./parts";
import Today from "./Today";
import Kitchen from "./Kitchen";
import Billing from "./Billing";
import Dishes from "./Dishes";
import Addons from "./Addons";
import Offers from "./Offers";
import Customers from "./Customers";
import Passes from "./Passes";
import StallSettings from "./StallSettings";
import { kitchenOrders } from "../../lib/pricing.mjs";
import { money, tokenText } from "../../lib/model.mjs";

const pages = {
  today: ["/admin", "Today", LayoutDashboard, Today],
  kitchen: ["/admin/kitchen", "Kitchen", ChefHat, Kitchen],
  billing: ["/admin/billing", "Billing", ReceiptIndianRupee, Billing],
  menu: ["/admin/menu", "Menu", UtensilsCrossed, Dishes],
  addons: ["/admin/addons", "Extras", CirclePlus, Addons],
  offers: ["/admin/offers", "Offers", BadgePercent, Offers],
  customers: ["/admin/customers", "Customers", Users, Customers],
  passes: ["/admin/passes", "Passes", CalendarCheck, Passes],
  settings: ["/admin/settings", "Settings", Settings, StallSettings],
};
const sections = [
  ["Every day", ["today", "kitchen", "billing"]],
  ["Your food", ["menu", "addons"]],
  ["Your customers", ["offers", "customers", "passes"]],
  ["Your stall", ["settings"]],
];
const bottom = ["today", "kitchen", "billing", "menu"];
const more = ["addons", "offers", "customers", "passes", "settings"];
const moreHint = {
  addons: "Choices and add-ons",
  offers: "Codes and WhatsApp",
  customers: "Who comes back",
  passes: "Daily tiffin plans",
  settings: "Hours, payments, more",
};

function StallSwitch({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings,
    state = db.state;
  if (db.closed)
    return (
      <div className="a-stall off">
        <i className="a-dot" />
        <span>
          <small>Stall</small>
          <b>Closed today</b>
        </span>
        <button
          className="btn small green"
          disabled={busy}
          onClick={() =>
            run(
              { action: "reopen", date: db.date },
              "The stall is open again",
            )
          }
        >
          Reopen
        </button>
      </div>
    );
  const [tone, text] = s.paused
    ? ["paused", "Paused"]
    : state.open
      ? ["open", "Open"]
      : ["off", state.reason === "off" ? "Weekly off" : "Outside hours"];
  return (
    <label className={"a-stall " + tone}>
      <i className="a-dot" />
      <span>
        <small>Phone orders</small>
        <b>{text}</b>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label="Take orders from phones"
        checked={!s.paused}
        disabled={busy}
        onChange={(e) =>
          run(
            {
              action: "pause",
              paused: !e.target.checked,
              note: s.pauseNote || "",
            },
            e.target.checked
              ? "Phone ordering is on"
              : "Phone ordering is paused",
          )
        }
      />
      <em aria-hidden="true" />
    </label>
  );
}

function NavLinks({ current, waiting }) {
  const ref = useRef(null),
    [pill, setPill] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => {
      const on = el.querySelector("a.on");
      // Rects, not offsetTop: a group that is still sliding in would
      // otherwise become the offset parent and put the pill in the wrong place.
      const at = on?.getBoundingClientRect();
      setPill(
        on && {
          y: at.top - el.getBoundingClientRect().top + el.scrollTop,
          h: at.height,
        },
      );
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [current]);
  return (
    <nav aria-label="Counter sections" ref={ref}>
      {pill && (
        <i
          className="a-navPill"
          aria-hidden="true"
          style={{ height: pill.h, transform: `translateY(${pill.y}px)` }}
        />
      )}
      {sections.map(([title, keys]) => (
        <div key={title} className="a-navGroup">
          <p>{title}</p>
          {keys.map((key) => {
            const [href, label, Icon] = pages[key];
            return (
              <Link
                key={key}
                href={href}
                className={current === key ? "on" : ""}
                aria-current={current === key ? "page" : undefined}
              >
                <Icon size={20} />
                <span>{label}</span>
                {key === "kitchen" && waiting > 0 && (
                  <b key={waiting} title={waiting + " new orders"}>
                    {waiting}
                  </b>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export default function Admin({ ctx }) {
  const { db, path, logout } = ctx;
  const current =
    Object.keys(pages).find((k) => pages[k][0] === path) || "today";
  const [, title, , Page] = pages[current];
  const orders = kitchenOrders(db.orders, db.date);
  const count = (status) => orders.filter((o) => o.status === status).length;
  const waiting = count("New");

  const [menu, setMenu] = useState(false),
    [arrived, setArrived] = useState(null),
    [scrolled, setScrolled] = useState(false),
    [now, setNow] = useState(Date.now());
  const work = useRef(null);
  useReveal(work, current);
  // Only one of the two shells is drawn: the logo's gradient goes missing if
  // a second copy of it sits in a hidden part of the page.
  const phone = useMedia("(max-width: 819px)");

  // A bell and a card for orders that arrive from phones.
  const seen = useRef(null);
  useEffect(() => {
    const fresh = orders.filter(
      (o) => o.channel === "online" && o.status === "New",
    );
    if (seen.current) {
      const news = fresh.filter((o) => !seen.current.has(o.id));
      if (news.length) {
        if (db.settings.sound) chime([659, 880, 1109]);
        setArrived(news[0]);
      }
    }
    seen.current = new Set([
      ...(seen.current || []),
      ...fresh.map((o) => o.id),
    ]);
  }, [db]);
  useEffect(() => {
    if (!arrived) return;
    const id = setTimeout(() => setArrived(null), 12000);
    return () => clearTimeout(id);
  }, [arrived]);
  useEffect(() => {
    document.title = (waiting ? "(" + waiting + ") " : "") + db.settings.name;
  }, [waiting, db.settings.name]);
  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 6);
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    const id = setInterval(() => setNow(Date.now()), 20000);
    return () => {
      window.removeEventListener("scroll", scroll);
      clearInterval(id);
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setMenu(false);
  }, [path]);

  const clock = new Date(now).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
  const brand = db.settings.logo ? (
    <img src={db.settings.logo} alt="" />
  ) : (
    <LogoMark size={42} />
  );

  return (
    <div className="admin">
      {!phone && (
        <aside className="a-side">
          <Link className="a-brand" href="/admin">
            {brand}
            <span>
              <b>{db.settings.name}</b>
              <small>Owner counter</small>
            </span>
          </Link>
          <NavLinks current={current} waiting={waiting} />
          <div className="a-sideFoot">
            <a href="/" target="_blank" rel="noreferrer" title="Customer site">
              <Store size={18} /> <span>Customer site</span>
            </a>
            <a href="/board" target="_blank" rel="noreferrer" title="Token board">
              <MonitorPlay size={18} /> <span>Token board</span>
            </a>
            <button onClick={logout} title="Sign out">
              <LogOut size={18} /> <span>Sign out</span>
            </button>
          </div>
        </aside>
      )}

      <div className="a-main">
        <header className={"a-top" + (scrolled ? " scrolled" : "")}>
          {phone && (
            <Link className="a-brand a-phoneOnly" href="/admin">
              {brand}
              <span>
                <b>{db.settings.name}</b>
                <small>{title}</small>
              </span>
            </Link>
          )}
          <div className="a-glance">
            <span>{clock}</span>
            <Link href="/admin/kitchen" aria-label="Open the kitchen">
              <i className="new">
                <b>{waiting}</b> new
              </i>
              <i className="cooking">
                <b>{count("Preparing")}</b> cooking
              </i>
              <i className="ready">
                <b>{count("Ready")}</b> ready
              </i>
            </Link>
          </div>
          <StallSwitch ctx={ctx} />
          {current !== "billing" && (
            <Link className="btn a-newBill" href="/admin/billing">
              <Plus size={18} /> New bill
            </Link>
          )}
        </header>

        <main className="a-work" ref={work}>
          {db.settings.paused && !db.closed && (
            <div className="a-banner" role="status">
              <span>
                <b>Phone orders are paused.</b> You can still bill people at
                the counter.
              </span>
              <button
                className="btn small"
                disabled={ctx.busy}
                onClick={() =>
                  ctx.run(
                    {
                      action: "pause",
                      paused: false,
                      note: db.settings.pauseNote || "",
                    },
                    "Phone ordering is on",
                  )
                }
              >
                <Play size={15} /> Resume
              </button>
            </div>
          )}
          <div className="a-page" key={current}>
            <Page ctx={ctx} />
          </div>
        </main>
      </div>

      <nav className="a-tabs" aria-label="Main sections">
        {bottom.map((key) => {
          const [href, label, Icon] = pages[key];
          return (
            <Link
              key={key}
              href={href}
              className={current === key ? "on" : ""}
              aria-current={current === key ? "page" : undefined}
            >
              <span>
                <Icon size={22} />
                {key === "kitchen" && waiting > 0 && (
                  <b key={waiting}>{waiting}</b>
                )}
              </span>
              {label}
            </Link>
          );
        })}
        <button
          className={more.includes(current) ? "on" : ""}
          aria-haspopup="dialog"
          onClick={() => setMenu(true)}
        >
          <span>
            <Ellipsis size={22} />
          </span>
          More
        </button>
      </nav>

      {menu && (
        <Modal title="More" kind="sheet" close={() => setMenu(false)}>
          <div className="a-moreGrid">
            {more.map((key) => {
              const [href, label, Icon] = pages[key];
              return (
                <Link
                  key={key}
                  href={href}
                  className={current === key ? "on" : ""}
                  onClick={() => setMenu(false)}
                >
                  <Icon size={24} />
                  <b>{label}</b>
                  <small>{moreHint[key]}</small>
                </Link>
              );
            })}
          </div>
          <div className="a-moreLinks">
            <a href="/" target="_blank" rel="noreferrer">
              <Store size={19} /> Customer site <ChevronRight size={18} />
            </a>
            <a href="/board" target="_blank" rel="noreferrer">
              <MonitorPlay size={19} /> Token board <ChevronRight size={18} />
            </a>
            <button
              onClick={() => {
                setMenu(false);
                logout();
              }}
            >
              <LogOut size={19} /> Sign out <ChevronRight size={18} />
            </button>
          </div>
        </Modal>
      )}

      {arrived && current !== "kitchen" && (
        <div className="a-arrived" role="alert">
          <span>
            <BellRing size={22} />
          </span>
          <Link href="/admin/kitchen" onClick={() => setArrived(null)}>
            <b>New phone order {tokenText(arrived.token)}</b>
            <small>
              {money(arrived.amount)} ·{" "}
              {arrived.type === "take" ? "Takeaway" : "Eat here"} · Tap to see
              it
            </small>
          </Link>
          <button
            className="iconBtn"
            aria-label="Dismiss"
            onClick={() => setArrived(null)}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
