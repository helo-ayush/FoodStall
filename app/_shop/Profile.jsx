// Everything about the customer on one page: where to go next, the rewards
// card and the WhatsApp number. Nothing else is kept.
import Link from "next/link";
import {
  LogOut,
  MessageCircle,
  Flame,
  CalendarDays,
  Wallet,
  Gift,
  Check,
  UserRound,
  Ticket,
  CalendarCheck,
  MonitorPlay,
  Store,
  ChevronRight,
} from "lucide-react";
import { Toggle } from "../_ui/kit";
import { money } from "../../lib/model.mjs";

// The places a customer might want from here.
function Shortcuts({ db }) {
  const live = db.me
    ? db.orders.filter(
        (o) =>
          !["Completed", "Cancelled"].includes(o.status) && o.date === db.date,
      ).length
    : 0;
  const links = [
    [
      "/orders",
      "My orders",
      live ? live + " in the kitchen" : "Track and order again",
      Ticket,
    ],
    ["/memberships", "Meal pass", "Pay once, eat daily", CalendarCheck],
    ["/board", "Token screen", "See what is ready", MonitorPlay],
    ["/admin", "Owner login", "For stall staff", Store],
  ];
  return (
    <nav className="shortcuts" aria-label="Go to">
      {links.map(([href, title, hint, Icon]) => (
        <Link key={href} href={href}>
          <i>
            <Icon size={20} />
          </i>
          <span>
            <b>{title}</b>
            <small>{hint}</small>
          </span>
          <ChevronRight size={17} />
        </Link>
      ))}
    </nav>
  );
}

export default function Profile({ ctx }) {
  const { db, signIn, editContact, logout, run, busy } = ctx,
    me = db.me;
  if (!me)
    return (
      <div className="wrap narrow">
        <div className="empty">
          <span>
            <UserRound size={40} />
          </span>
          <h3>Sign in for rewards</h3>
          <p>Visit often and get money off every order.</p>
          <button className="btn" onClick={() => signIn()}>
            Sign in
          </button>
        </div>
        <Shortcuts db={db} />
      </div>
    );
  const next = db.rules[me.level];
  const toward = next
    ? Math.min(
        1,
        Math.max(
          me.best / next.streak,
          me.days / next.days,
          me.spend / next.spend,
        ),
      )
    : 1;
  const stamps = me.days ? ((me.days - 1) % 10) + 1 : 0;
  return (
    <div className="wrap narrow">
      <section className="rewards" data-reveal>
        <header>
          <span className="bigAvatar">{me.name[0]}</span>
          <div>
            <h1>Hi, {me.name.split(" ")[0]}</h1>
            <p>
              {me.level ? "Level " + me.level + " member" : "New member"}
              {me.discount > 0 && " · " + me.discount + "% off every order"}
            </p>
          </div>
        </header>
        <ul>
          <li>
            <CalendarDays size={18} />
            <b>{me.days}</b> visit days
          </li>
          <li>
            <Flame size={18} />
            <b>{me.streak}</b> day streak
          </li>
          <li>
            <Wallet size={18} />
            <b>{money(me.spend)}</b> spent
          </li>
        </ul>
        {next && (
          <div className="level">
            <div>
              <Gift size={16} /> Level {me.level + 1}: {next.discount}% off
              <b>{Math.round(toward * 100)}%</b>
            </div>
            <span style={{ "--to": toward }} />
            <small>
              Reach any one: a {next.streak}-day streak, {next.days} visit days
              or {money(next.spend)} spent.
            </small>
          </div>
        )}
      </section>

      <Shortcuts db={db} />

      <section className="panelCard" data-reveal>
        <h3>Your visit card</h3>
        <ol className="stamps">
          {Array.from({ length: 10 }, (_, i) => (
            <li key={i} className={i < stamps ? "got" : ""}>
              {i < stamps ? <Check size={18} strokeWidth={3} /> : i + 1}
            </li>
          ))}
        </ol>
      </section>

      <section className="panelCard" data-reveal>
        <h3>
          <MessageCircle size={19} /> WhatsApp
        </h3>
        <p>{me.phone ? "+91 " + me.phone : "No number saved."}</p>
        {me.phone && (
          <Toggle
            label="Send me offers"
            hint="Also tells you when your order is ready."
            checked={me.optIn}
            disabled={busy}
            onChange={(optIn) =>
              run({ action: "profile", phone: me.phone, optIn }, "Saved")
            }
          />
        )}
        <button className="btn small ghost" onClick={editContact}>
          {me.phone ? "Change number" : "Add my number"}
        </button>
      </section>

      <section className="panelCard" data-reveal>
        <h3>Account</h3>
        <p>
          {me.name}
          <br />
          {me.email}
        </p>
        <button className="btn small ghost" onClick={logout}>
          <LogOut size={15} /> Sign out
        </button>
      </section>
    </div>
  );
}
