import { useEffect, useRef, useState } from "react";
import { X, Plus, Minus, ImageUp, Search } from "lucide-react";
import { money, pretty, time, tokenText } from "../../lib/model.mjs";
import { qrPath } from "../../lib/qr.mjs";
import { Doodle, LogoMark } from "./icons";

// Every call to the stall goes through here, so a dead connection reads as
// plain words instead of the browser's "Failed to fetch".
export async function api(url, options) {
  let res, result;
  try {
    res = await fetch(url, options);
    result = await res.json();
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw Error("Can’t reach the stall. Check your connection and try again.");
  }
  if (!res.ok) throw Object.assign(Error(result.error), { status: res.status });
  return result;
}

export async function request(data) {
  const file = data instanceof Blob;
  const endpoint = location.pathname.startsWith("/admin")
    ? "/api/stall?admin=1"
    : "/api/stall";
  return api(endpoint, {
    method: "POST",
    headers: { "Content-Type": file ? data.type : "application/json" },
    body: file ? data : JSON.stringify(data),
  });
}

// Where an unfinished online payment is remembered until it is checked.
export const pendingKey = (db) =>
  db?.me && !db.me.admin ? "daily.pending." + db.me.id : null;

// Open dialogs, newest last, so Escape closes only the one on top.
const openModals = [];

export function Modal({
  title,
  eyebrow,
  close,
  children,
  footer,
  kind = "center",
  className = "",
  bare = false,
}) {
  const ref = useRef(),
    latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    openModals.push(el);
    document.body.classList.add("locked");
    // Handled here, not left to the browser: Edge and Chrome stop asking a
    // dialog after a second Escape and simply shut it, losing a typed form.
    const escape = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (openModals.at(-1) !== el || !el.open) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      openModals.splice(openModals.indexOf(el), 1);
      el.close();
      if (!document.querySelector("dialog[open]"))
        document.body.classList.remove("locked");
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={"modal " + kind + " " + className}
      onCancel={(e) => {
        // Escape should close only the dialog on top.
        e.preventDefault();
        e.stopPropagation();
        if (e.target === ref.current) close();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modalFrame">
        {!bare && (
          <header className="modalHead">
            <div>
              {eyebrow && <span className="hand">{eyebrow}</span>}
              <h2>{title}</h2>
            </div>
            <button className="iconBtn" aria-label="Close" onClick={close}>
              <X size={20} />
            </button>
          </header>
        )}
        <div className="modalBody">{children}</div>
        {footer && <footer className="modalFoot">{footer}</footer>}
      </div>
    </dialog>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className="switch">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={!!checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <i aria-hidden="true" />
    </label>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  label = "quantity",
  small = false,
}) {
  return (
    <div className={"stepper" + (small ? " small" : "")}>
      <button
        type="button"
        aria-label={"Less " + label}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus size={small ? 14 : 16} />
      </button>
      <b key={value} aria-live="polite">
        {value}
      </b>
      <button
        type="button"
        aria-label={"More " + label}
        disabled={value >= max}
        onClick={(e) => onChange(value + 1, e.currentTarget)}
      >
        <Plus size={small ? 14 : 16} />
      </button>
    </div>
  );
}

// Every dish sits on a little steel plate, photo or not.
export function Plate({ src, alt = "", icon = "bowl", className = "" }) {
  return (
    <span className={"plate " + className}>
      {src ? (
        <img src={src} alt={alt} loading="lazy" draggable="false" />
      ) : (
        <span className="plateBlank" role="img" aria-label={alt}>
          <Doodle name={icon} size={48} />
        </span>
      )}
    </span>
  );
}

export function Empty({ icon = "chai", title, children }) {
  return (
    <div className="empty">
      <span>
        <Doodle name={icon} size={44} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Field({ label, hint, children, className = "" }) {
  return (
    <label className={"field " + className}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <label className="searchBox">
      <Search size={18} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function Brand({ settings, onClick, href = "/", Link }) {
  return (
    <Link className="brand" href={href} onClick={onClick}>
      {settings.logo ? (
        <img src={settings.logo} alt="" />
      ) : (
        <LogoMark size={46} />
      )}
      <span>
        <b>{settings.name}</b>
        <small lang="hi">{settings.hindi}</small>
      </span>
    </Link>
  );
}

export function Qr({ text, size = 180, label = "QR code" }) {
  const { d, size: n } = qrPath(text);
  return (
    <svg
      className="qr"
      width={size}
      height={size}
      viewBox={"0 0 " + n + " " + n}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#1a1209" />
    </svg>
  );
}

export function Upload({ image, onChange, notify, onBusy, label = "photo" }) {
  const [loading, setLoading] = useState(false);
  return (
    <div className="upload">
      <label className="btn ghost">
        <ImageUp size={17} />
        {loading ? "Uploading…" : image ? "Replace " + label : "Add " + label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={loading}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 4000000)
              return notify("Choose an image under 4 MB.");
            try {
              setLoading(true);
              onBusy?.(true);
              onChange((await request(file)).url);
            } catch (error) {
              notify(error.message);
            } finally {
              setLoading(false);
              onBusy?.(false);
            }
          }}
        />
      </label>
      {image && (
        <button type="button" className="btn text" onClick={() => onChange("")}>
          Remove
        </button>
      )}
    </div>
  );
}

export const describe = (item) =>
  [...(item.options || []).map((o) => o.name), item.note && "“" + item.note + "”"]
    .filter(Boolean)
    .join(" · ");

/* ---------- Printing ---------- */
// Puts one thing on the paper: a receipt, a poster or the day's report.
export function printNode(node, paper = "receipt") {
  const holder = document.createElement("div");
  holder.id = "printArea";
  holder.className = paper;
  holder.append(node.cloneNode(true));
  document.body.append(holder);
  const done = () => {
    holder.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

export function Receipt({ order, settings, innerRef }) {
  return (
    <div className="receipt" ref={innerRef}>
      <b>{settings.name}</b>
      <span>{settings.location}</span>
      <hr />
      <strong>TOKEN {tokenText(order.token)}</strong>
      <span>
        {order.type === "take" ? "TAKEAWAY" : "EAT HERE"}
        {order.table ? " · TABLE " + order.table : ""}
      </span>
      <span>
        {pretty(order.date)} · {time(order.created)}
      </span>
      <hr />
      {order.items.map((i, n) => (
        <div key={n}>
          <p>
            <span>
              {i.qty} × {i.name}
            </span>
            <span>{money((i.unit ?? i.price) * i.qty)}</span>
          </p>
          {describe(i) && <small>{describe(i)}</small>}
        </div>
      ))}
      <hr />
      {order.loyalty?.amount > 0 && (
        <p>
          <span>Loyalty</span>
          <span>−{money(order.loyalty.amount)}</span>
        </p>
      )}
      {order.coupon && (
        <p>
          <span>{order.coupon.code}</span>
          <span>−{money(order.coupon.amount)}</span>
        </p>
      )}
      {order.packing + order.bagFee > 0 && (
        <p>
          <span>Packing</span>
          <span>{money(order.packing + order.bagFee)}</span>
        </p>
      )}
      <p className="grand">
        <span>TOTAL</span>
        <span>{money(order.amount)}</span>
      </p>
      <span>{order.paid ? "Paid · " + order.method : "Not paid yet"}</span>
      <hr />
      <span>{settings.receiptNote}</span>
    </div>
  );
}

export function downloadCsv(name, rows) {
  const cell = (v) => {
    let text = String(v ?? "");
    // Stops a spreadsheet treating a name or note as a formula.
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const blob = new Blob(
    ["﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function chime(notes = [660, 880]) {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    const ctx = (window.stallAudio ??= new Audio());
    ctx.resume();
    notes.forEach((frequency, i) => {
      const tone = ctx.createOscillator(),
        gain = ctx.createGain(),
        at = ctx.currentTime + i * 0.16;
      tone.type = "triangle";
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      tone.connect(gain).connect(ctx.destination);
      tone.start(at);
      tone.stop(at + 0.55);
    });
  } catch {
    // Sound is a nicety. Some browsers refuse it until the page is touched.
  }
}
