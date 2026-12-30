import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Flame,
  Sparkles,
  Copy,
  Check,
  Plus,
  Minus,
  ShoppingBag,
  Megaphone,
  SearchX,
} from "lucide-react";
import Showcase from "./Showcase";
import { calm } from "./motion";
import { money } from "../../lib/model.mjs";
import {
  price,
  groupsFor,
  offerText,
  packingText,
} from "../../lib/pricing.mjs";

const smooth = () => (calm() ? "auto" : "smooth");
const goTo = (id) =>
  document.getElementById(id)?.scrollIntoView({ behavior: smooth() });

// Drawings stand in where there is no photograph, so photographs lead.
const photoFirst = (p) => (/\.svg$/.test(p.image || "") ? 1 : 0);

// Cards lean towards the mouse.
const lean = {
  onPointerMove: (e) => {
    if (e.pointerType !== "mouse" || calm()) return;
    const el = e.currentTarget,
      box = el.getBoundingClientRect();
    el.style.setProperty(
      "--ry",
      (((e.clientX - box.left) / box.width - 0.5) * 9).toFixed(2) + "deg",
    );
    el.style.setProperty(
      "--rx",
      ((0.5 - (e.clientY - box.top) / box.height) * 7).toFixed(2) + "deg",
    );
  },
  onPointerLeave: (e) => {
    e.currentTarget.style.removeProperty("--rx");
    e.currentTarget.style.removeProperty("--ry");
  },
};

function Picture({ p }) {
  return p.image ? (
    <img src={p.image} alt="" draggable="false" loading="lazy" />
  ) : (
    <span className="noPicture">{p.name[0]}</span>
  );
}

function Heading({ kicker, children, aside }) {
  return (
    <header className="heading" data-reveal>
      <div>
        <span>{kicker}</span>
        <h2>{children}</h2>
      </div>
      {aside}
    </header>
  );
}

function Rail({ kicker, title, children }) {
  const rail = useRef();
  const [ends, setEnds] = useState([true, false]);
  const check = () => {
    const el = rail.current;
    if (!el) return;
    setEnds([
      el.scrollLeft < 8,
      el.scrollLeft + el.clientWidth > el.scrollWidth - 8,
    ]);
  };
  useEffect(() => {
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [children]);
  const move = (d) =>
    rail.current.scrollBy({
      left: d * rail.current.clientWidth * 0.8,
      behavior: smooth(),
    });
  return (
    <>
      <Heading
        kicker={kicker}
        aside={
          !(ends[0] && ends[1]) && (
            <div className="railNav">
              <button
                className="iconBtn"
                aria-label="Back"
                disabled={ends[0]}
                onClick={() => move(-1)}
              >
                <ChevronLeft size={20} />
              </button>
              <button
                className="iconBtn"
                aria-label="More"
                disabled={ends[1]}
                onClick={() => move(1)}
              >
                <ChevronRight size={20} />
              </button>
            </div>
          )
        }
      >
        {title}
      </Heading>
      <div className="swipe" ref={rail} onScroll={check}>
        {children}
      </div>
    </>
  );
}

function Offers({ offers, notify }) {
  const [copied, setCopied] = useState("");
  async function copy(code) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      notify("Code " + code + " copied. Apply it in your bag.");
    } catch {
      notify("Type " + code + " in your bag to use it.");
    }
  }
  return (
    <section className="block" id="offers">
      <Heading kicker="Save today">Offers for you</Heading>
      <div className="coupons">
        {offers.map((o, i) => (
          <article className={"coupon tone" + (i % 3)} key={o.id} data-reveal>
            <div className="couponBig" aria-hidden="true">
              <b>{o.kind === "percent" ? o.value + "%" : money(o.value)}</b>
              <span>off</span>
            </div>
            <div className="couponText">
              <h3>{o.title}</h3>
              <p>{offerText(o)}</p>
              <button onClick={() => copy(o.code)}>
                <b>{o.code}</b>
                {copied === o.code ? (
                  <>
                    <Check size={14} /> Copied
                  </>
                ) : (
                  <>
                    <Copy size={14} /> Copy
                  </>
                )}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function AddControl({ db, p, qty, add, less }) {
  const custom = groupsFor(p, db.groups).length > 0;
  if (p.soldOut) return <span className="addSold">Sold out</span>;
  return (
    <div className="add">
      {qty ? (
        <div className="addCount">
          <button aria-label={"Less " + p.name} onClick={() => less(p)}>
            <Minus size={16} strokeWidth={3} />
          </button>
          <b key={qty} aria-live="polite">
            {qty}
          </b>
          <button
            aria-label={"More " + p.name}
            disabled={p.left !== null && qty >= p.left}
            onClick={(e) => add(p, e.currentTarget)}
          >
            <Plus size={16} strokeWidth={3} />
          </button>
        </div>
      ) : (
        <button
          className="addBtn"
          aria-label={"Add " + p.name}
          onClick={(e) => add(p, e.currentTarget)}
        >
          ADD <Plus size={15} strokeWidth={3} />
        </button>
      )}
      {custom && <small>customisable</small>}
    </div>
  );
}

function Dish({ db, p, qty, add, less, view, mode, fav, toggleFav, big }) {
  const save = p.offer ? p.price - p.offer : 0;
  return (
    <article
      className={"dish" + (big ? " big" : "") + (p.soldOut ? " gone" : "")}
      data-reveal
      {...lean}
    >
      <div className="dishPhoto">
        <button
          className="dishOpen"
          aria-label={"See " + p.name}
          onClick={() => view(p)}
        >
          <Picture p={p} />
        </button>
        <div className="dishBadges">
          {p.best && (
            <span className="badge hot">
              <Flame size={12} /> Bestseller
            </span>
          )}
          {!!p.fresh && !p.best && (
            <span className="badge new">
              <Sparkles size={12} /> New
            </span>
          )}
          {save > 0 && <span className="badge save">{money(save)} OFF</span>}
        </div>
        <button
          className={"heart" + (fav ? " on" : "")}
          aria-pressed={fav}
          aria-label={"Save " + p.name}
          onClick={() => toggleFav(p.id)}
        >
          <Heart size={17} fill={fav ? "currentColor" : "none"} />
        </button>
        {p.soldOut && <span className="soldTag">Sold out today</span>}
      </div>
      <div className="dishInfo">
        <h3>
          <button onClick={() => view(p)}>{p.name}</button>
        </h3>
        {p.hindi && (
          <small className="hindi" lang="hi">
            {p.hindi}
          </small>
        )}
        <p>{p.description}</p>
        <div className="dishNotes">
          {p.left !== null && p.left > 0 && p.left <= 8 && (
            <span className="low">Only {p.left} left</span>
          )}
          {p.packing?.mode === "dinein" ? (
            <span>Eat here only</span>
          ) : (
            mode === "take" && (
              <span>
                <ShoppingBag size={12} /> {packingText(p, db.settings)}
              </span>
            )
          )}
        </div>
      </div>
      <div className="dishBuy">
        <span className="priceTag">
          {money(price(p))}
          {save > 0 && <del>{money(p.price)}</del>}
        </span>
        <AddControl {...{ db, p, qty, add, less }} />
      </div>
    </article>
  );
}

// Category chips drop out of the floating nav once you reach the menu.
function CategoryBar({ sections }) {
  const [current, setCurrent] = useState("");
  const [shown, setShown] = useState(false);
  const list = useRef();
  const ids = sections.map((s) => s.id).join();
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      let now = sections[0]?.id || "";
      for (const s of sections) {
        const el = document.getElementById("cat-" + s.id);
        if (el && el.getBoundingClientRect().top < 240) now = s.id;
      }
      setCurrent(now);
      const menu = document.getElementById("menu")?.getBoundingClientRect();
      setShown(!!menu && menu.top < 130 && menu.bottom > 320);
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    window.addEventListener("scroll", queue, { passive: true });
    look();
    return () => {
      window.removeEventListener("scroll", queue);
      cancelAnimationFrame(frame);
    };
  }, [ids]);
  useEffect(() => {
    const box = list.current;
    const place = () => {
      const chip = box?.querySelector('[data-id="' + current + '"]');
      if (!chip) return;
      box.style.setProperty("--x", chip.offsetLeft + "px");
      box.style.setProperty("--w", chip.offsetWidth + "px");
      return chip;
    };
    const chip = place();
    if (chip)
      box.scrollTo({
        left: chip.offsetLeft - box.clientWidth / 2 + chip.offsetWidth / 2,
        behavior: smooth(),
      });
    // Chip widths change when the font arrives, and while the nav is still
    // shrinking into its pill.
    document.fonts?.ready.then(place);
    const resized = new ResizeObserver(place);
    if (box) resized.observe(box);
    return () => resized.disconnect();
  }, [current, ids, shown]);
  return (
    <div className={"catBar" + (shown ? " show" : "")} inert={!shown}>
      <nav aria-label="Menu categories" ref={list}>
        {sections.length > 0 && <span className="slider" aria-hidden="true" />}
        {sections.map((s) => (
          <button
            key={s.id}
            data-id={s.id}
            className={current === s.id ? "on" : ""}
            onClick={() => goTo("cat-" + s.id)}
          >
            {s.name}
          </button>
        ))}
      </nav>
    </div>
  );
}

export default function Menu({
  db,
  add,
  less,
  qtyOf,
  favs,
  toggleFav,
  query,
  setQuery,
  mode,
  notify,
  view,
  side,
  dock,
  alerts,
}) {
  const [filter, setFilter] = useState("");
  const q = query.trim().toLowerCase();
  const match = (p) =>
    (p.name + " " + (p.hindi || "") + " " + p.description)
      .toLowerCase()
      .includes(q) &&
    (filter === "best"
      ? p.best
      : filter === "new"
        ? p.fresh
        : filter === "fav"
          ? favs.includes(p.id)
          : true);
  const sections = db.settings.categories
    .map((c) => ({
      ...c,
      dishes: db.products.filter((p) => p.category === c.id && match(p)),
    }))
    .filter((c) => c.dishes.length);
  const tiles = db.settings.categories
    .map((c) => {
      const mine = db.products.filter((p) => p.category === c.id);
      return {
        ...c,
        count: mine.length,
        dish:
          mine
            .filter((p) => p.image && !p.soldOut)
            .sort((a, b) => photoFirst(a) - photoFirst(b))[0] || mine[0],
      };
    })
    .filter((c) => c.count);
  const loved = db.products.filter((p) => (p.best || p.featured) && !p.soldOut);
  const card = (p, big) => (
    <Dish
      key={p.id}
      {...{ db, p, add, less, view, mode, toggleFav, big }}
      qty={qtyOf(p.id)}
      fav={favs.includes(p.id)}
    />
  );
  const toggles = [
    ["best", "Bestsellers", Flame],
    ["new", "New", Sparkles],
    favs.length > 0 && ["fav", "Saved", Heart],
  ].filter(Boolean);

  return (
    <>
      {!q && (
        <Showcase
          {...{ db, add, view }}
          goToMenu={() => goTo("menu")}
        />
      )}

      <div className="wrap">
        {alerts}
        {db.settings.announcement && (
          <p className="notice">
            <Megaphone size={17} /> {db.settings.announcement}
          </p>
        )}

        {!q && (
          <section className="block">
            <Heading kicker="Start here">What are you craving?</Heading>
            <div className="tiles">
              {tiles.map((c, i) => (
                <button
                  key={c.id}
                  className={"tile c" + (i % 6)}
                  data-reveal
                  {...lean}
                  onClick={() => {
                    setFilter("");
                    setTimeout(() => goTo("cat-" + c.id), 30);
                  }}
                >
                  <b>{c.name}</b>
                  <small>
                    {c.count} {c.count === 1 ? "item" : "items"}
                  </small>
                  <span>{c.dish && <Picture p={c.dish} />}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {!q && db.offers.length > 0 && (
          <Offers offers={db.offers} notify={notify} />
        )}
      </div>

      {!q && loved.length > 0 && (
        <section className="loved">
          <div className="wrap">
            <Rail kicker="Most ordered" title="Crowd favourites">
              {loved.map((p) => card(p, true))}
            </Rail>
          </div>
        </section>
      )}

      {!q && (
        <div className="marquee" aria-hidden="true">
          <div>
            {[0, 1].map((n) => (
              <span key={n}>
                <b>100% pure veg</b>
                <b>Cooked when you order</b>
                <b>Add your own extras</b>
                {db.settings.payments.online &&
                  db.settings.payments.counter && (
                    <b>Pay by UPI or at the counter</b>
                  )}
                {db.settings.types.eat && db.settings.types.take && (
                  <b>Eat here or take away</b>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="wrap" id="menu">
        <Heading
          kicker={q ? "Search results" : "Made when you order"}
          aside={
            <div className="filters">
              {toggles.map(([id, label, Icon]) => (
                <button
                  key={id}
                  aria-pressed={filter === id}
                  onClick={() => setFilter(filter === id ? "" : id)}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
          }
        >
          {q ? "“" + query.trim() + "”" : "Our menu"}
        </Heading>
        {dock && createPortal(<CategoryBar sections={sections} />, dock)}
        <div className="menuLayout">
          <div className="menuMain">
            {sections.map((c) => (
              <section className="menuSection" id={"cat-" + c.id} key={c.id}>
                <header data-reveal>
                  <h3>
                    {c.name}
                    {c.hindi && <small lang="hi">{c.hindi}</small>}
                  </h3>
                  <i />
                  <span>{c.dishes.length}</span>
                </header>
                <div className="dishGrid">{c.dishes.map((p) => card(p))}</div>
              </section>
            ))}
            {!sections.length && (
              <div className="empty">
                <span>
                  <SearchX size={40} />
                </span>
                <h3>
                  {db.products.length ? "Nothing matches" : "Menu coming soon"}
                </h3>
                {(!!q || !!filter) && (
                  <button
                    className="btn"
                    onClick={() => {
                      setQuery("");
                      setFilter("");
                    }}
                  >
                    Show everything
                  </button>
                )}
              </div>
            )}
          </div>
          {side}
        </div>
      </div>
    </>
  );
}
