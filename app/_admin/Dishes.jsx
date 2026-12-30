// The menu: every dish as a card with its photo, price and a big switch for
// whether it can be ordered today.
import { useState } from "react";
import {
  Plus,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Star,
  Pencil,
  LayoutList,
  LayoutGrid,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Modal, Toggle, SearchBox } from "../_ui/kit";
import {
  PageHead,
  Seg,
  Blank,
  Photo,
  CategoryIcon,
  categoryIcons,
  useUnsaved,
} from "./parts";
import DishEditor from "./DishEditor";
import { money } from "../../lib/model.mjs";
import { packingText, groupsFor } from "../../lib/pricing.mjs";

function Categories({ ctx, close }) {
  const { db, run, busy } = ctx;
  const [list, setList] = useState(() =>
      db.settings.categories.map((c) => ({ ...c, key: c.id })),
    ),
    [picking, setPicking] = useState(null);
  const [leave, question] = useUnsaved(list, close);
  const change = (i, patch) =>
    setList((l) => l.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  const move = (i, by) =>
    setList((l) => {
      const next = l.slice();
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const used = (c) =>
    db.products.filter((p) => !p.archived && p.category === c.id).length;
  return (
    <Modal
      title="Categories"
      close={leave}
      kind="sheet"
      footer={
        <button
          className="btn wide"
          disabled={busy || list.some((c) => !c.name.trim())}
          onClick={async () => {
            if (
              await run(
                {
                  action: "categories",
                  categories: list.map(({ key, ...c }) => c),
                },
                "Categories saved",
              )
            )
              close();
          }}
        >
          Save categories
        </button>
      }
    >
      <div className="stack">
        <p className="a-quiet">
          The order here is the order on the menu. Only an empty category can be
          removed.
        </p>
        {list.map((c, i) => (
          <div className="a-catRow" key={c.key}>
            <button
              className="a-catIcon"
              aria-label={"Change picture for " + (c.name || "new category")}
              aria-expanded={picking === c.key}
              onClick={() => setPicking(picking === c.key ? null : c.key)}
            >
              <CategoryIcon name={c.icon} size={22} />
            </button>
            <input
              aria-label="Category name"
              value={c.name}
              maxLength={30}
              placeholder="Name"
              onChange={(e) => change(i, { name: e.target.value })}
            />
            <input
              aria-label="Hindi name"
              lang="hi"
              value={c.hindi}
              maxLength={30}
              placeholder="हिन्दी"
              onChange={(e) => change(i, { hindi: e.target.value })}
            />
            <span className="a-catTools">
              <small>
                {used(c)} {used(c) === 1 ? "dish" : "dishes"}
              </small>
              <button
                className="iconBtn"
                aria-label={"Move " + c.name + " up"}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={16} />
              </button>
              <button
                className="iconBtn"
                aria-label={"Move " + c.name + " down"}
                disabled={i === list.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={16} />
              </button>
              <button
                className="iconBtn"
                aria-label={"Remove " + c.name}
                title={used(c) ? "Move its dishes first" : "Remove"}
                disabled={used(c) > 0 || list.length === 1}
                onClick={() => setList((l) => l.filter((_, n) => n !== i))}
              >
                <Trash2 size={16} />
              </button>
            </span>
            {picking === c.key && (
              <div className="a-iconGrid">
                {Object.entries(categoryIcons).map(([name, [Icon, label]]) => (
                  <button
                    key={name}
                    aria-pressed={c.icon === name}
                    onClick={() => {
                      change(i, { icon: name });
                      setPicking(null);
                    }}
                  >
                    <Icon size={22} />
                    <small>{label}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        <button
          className="btn ghost"
          onClick={() =>
            setList((l) => [
              ...l,
              { key: crypto.randomUUID(), name: "", hindi: "", icon: "bowl" },
            ])
          }
        >
          <Plus size={16} /> Add a category
        </button>
      </div>
      {question}
    </Modal>
  );
}

function Stock({ p, ctx }) {
  const [value, setValue] = useState(String(p.stock || ""));
  return (
    <label className="a-stock" title="Blank means no daily limit">
      <span>Made a day</span>
      <input
        type="number"
        min="0"
        inputMode="numeric"
        value={value}
        placeholder="No limit"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          const stock = Math.max(0, Math.floor(Number(value) || 0));
          if (stock !== (p.stock || 0))
            ctx.run(
              { action: "stock", id: p.id, stock },
              p.name + " daily count saved",
            );
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <small>{p.stock > 0 ? p.left + " left" : ""}</small>
    </label>
  );
}

function Dish({ p, ctx, first, last, searching, edit }) {
  const { db, run, busy } = ctx,
    s = db.settings;
  const manual = p.soldOutOn === db.date;
  const empty = groupsFor(p, db.groups).find(
    (g) => g.required && g.options.every((o) => o.available === false),
  );
  const why = manual
    ? "You marked it sold out"
    : empty
      ? "No choice left in " + empty.name
      : p.left === 0
        ? "All " + p.stock + " for today are gone"
        : "";
  const extras = groupsFor(p, db.groups).length;
  return (
    <article
      className={"a-dish" + (p.soldOut ? " out" : "")}
      data-reveal=""
      aria-label={p.name}
    >
      <button
        className="a-dishShot"
        onClick={edit}
        aria-label={"Edit " + p.name}
        tabIndex={-1}
      >
        <Photo src={p.image} />
        <span className="a-ribbons">
          {!!p.offer && (
            <i className="offer">
              {Math.round((1 - p.offer / p.price) * 100)}% off
            </i>
          )}
          {p.best && <i>Favourite</i>}
          {p.fresh && <i className="new">New</i>}
        </span>
        {p.soldOut && <em>Sold out</em>}
      </button>
      <div className="a-dishBody">
        <div className="a-dishName">
          <h3>{p.name}</h3>
          <button
            className={"a-star" + (p.featured ? " on" : "")}
            aria-pressed={!!p.featured}
            aria-label={"Feature " + p.name}
            title="Show in the big banner on the menu"
            disabled={busy}
            onClick={() =>
              run(
                { action: "feature", id: p.id, featured: !p.featured },
                p.featured
                  ? p.name + " is no longer featured"
                  : p.name + " is featured",
              )
            }
          >
            <Star size={19} fill={p.featured ? "currentColor" : "none"} />
          </button>
        </div>
        <p className="a-price">
          {money(p.offer || p.price)}
          {!!p.offer && <del>{money(p.price)}</del>}
        </p>
        <small className="a-dishFacts">
          {packingText(p, s)} ·{" "}
          {extras
            ? extras + (extras === 1 ? " extra group" : " extra groups")
            : "No extras"}
        </small>
        <div className={"a-avail" + (p.soldOut ? " off" : "")}>
          <Toggle
            label={p.soldOut ? "Sold out today" : "Available today"}
            hint={why}
            checked={!p.soldOut}
            disabled={busy || (!manual && (!!empty || p.left === 0))}
            onChange={(on) =>
              run(
                { action: "soldout", id: p.id, soldOut: !on },
                p.name + (on ? " is back on" : " is sold out for today"),
              )
            }
          />
        </div>
        <Stock key={p.id + ":" + p.stock} p={p} ctx={ctx} />
        <div className="a-dishTools">
          <button
            className="iconBtn"
            aria-label={"Move " + p.name + " earlier"}
            title="Move earlier on the menu"
            disabled={busy || first || searching}
            onClick={() => run({ action: "move", id: p.id, by: -1 })}
          >
            <ArrowLeft size={17} className="across" />
            <ArrowUp size={17} className="down" />
          </button>
          <button
            className="iconBtn"
            aria-label={"Move " + p.name + " later"}
            title="Move later on the menu"
            disabled={busy || last || searching}
            onClick={() => run({ action: "move", id: p.id, by: 1 })}
          >
            <ArrowRight size={17} className="across" />
            <ArrowDown size={17} className="down" />
          </button>
          <button className="btn ghost" onClick={edit}>
            <Pencil size={15} /> Edit
          </button>
        </div>
      </div>
    </article>
  );
}

export default function Dishes({ ctx }) {
  const { db, run, busy } = ctx,
    s = db.settings;
  const [view, setView] = useState("on"),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [editing, setEditing] = useState(null),
    [categories, setCategories] = useState(false);
  const q = query.trim().toLowerCase();
  const matching = db.products.filter(
    (p) =>
      !!p.archived === (view === "off") &&
      (p.name + " " + (p.hindi || "")).toLowerCase().includes(q),
  );
  const list = matching.filter((p) => !category || p.category === category);
  const live = db.products.filter((p) => !p.archived);
  const removed = db.products.length - live.length;
  const sold = live.filter((p) => p.soldOut).length;

  return (
    <>
      <PageHead
        title="Menu"
        hint={
          live.length +
          " dishes" +
          (sold ? ", " + sold + " sold out today" : ", all available")
        }
      >
        <button className="btn ghost" onClick={() => setCategories(true)}>
          <LayoutList size={17} /> Categories
        </button>
        <button className="btn" onClick={() => setEditing({})}>
          <Plus size={18} /> Add dish
        </button>
      </PageHead>
      <div className="a-toolRow">
        <SearchBox value={query} onChange={setQuery} placeholder="Find a dish" />
        <Seg
          value={view}
          onChange={setView}
          label="Show"
          items={[
            ["on", "On the menu"],
            ["off", "Removed (" + removed + ")"],
          ]}
        />
      </div>
      <div className="a-chips scroll a-catChips">
        <button aria-pressed={!category} onClick={() => setCategory("")}>
          <LayoutGrid size={16} /> All <b>{matching.length}</b>
        </button>
        {s.categories.map((c) => (
          <button
            key={c.id}
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
          >
            <CategoryIcon name={c.icon} size={16} /> {c.name}{" "}
            <b>{matching.filter((p) => p.category === c.id).length}</b>
          </button>
        ))}
      </div>

      {s.categories.map((c) => {
        const dishes = list.filter((p) => p.category === c.id);
        if (!dishes.length) return null;
        return (
          <section className="a-menuGroup" key={c.id}>
            <h2>
              <span>
                <CategoryIcon name={c.icon} />
              </span>
              {c.name}
              <small lang="hi">{c.hindi}</small>
            </h2>
            <div className="a-dishGrid">
              {dishes.map((p, i) =>
                view === "on" ? (
                  <Dish
                    key={p.id}
                    p={p}
                    ctx={ctx}
                    first={i === 0}
                    last={i === dishes.length - 1}
                    searching={!!q}
                    edit={() => setEditing(p)}
                  />
                ) : (
                  <article className="a-removed" key={p.id} data-reveal="">
                    <Photo src={p.image} />
                    <span>
                      <b>{p.name}</b>
                      <small>{money(p.offer || p.price)}</small>
                    </span>
                    <button
                      className="btn small ghost"
                      disabled={busy}
                      onClick={() =>
                        run(
                          { action: "archive", id: p.id, archived: false },
                          p.name + " is back on the menu, marked sold out",
                        )
                      }
                    >
                      <RotateCcw size={15} /> Put back
                    </button>
                  </article>
                ),
              )}
            </div>
          </section>
        );
      })}
      {!list.length && (
        <Blank title={view === "off" ? "Nothing removed" : "No dishes found"}>
          {view === "on" && (
            <button className="btn" onClick={() => setEditing({})}>
              <Plus size={17} /> Add a dish
            </button>
          )}
        </Blank>
      )}

      {editing && (
        <DishEditor ctx={ctx} dish={editing} close={() => setEditing(null)} />
      )}
      {categories && (
        <Categories ctx={ctx} close={() => setCategories(false)} />
      )}
    </>
  );
}
