// Small pieces shared by the owner's screens: headings, cards, numbers,
// charts, and the little bits of motion that make the counter feel alive.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Coffee,
  Popcorn,
  Sandwich,
  Soup,
  CookingPot,
  Hamburger,
  CupSoda,
  CakeSlice,
  UtensilsCrossed,
  TriangleAlert,
} from "lucide-react";
import { Modal } from "../_ui/kit";
import { money } from "../../lib/model.mjs";

export const sum = (list, key) => list.reduce((s, x) => s + (x[key] || 0), 0);

// The category icons the stall can pick, drawn in the same line style as the
// rest of the counter.
export const categoryIcons = {
  chai: [Coffee, "Tea"],
  samosa: [Popcorn, "Snack"],
  roll: [Sandwich, "Roll"],
  bowl: [Soup, "Bowl"],
  noodles: [CookingPot, "Noodles"],
  burger: [Hamburger, "Burger"],
  glass: [CupSoda, "Drink"],
  sweet: [CakeSlice, "Sweet"],
};
export function CategoryIcon({ name, size = 18 }) {
  const Icon = categoryIcons[name]?.[0] || UtensilsCrossed;
  return <Icon size={size} aria-hidden="true" />;
}

// Closing an editor that holds unsaved typing asks first. Gives back the close
// to hand to the dialog, and the question to draw inside it.
export function useUnsaved(value, close) {
  const now = JSON.stringify(value);
  const start = useRef(now);
  const [leaving, setLeaving] = useState(false);
  const leave = () => (now !== start.current ? setLeaving(true) : close());
  const question = leaving && (
    <Confirm
      title="Leave without saving?"
      yes="Discard changes"
      no="Keep editing"
      close={() => setLeaving(false)}
      onYes={close}
    >
      <p>What you changed here will be lost.</p>
    </Confirm>
  );
  return [leave, question];
}

// Lets one screen ask another to open in a particular way.
export const intent = { sellPass: false };

export const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const sync = () => setMatch(list.matches);
    sync();
    list.addEventListener("change", sync);
    return () => list.removeEventListener("change", sync);
  }, [query]);
  return match;
}

/* ---------- Motion ---------- */
// Anything marked data-reveal rises into place the first time it is seen:
// one after another on load, then as the page is scrolled.
export function useReveal(ref, key) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const watcher = new IntersectionObserver((entries) => {
      let n = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.style.setProperty("--d", Math.min(n++, 9) * 55 + "ms");
        entry.target.setAttribute("data-shown", "");
        watcher.unobserve(entry.target);
      }
    });
    const scan = () =>
      root
        .querySelectorAll("[data-reveal]:not([data-shown])")
        .forEach((el) => watcher.observe(el));
    scan();
    const added = new MutationObserver(scan);
    added.observe(root, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
      added.disconnect();
    };
  }, [key]);
}

// Where an element sits on the page, ignoring any animation it is in the middle
// of. getBoundingClientRect would include that, and send a card flying off.
function place(el) {
  let x = 0,
    y = 0;
  for (; el; el = el.offsetParent) {
    x += el.offsetLeft;
    y += el.offsetTop;
  }
  return { x, y };
}

// Cards marked data-flip glide from where they were to where they now are, so
// an order can be seen moving from one column to the next.
export function useFlip() {
  const ref = useRef(null),
    seen = useRef(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const still = reducedMotion(),
      next = new Map();
    for (const el of root.querySelectorAll("[data-flip]")) {
      const box = place(el),
        id = el.dataset.flip,
        old = seen.current?.get(id);
      next.set(id, box);
      if (still || !el.animate) continue;
      if (old) {
        const dx = old.x - box.x,
          dy = old.y - box.y;
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) continue;
        el.animate(
          [
            { transform: `translate(${dx}px, ${dy}px)`, zIndex: 5 },
            { transform: "translate(0, 0)", zIndex: 5 },
          ],
          { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      } else {
        el.animate(
          [
            { opacity: 0, transform: "translateY(18px) scale(0.95)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: 420,
            delay: seen.current ? 0 : Math.min(next.size - 1, 8) * 50,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "backwards",
          },
        );
      }
    }
    seen.current = next;
  });
  return ref;
}

// Numbers roll up to their value instead of just appearing.
export function CountUp({ value, format = (n) => n }) {
  const [shown, setShown] = useState(0),
    from = useRef(0);
  useEffect(() => {
    if (reducedMotion()) {
      from.current = value;
      return setShown(value);
    }
    const start = from.current;
    let frame, began;
    const tick = (at) => {
      began ??= at;
      const p = Math.min(1, (at - began) / 750);
      from.current = start + (value - start) * (1 - (1 - p) ** 3);
      setShown(p === 1 ? value : Math.round(from.current));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return format(shown);
}

/* ---------- Layout ---------- */
export function PageHead({ title, hint, children }) {
  return (
    <header className="a-head">
      <div>
        <h1>{title}</h1>
        {hint && <p>{hint}</p>}
      </div>
      {children && <div className="a-headActions">{children}</div>}
    </header>
  );
}

export function Card({
  title,
  hint,
  icon: Icon,
  action,
  children,
  className = "",
  still = false,
  ...rest
}) {
  return (
    <section
      className={"a-card " + className}
      data-reveal={still ? undefined : ""}
      {...rest}
    >
      {(title || action) && (
        <header className="a-cardHead">
          {Icon && (
            <span className="a-cardIcon">
              <Icon size={18} />
            </span>
          )}
          <div>
            <h2>{title}</h2>
            {hint && <small>{hint}</small>}
          </div>
          {action && <div className="a-cardAction">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, format, sub, tone = "", icon: Icon }) {
  return (
    <div className={"a-stat " + tone} data-reveal="">
      {Icon && (
        <span className="a-statIcon">
          <Icon size={20} />
        </span>
      )}
      <span className="a-statLabel">{label}</span>
      <b>
        <CountUp value={value} format={format} />
      </b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

// A segmented switch whose highlight slides to the chosen side.
export function Seg({ value, onChange, items, label, className = "" }) {
  const ref = useRef(null),
    [thumb, setThumb] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => {
      const on = el.querySelector('[aria-pressed="true"]');
      setThumb(on ? { x: on.offsetLeft, w: on.offsetWidth } : null);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    el.querySelectorAll("button").forEach((b) => sizes.observe(b));
    return () => sizes.disconnect();
  }, [value, items.length]);
  return (
    <div
      className={"seg a-seg " + className}
      role="group"
      aria-label={label}
      ref={ref}
    >
      {thumb && (
        <i
          className="a-thumb"
          aria-hidden="true"
          style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }}
        />
      )}
      {items.map(([key, text]) => (
        <button
          type="button"
          key={key}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Confirm({
  title,
  children,
  yes,
  no = "Keep it",
  onYes,
  close,
  busy,
}) {
  return (
    <Modal title={title} close={close} className="a-confirm">
      <div className="a-confirmBody">
        <span className="a-confirmIcon">
          <TriangleAlert size={26} />
        </span>
        {children}
      </div>
      <div className="a-pairButtons">
        <button className="btn ghost" onClick={close}>
          {no}
        </button>
        <button className="btn danger" disabled={busy} onClick={onYes}>
          {yes}
        </button>
      </div>
    </Modal>
  );
}

export function Blank({ icon: Icon = UtensilsCrossed, title, children }) {
  return (
    <div className="a-blank">
      <span>
        <Icon size={34} strokeWidth={1.8} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Photo({ src, className = "", icon: Icon = UtensilsCrossed }) {
  return (
    <span className={"a-photo " + className}>
      {src ? (
        <img src={src} alt="" loading="lazy" draggable="false" />
      ) : (
        <Icon size={28} strokeWidth={1.7} />
      )}
    </span>
  );
}

export function Avatar({ name = "?", size = 40 }) {
  const letters = name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const tone = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 5;
  return (
    <span
      className={"a-avatar t" + tone}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {letters}
    </span>
  );
}

/* ---------- Charts ---------- */
// A round number at or above the biggest bar, so the gridlines read cleanly.
function ceiling(value) {
  if (value <= 0) return 100;
  const unit = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 4, 5, 10].find((m) => m * unit >= value) * unit;
}
const short = (n) =>
  n >= 100000
    ? "₹" + +(n / 100000).toFixed(1) + "L"
    : n >= 1000
      ? "₹" + +(n / 1000).toFixed(1) + "k"
      : "₹" + n;

// One series of bars in one colour. The tallest is labelled; every bar tells
// its value on hover, tap or keyboard focus.
export function Bars({ data, label, mark }) {
  const top = ceiling(Math.max(0, ...data.map((d) => d.value)));
  const best = data.reduce((a, b) => (b.value > a.value ? b : a), data[0]);
  return (
    <figure className={"a-chart" + (data.length > 9 ? " dense" : "")}>
      <div className="a-plot" role="group" aria-label={label}>
        <div className="a-grid" aria-hidden="true">
          {[1, 0.5, 0].map((f) => (
            <span key={f} style={{ bottom: f * 100 + "%" }}>
              <em>{short(top * f)}</em>
            </span>
          ))}
        </div>
        <div className="a-cols">
          {data.map((d, i) => (
            <button
              type="button"
              className={"a-col" + (d.label === mark ? " now" : "")}
              key={d.label}
              style={{ "--h": d.value / top, "--i": i }}
              aria-label={(d.tip || d.label) + ": " + money(d.value)}
            >
              <i />
              {d === best && d.value > 0 && (
                <em className="a-peak">{money(d.value)}</em>
              )}
              <span className="a-tip">
                <b>{money(d.value)}</b>
                <small>{d.tip || d.label}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="a-axis" aria-hidden="true">
        {data.map((d) => (
          <span key={d.label} className={d.label === mark ? "now" : ""}>
            {d.label}
          </span>
        ))}
      </div>
      <details>
        <summary>Show as a table</summary>
        <table>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <th>{d.tip || d.label}</th>
                <td>{money(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function RankBars({ rows, empty = "Nothing yet", ranked = false }) {
  if (!rows.length) return <p className="a-quiet">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="a-rank">
      {rows.map((r, i) => (
        <li key={r.label}>
          {ranked && <b className="a-nth">{i + 1}</b>}
          {r.image !== undefined && <Photo src={r.image} />}
          {r.icon && (
            <span className="a-rankIcon">
              <r.icon size={17} />
            </span>
          )}
          <div>
            <p>
              <span>{r.label}</span>
              <strong>{r.text ?? money(r.value)}</strong>
            </p>
            <i>
              <b style={{ width: (r.value / max) * 100 + "%", "--i": i }} />
            </i>
          </div>
        </li>
      ))}
    </ul>
  );
}
