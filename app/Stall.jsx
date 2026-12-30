"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Shop from "./_shop/Shop";
import Board from "./_shop/Board";
import Admin from "./_admin/Admin";
import { SignIn, Contact, DemoPay, StaffDoor } from "./_shop/Account";
import { api, request, pendingKey } from "./_ui/kit";
import Splash from "./_shop/Splash";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () =>
      reject(
        Error("Unable to load sign-in or checkout. Check your connection."),
      );
    document.head.appendChild(s);
  });
}
async function readSession(staff, signal) {
  return api("/api/stall" + (staff ? "?admin=1" : ""), {
    cache: "no-store",
    signal,
  });
}
export default function Stall({ children }) {
  const path = usePathname();
  if (path === "/board") return <Board />;
  const staff = path === "/admin" || path.startsWith("/admin/");
  return (
    <>
      <Session key={staff ? "staff" : "customer"} staff={staff} path={path} />
      {children}
    </>
  );
}

function Session({ staff, path }) {
  const [db, setDb] = useState(null),
    [intro, setIntro] = useState(staff ? "" : "show"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [dialog, setDialog] = useState(""),
    [paying, setPaying] = useState(null),
    [msg, setMsg] = useState("");
  const attempt = useRef(null),
    timer = useRef(),
    lock = useRef(false),
    inFlight = useRef(null),
    toast = useRef(),
    after = useRef(null);

  const notify = useCallback((text) => {
    setMsg(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(""), 3800);
  }, []);
  // The first load of a visit shows the whole loading animation; reloads after
  // that only flash it.
  const born = useRef(Date.now()),
    firstVisit = useRef(null);
  const ready = !!db;
  useEffect(() => {
    if (!ready || staff) return;
    if (firstVisit.current === null) {
      firstVisit.current = !sessionStorage.getItem("dr.seen");
      sessionStorage.setItem("dr.seen", "1");
    }
    const least = firstVisit.current ? 1900 : 500;
    const wait = Math.max(0, least - (Date.now() - born.current));
    const lift = setTimeout(() => setIntro("lift"), wait);
    const gone = setTimeout(() => setIntro(""), wait + 900);
    return () => {
      clearTimeout(lift);
      clearTimeout(gone);
    };
  }, [ready, staff]);
  useEffect(() => {
    const el = toast.current;
    if (!el?.showPopover) return;
    // Re-open so it lands above any dialog opened since the last message.
    if (el.matches(":popover-open")) el.hidePopover();
    if (msg) el.showPopover();
  }, [msg]);

  const refresh = useCallback(
    async (force = false) => {
      if (inFlight.current && !force) return;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      try {
        const data = await readSession(staff, controller.signal);
        if (!controller.signal.aborted) {
          setDb(data);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [staff],
  );
  useEffect(() => {
    function sync() {
      if (!document.hidden && !lock.current) refresh();
    }
    refresh();
    const id = setInterval(sync, 6000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
      inFlight.current?.abort();
      inFlight.current = null;
      clearTimeout(timer.current);
    };
  }, [refresh]);

  // Collects the money for an order the server has opened.
  async function collect(result, key) {
    if (result.simulated) {
      const proof = await new Promise((resolve) =>
        setPaying({ order: result.order, resolve }),
      );
      setPaying(null);
      if (!proof) {
        localStorage.removeItem(key);
        throw Error("Payment cancelled. Your order is still in the cart.");
      }
      return proof;
    }
    if (!window.Razorpay)
      await loadScript("https://checkout.razorpay.com/v1/checkout.js");
    const open = [...document.querySelectorAll("dialog[open]")];
    open.forEach((d) => d.close());
    return new Promise((resolve, reject) =>
      new window.Razorpay({
        key: result.key,
        order_id: result.order.id,
        amount: result.order.amount,
        currency: "INR",
        name: db.settings.name,
        prefill: { email: db.me.email, contact: db.me.phone || undefined },
        theme: { color: "#8a4b27" },
        handler: resolve,
        modal: { ondismiss: () => reject(Error("Checkout closed.")) },
      }).open(),
    ).finally(() => open.forEach((d) => d.isConnected && d.showModal()));
  }

  async function run(data, message) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const buying = ["counter", "checkout"].includes(data.action);
      const key = pendingKey(db);
      if (buying) {
        if (
          data.action === "checkout" &&
          data.pay !== "counter" &&
          key &&
          localStorage.getItem(key)
        )
          throw Error("Check your previous payment first.");
        const fingerprint = JSON.stringify([db.me?.id, data]);
        if (attempt.current?.fingerprint !== fingerprint)
          attempt.current = { fingerprint, id: crypto.randomUUID() };
        data = { ...data, attempt: attempt.current.id };
      }
      let result = await request(data);
      const orderId = result.order?.id || data.razorpay_order_id;
      if (result.order) {
        localStorage.setItem(key, result.order.id);
        const proof = await collect(result, key);
        result = await request({
          ...proof,
          action: "verify",
          razorpay_order_id: orderId,
        });
      }
      if (result.receipt) {
        attempt.current = null;
        if (key && localStorage.getItem(key) === orderId)
          localStorage.removeItem(key);
      }
      if (result.state === "unpaid" && key) localStorage.removeItem(key);
      await refresh(true);
      if (message) notify(message);
      return result;
    } catch (e) {
      notify(e.message);
      await refresh(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const splash = (
    <Splash
      lift={intro === "lift"}
      name={db?.settings.name}
      error={db ? "" : error}
      retry={() => refresh(true)}
    />
  );
  if (!db) return splash;

  const ctx = {
    db,
    path,
    busy,
    run,
    notify,
    refresh,
    signIn: (then) => {
      after.current = then || null;
      setDialog("signin");
    },
    editContact: () => setDialog("contact"),
    logout: async () => {
      await run({ action: "logout" });
      setDialog("");
    },
  };
  const finish = () => {
    setDialog("");
    const next = after.current;
    after.current = null;
    next?.();
  };

  return (
    <>
      {intro && splash}
      {error && <div className="offline">Connection lost. Retrying…</div>}
      {staff ? (
        db.me?.admin ? (
          <Admin ctx={ctx} />
        ) : (
          <StaffDoor ctx={ctx} />
        )
      ) : (
        <Shop ctx={ctx} />
      )}
      {dialog === "signin" && (
        <SignIn
          ctx={ctx}
          close={() => setDialog("")}
          done={(onboarded) => (onboarded ? finish() : setDialog("contact"))}
        />
      )}
      {dialog === "contact" && db.me && !staff && (
        <Contact ctx={ctx} done={finish} />
      )}
      {paying && (
        <DemoPay db={db} order={paying.order} done={paying.resolve} />
      )}
      <div className="toast" role="status" popover="manual" ref={toast}>
        {msg}
      </div>
    </>
  );
}
