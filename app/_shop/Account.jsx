// Sign-in, the WhatsApp number step, the dummy payment sheet and the staff door.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  CreditCard,
  Smartphone,
  ShieldCheck,
  MessageCircle,
} from "lucide-react";
import { Modal, Field, Qr, request } from "../_ui/kit";
import { LogoMark } from "../_ui/icons";
import { money } from "../../lib/model.mjs";

const demoAccounts = [
  { name: "Aarav Kumar", email: "aarav@example.com" },
  { name: "Priya Nair", email: "priya@example.com" },
];

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M46 24.5c0-1.6-.1-2.8-.4-4H24v7.5h12.7c-.3 2-1.6 5-4.7 7l7.2 5.6c4.3-4 6.8-9.8 6.8-16.1Z" />
      <path fill="#34A853" d="M24 47c6.2 0 11.4-2 15.2-6.4L32 35c-1.9 1.3-4.5 2.3-8 2.3-6.1 0-11.3-4-13.1-9.6l-7.4 5.7C7.3 41.9 15 47 24 47Z" />
      <path fill="#FBBC05" d="M10.9 27.7a14 14 0 0 1 0-8.9l-7.4-5.7a23 23 0 0 0 0 20.3l7.4-5.7Z" />
      <path fill="#EA4335" d="M24 9.7c4.3 0 7.2 1.900 8.9 3.4l6.500-6.3C35.400 3.1 30.200 1 24 1 15 1 7.3 6.1 3.500 13.100l7.400 5.700C12.700 13.300 17.900 9.700 24 9.700Z" />
    </svg>
  );
}

export function SignIn({ ctx, close, done }) {
  const { db, run, notify, busy } = ctx;
  const [step, setStep] = useState("start"),
    [name, setName] = useState(""),
    [email, setEmail] = useState("");
  const button = useRef();
  const login = async (extra) => {
    const result = await run({ action: "login", ...extra });
    if (result) done(result.onboarded);
  };
  useEffect(() => {
    if (db.demo) return;
    let active = true;
    const init = () => {
      if (!active) return;
      window.google.accounts.id.initialize({
        client_id: db.clientId,
        callback: (r) => login({ credential: r.credential }),
      });
      window.google.accounts.id.renderButton(button.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
      });
    };
    if (window.google) init();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = init;
      s.onerror = () => notify("Google sign-in could not load.");
      document.head.appendChild(s);
    }
    return () => {
      active = false;
    };
  }, []);

  return (
    <Modal title="Sign in to order" eyebrow="Takes one tap" close={close}>
      {!db.demo ? (
        <div className="stack center">
          <p>We only use your name and email, to give you a token.</p>
          <div ref={button} />
        </div>
      ) : step === "start" ? (
        <div className="stack">
          <p>We only use your name and email, to give you a token.</p>
          <button className="googleBtn" onClick={() => setStep("pick")}>
            <GoogleG />
            Continue with Google
          </button>
          <small className="demoNote">
            Demo sign-in. Nothing is sent to Google.
          </small>
        </div>
      ) : step === "pick" ? (
        <div className="stack">
          <p>Choose a demo account</p>
          <div className="accounts">
            {demoAccounts.map((a) => (
              <button key={a.email} disabled={busy} onClick={() => login({ account: a })}>
                <i>{a.name[0]}</i>
                <span>
                  <b>{a.name}</b>
                  <small>{a.email}</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
            <button onClick={() => setStep("new")}>
              <i>+</i>
              <span>
                <b>Use another account</b>
                <small>Try it with your own name</small>
              </span>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            login({ account: { name, email } });
          }}
        >
          <Field label="Your name">
            <input
              required
              maxLength={60}
              value={name}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Email">
            <input
              required
              type="email"
              maxLength={80}
              value={email}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <button className="btn wide" disabled={busy}>
            Sign in
          </button>
        </form>
      )}
    </Modal>
  );
}

export function Contact({ ctx, done }) {
  const { db, run, busy } = ctx,
    me = db.me;
  const [phone, setPhone] = useState(me.phone || "");
  const valid = /^[6-9]\d{9}$/.test(phone);
  async function save(number, optIn) {
    if (await run({ action: "profile", phone: number, optIn })) done();
  }
  return (
    <Modal
      title="Offers on WhatsApp?"
      eyebrow="Optional, no spam"
      close={() => (me.onboarded ? done() : save("", false))}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save(phone, true);
        }}
      >
        <p>
          Share your number and we’ll message you the stall’s deals, and tell you
          when your food is ready. You can stop any time from your profile.
        </p>
        <Field
          label="WhatsApp number"
          hint={phone && !valid ? "Enter a 10-digit Indian mobile number." : ""}
        >
          <div className="prefixed">
            <span>+91</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              placeholder="98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
            />
          </div>
        </Field>
        <button className="btn wide whatsapp" disabled={busy || !valid}>
          <MessageCircle size={18} />
          Yes, send me offers
        </button>
        <button
          type="button"
          className="btn text"
          disabled={busy}
          onClick={() => save("", false)}
        >
          {me.phone ? "Remove my number" : "No thanks, skip"}
        </button>
      </form>
    </Modal>
  );
}

export function DemoPay({ db, order, done }) {
  const [tab, setTab] = useState("upi"),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const amount = order.amount / 100;
  async function pay() {
    setWorking(true);
    setError("");
    try {
      const proof = await request({
        action: "simulate",
        razorpay_order_id: order.id,
      });
      setTimeout(() => done(proof), 700);
    } catch (e) {
      setError(e.message);
      setWorking(false);
    }
  }
  return (
    <Modal
      title={"Pay " + money(amount)}
      eyebrow={db.settings.name}
      close={() => !working && done(null)}
      className="gateway"
    >
      <div className="demoBanner">
        <ShieldCheck size={16} />
        Demo payment. No money moves.
      </div>
      <div className="seg" role="group" aria-label="Payment type">
        <button aria-pressed={tab === "upi"} onClick={() => setTab("upi")}>
          <Smartphone size={16} /> UPI
        </button>
        <button aria-pressed={tab === "card"} onClick={() => setTab("card")}>
          <CreditCard size={16} /> Card
        </button>
      </div>
      {tab === "upi" ? (
        <div className="stack center">
          <Qr text={"demo-payment:" + order.id} size={150} label="Demo UPI code" />
          <small>A live stall shows the Razorpay UPI screen here.</small>
        </div>
      ) : (
        <div className="demoCard">
          <span>TEST CARD</span>
          <b>4111 •••• •••• 1111</b>
          <span>12/30 · {db.me?.name}</span>
        </div>
      )}
      {error && <p className="errorText">{error}</p>}
      <button className="btn wide" disabled={working} onClick={pay}>
        {working ? "Confirming…" : "Pay " + money(amount)}
      </button>
      <button
        className="btn text"
        disabled={working}
        onClick={() => done(null)}
      >
        Cancel
      </button>
    </Modal>
  );
}

export function StaffDoor({ ctx }) {
  const { db, run, busy, signIn } = ctx;
  return (
    <main className="staffDoor">
      <section>
        <LogoMark size={74} />
        <span className="stamp">Staff only</span>
        <h1>Owner login</h1>
        <p>Kitchen queue, billing, menu, extras, offers and settings.</p>
        <button
          className="btn wide"
          disabled={busy}
          onClick={() =>
            db.demo ? run({ action: "login", role: "admin" }) : signIn()
          }
        >
          {db.demo ? "Open the counter (demo)" : "Sign in with Google"}
        </button>
        <Link className="btn text" href="/">
          Back to the menu
        </Link>
      </section>
    </main>
  );
}
