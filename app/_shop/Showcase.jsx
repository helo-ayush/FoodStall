// The opening stage: one dish at a time, spun in on its own colour.
import { useEffect, useRef, useState } from "react";
import { Plus, ArrowDown, Flame, Leaf } from "lucide-react";
import { useScrollVar, calm } from "./motion";
import { money, hour12 } from "../../lib/model.mjs";
import { price, groupsFor } from "../../lib/pricing.mjs";

// Soft washes of cream, one for each dish on show.
const colours = [
  ["#fbf1dc", "#f2dcb0"],
  ["#f6f1da", "#dde3bd"],
  ["#fbefe2", "#efd0b9"],
  ["#fbf0e4", "#ecd8c3"],
  ["#fcf0d2", "#f0d495"],
];
// Two dishes have cut-out pictures, which sit on the stage without a frame.
const cutouts = { "/food/0.webp": "/bowl.webp", "/food/9.webp": "/mango.webp" };
const svg = (p) => /\.svg$/.test(p.image || "");

export function pickShow(products) {
  const usable = products.filter((p) => p.image && !p.soldOut && !svg(p));
  // What the owner features comes first; a cut-out picture only breaks the tie.
  const rank = (p) =>
    (p.featured ? 4 + (cutouts[p.image] ? 2 : 0) : 0) + (p.best ? 1 : 0);
  return (usable.length ? usable : products.filter((p) => p.image))
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 5);
}

const SECONDS = 5;

export default function Showcase({ db, add, view, goToMenu }) {
  const show = pickShow(db.products);
  const [at, setAt] = useState(0),
    [held, setHeld] = useState(false),
    [seen, setSeen] = useState(true);
  const ref = useRef();
  useScrollVar(ref);
  const i = show.length ? at % show.length : 0;
  const dish = show[i];

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const watcher = new IntersectionObserver(([e]) =>
      setSeen(e.isIntersecting),
    );
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  const moving = !held && seen && show.length > 1 && !calm();
  useEffect(() => {
    if (!moving) return;
    const id = setTimeout(() => setAt(i + 1), SECONDS * 1000);
    return () => clearTimeout(id);
  }, [moving, i]);

  const state = db.state;
  const [from, to] = colours[i % colours.length];
  const picture = (p) => cutouts[p.image] || p.image;

  return (
    <section
      className="stage"
      ref={ref}
      style={{ "--from": from, "--to": to }}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {dish && (
        <span className="stageWord" aria-hidden="true" key={dish.id}>
          {dish.name.split(" ").pop()}
        </span>
      )}
      <div className="stageInner">
        <div className="stageCopy">
          <span className={"openNow " + (state.open ? "open" : "shut")}>
            <i />
            {state.open
              ? (state.allDay
                  ? "Open now"
                  : "Open till " + hour12(state.closes)) +
                " · " +
                (db.queue.waiting
                  ? "about " + db.queue.minutes + " min wait"
                  : "no queue")
              : state.reason === "paused"
                ? "Phone orders paused"
                : "Closed right now"}
          </span>
          <h1>
            <span>
              <b>Hot.</b> <b>Fresh.</b>
            </span>
            <span>
              <b>Made</b> <b>your</b> <b>way.</b>
            </span>
          </h1>
          {dish && (
            <div className="stageDish" key={dish.id} aria-live="polite">
              <h2>{dish.name}</h2>
              <p>{dish.description}</p>
              <div>
                <span className="stagePrice">
                  {money(price(dish))}
                  {dish.offer > 0 && <del>{money(dish.price)}</del>}
                </span>
                <button
                  className="stageAdd"
                  disabled={dish.soldOut}
                  onClick={(e) => add(dish, e.currentTarget)}
                >
                  <Plus size={19} strokeWidth={3} />
                  {groupsFor(dish, db.groups).length ? "Add and customise" : "Add"}
                </button>
              </div>
            </div>
          )}
          <button className="stageAll" onClick={goToMenu}>
            See the full menu <ArrowDown size={16} />
          </button>
        </div>

        {dish && (
          <div className="stageArt">
            <span className="halo" aria-hidden="true" />
            <button
              className={"hero-plate" + (cutouts[dish.image] ? " cut" : "")}
              key={dish.id}
              aria-label={"See " + dish.name}
              onClick={() => view(dish)}
            >
              <img src={picture(dish)} alt="" draggable="false" />
            </button>
            {dish.best && (
              <span className="chip one">
                <Flame size={16} /> Bestseller
              </span>
            )}
            <span className="chip two">
              <Leaf size={16} /> 100% veg
            </span>
            <div className="stagePicks">
              {show.map((p, n) => (
                <button
                  key={p.id}
                  className={n === i ? "on" : ""}
                  aria-label={"Show " + p.name}
                  aria-pressed={n === i}
                  onClick={() => setAt(n)}
                >
                  <img src={picture(p)} alt="" />
                  {n === i && (
                    <svg viewBox="0 0 44 44" aria-hidden="true">
                      <circle
                        cx="22"
                        cy="22"
                        r="20.500"
                        className={moving ? "run" : ""}
                        style={{ animationDuration: SECONDS + "s" }}
                      />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
