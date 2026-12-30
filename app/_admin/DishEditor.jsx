// Everything about one dish on one scrolling page, with a picture of what the
// customer will see and a save button that never leaves the screen.
import { useEffect, useRef, useState } from "react";
import { Check, Trash2, Plus } from "lucide-react";
import { Modal, Toggle, Field, Upload, Stepper } from "../_ui/kit";
import { Confirm, Photo, CategoryIcon } from "./parts";
import GroupEditor from "./GroupEditor";
import { money } from "../../lib/model.mjs";
import {
  packingModes,
  packingCharge,
  packingText,
  round2,
} from "../../lib/pricing.mjs";

// The stall's own photos, in menu order.
const gallery = [1, 3, 10, 6, 4, 7, 2, 0, 8, 9, 12, 11, 5].map(
  (n) => "/food/" + n + ".webp",
);
const steps = [
  ["photo", "Photo & name"],
  ["price", "Price"],
  ["extras", "Extras"],
  ["takeaway", "Takeaway"],
  ["stock", "Stock & labels"],
];

export default function DishEditor({ ctx, dish, close }) {
  const { db, run, busy, notify } = ctx,
    s = db.settings;
  const [draft, setDraft] = useState(() => ({
      name: "",
      hindi: "",
      category: s.categories[0]?.id,
      price: "",
      offer: "",
      description: "",
      image: "",
      prep: 5,
      stock: "",
      addons: [],
      allergens: "",
      allowNote: true,
      best: false,
      fresh: !dish.id,
      featured: false,
      ...dish,
      ...(dish.id && {
        offer: dish.offer || "",
        stock: dish.stock || "",
      }),
      packing: { mode: "default", amount: 0, ...dish.packing },
    })),
    [wrong, setWrong] = useState({}),
    [uploading, setUploading] = useState(false),
    [newGroup, setNewGroup] = useState(false),
    [removing, setRemoving] = useState(false),
    [leaving, setLeaving] = useState(false),
    [qty, setQty] = useState(2);
  const start = useRef(JSON.stringify(draft)),
    known = useRef(null),
    form = useRef(null);
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setWrong({});
  };
  const price = Number(draft.offer) || Number(draft.price) || 0;
  const mode = draft.packing.mode;
  const needsAmount = ["unit", "line", "percent"].includes(mode);
  const charge = packingCharge(
    { packing: { mode, amount: Number(draft.packing.amount) || 0 } },
    price,
    qty,
    s,
  );
  const dirty = JSON.stringify(draft) !== start.current;
  const leave = () => (dirty ? setLeaving(true) : close());

  // A group made from here is meant for this dish, so it arrives ticked.
  useEffect(() => {
    if (!known.current) return;
    const added = db.groups.filter((g) => !known.current.has(g.id));
    if (!added.length) return;
    known.current = null;
    setDraft((d) => ({
      ...d,
      addons: [...d.addons, ...added.map((g) => g.id)],
    }));
  }, [db.groups]);

  const jump = (id) =>
    form.current
      .querySelector('[data-step="' + id + '"]')
      .scrollIntoView({ behavior: "smooth", block: "start" });
  function fail(field, step, message) {
    setWrong({ [field]: message });
    jump(step);
    notify(message);
  }

  async function save() {
    if (!draft.name.trim())
      return fail("name", "photo", "Give the dish a name.");
    if (!draft.description.trim())
      return fail("description", "photo", "Add a short description.");
    if (!(Number(draft.price) >= 1) || !Number.isInteger(Number(draft.price)))
      return fail("price", "price", "Enter the price in whole rupees.");
    if (Number(draft.offer) && Number(draft.offer) >= Number(draft.price))
      return fail(
        "offer",
        "price",
        "The offer price must be lower than the price.",
      );
    const ok = await run(
      {
        ...draft,
        action: "product",
        id: dish.id,
        price: Number(draft.price),
        offer: Number(draft.offer) || 0,
        prep: Number(draft.prep) || 0,
        stock: Number(draft.stock) || 0,
        addons: draft.addons.filter((id) => db.groups.some((g) => g.id === id)),
        packing: { mode, amount: Number(draft.packing.amount) || 0 },
      },
      dish.id ? "Dish saved" : "Dish added to the menu",
    );
    if (ok) close();
  }

  return (
    <Modal
      title={dish.id ? "Edit " + dish.name : "New dish"}
      close={leave}
      kind="wide"
      className="a-editor"
      footer={
        <div className="a-editorFoot">
          {dish.id && (
            <button
              className="btn text danger"
              aria-label="Remove dish"
              title="Remove dish"
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={16} /> <span>Remove dish</span>
            </button>
          )}
          <button className="btn ghost" onClick={leave}>
            Cancel
          </button>
          <button className="btn" disabled={busy || uploading} onClick={save}>
            <Check size={18} />
            {dish.id ? "Save changes" : "Add to menu"}
          </button>
        </div>
      }
    >
      <div className="a-jump">
        {steps.map(([id, label]) => (
          <button key={id} onClick={() => jump(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="a-editorGrid">
        <div className="a-editorForm" ref={form}>
          <section data-step="photo">
            <h3>Photo and name</h3>
            <div className="a-photoPick">
              <Photo src={draft.image} />
              <div>
                <Upload
                  image={draft.image}
                  notify={notify}
                  onBusy={setUploading}
                  onChange={(image) => set({ image })}
                />
                <small>Or pick one of these</small>
                <div className="a-gallery">
                  {gallery.map((src, i) => (
                    <button
                      type="button"
                      key={src}
                      aria-pressed={draft.image === src}
                      aria-label={"Use picture " + (i + 1)}
                      onClick={() => set({ image: src })}
                    >
                      <img src={src} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="a-pair">
              <Field label="Dish name" className={wrong.name ? "wrong" : ""}>
                <input
                  value={draft.name}
                  maxLength={60}
                  placeholder="e.g. Masala Chai"
                  onChange={(e) => set({ name: e.target.value })}
                />
              </Field>
              <Field label="Hindi name (optional)">
                <input
                  lang="hi"
                  value={draft.hindi}
                  maxLength={60}
                  onChange={(e) => set({ hindi: e.target.value })}
                />
              </Field>
            </div>
            <div className="field">
              <span>Category</span>
              <div className="a-chips" role="group" aria-label="Category">
                {s.categories.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    aria-pressed={draft.category === c.id}
                    onClick={() => set({ category: c.id })}
                  >
                    <CategoryIcon name={c.icon} size={16} /> {c.name}
                  </button>
                ))}
              </div>
            </div>
            <Field
              label="Short description"
              className={wrong.description ? "wrong" : ""}
              hint={draft.description.length + " of 200 letters"}
            >
              <textarea
                rows={2}
                value={draft.description}
                maxLength={200}
                placeholder="What is in it, in one line"
                onChange={(e) => set({ description: e.target.value })}
              />
            </Field>
          </section>

          <section data-step="price">
            <h3>Price</h3>
            <div className="a-pair three">
              <Field label="Price (₹)" className={wrong.price ? "wrong" : ""}>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={draft.price}
                  onChange={(e) => set({ price: e.target.value })}
                />
              </Field>
              <Field
                label="Offer price (₹)"
                className={wrong.offer ? "wrong" : ""}
                hint="Blank for no offer"
              >
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={draft.offer}
                  onChange={(e) => set({ offer: e.target.value })}
                />
              </Field>
              <Field label="Minutes to make">
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={draft.prep}
                  onChange={(e) => set({ prep: e.target.value })}
                />
              </Field>
            </div>
          </section>

          <section data-step="extras">
            <h3>Extras</h3>
            <p className="a-quiet">
              Tick what should be asked when someone adds this dish.
            </p>
            <div className="a-groupPick">
              {db.groups.map((g) => {
                const on = draft.addons.includes(g.id);
                const nth = draft.addons.indexOf(g.id) + 1;
                return (
                  <label className={on ? "on" : ""} key={g.id}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        set({
                          addons: on
                            ? draft.addons.filter((x) => x !== g.id)
                            : [...draft.addons, g.id],
                        })
                      }
                    />
                    <i aria-hidden="true">{on && nth}</i>
                    <span>
                      <b>{g.name}</b>
                      <small>
                        {g.kind === "one" ? "Pick one" : "Pick several"}
                        {g.required ? ", required" : ""}:{" "}
                        {g.options.map((o) => o.name).join(", ")}
                      </small>
                    </span>
                  </label>
                );
              })}
            </div>
            <button
              className="btn ghost"
              onClick={() => {
                known.current = new Set(db.groups.map((g) => g.id));
                setNewGroup(true);
              }}
            >
              <Plus size={16} /> New group of extras
            </button>
            <Toggle
              label="Allow a written request"
              hint="Adds an “Anything special?” box for this dish."
              checked={draft.allowNote !== false}
              onChange={(allowNote) => set({ allowNote })}
            />
          </section>

          <section data-step="takeaway">
            <h3>Takeaway packing</h3>
            <div
              className="a-modes"
              role="radiogroup"
              aria-label="Packing charge"
            >
              {packingModes.map(([key, label, help]) => (
                <button
                  type="button"
                  key={key}
                  role="radio"
                  aria-checked={mode === key}
                  onClick={() =>
                    set({ packing: { ...draft.packing, mode: key } })
                  }
                >
                  <i />
                  <span>
                    <b>{label}</b>
                    <small>
                      {key === "default" ? packingText({}, s) + " now" : help}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            {needsAmount && (
              <Field
                label={mode === "percent" ? "Percentage (%)" : "Charge (₹)"}
              >
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={draft.packing.amount}
                  onChange={(e) =>
                    set({
                      packing: { ...draft.packing, amount: e.target.value },
                    })
                  }
                />
              </Field>
            )}
            {mode !== "dinein" && price > 0 && (
              <div className="a-sample">
                <span>Try it: take away</span>
                <Stepper small min={1} value={qty} onChange={setQty} />
                <p>
                  {money(round2(price * qty))} food + {money(charge)} packing ={" "}
                  <b>{money(round2(price * qty + charge))}</b>
                </p>
              </div>
            )}
          </section>

          <section data-step="stock">
            <h3>Stock and labels</h3>
            <Field
              label="How many you make a day"
              hint="Counts down with orders and shows “Sold out” at zero. Blank means no limit."
            >
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={draft.stock}
                placeholder="No limit"
                onChange={(e) => set({ stock: e.target.value })}
              />
            </Field>
            <Toggle
              label="Feature it"
              hint="Show it in the big banner at the top of the menu."
              checked={draft.featured}
              onChange={(featured) => set({ featured })}
            />
            <Toggle
              label="“Favourite” label"
              checked={draft.best}
              onChange={(best) => set({ best })}
            />
            <Toggle
              label="“New” label"
              checked={draft.fresh}
              onChange={(fresh) => set({ fresh })}
            />
            <Field label="Contains (for allergies)">
              <input
                value={draft.allergens}
                maxLength={120}
                placeholder="e.g. Milk, wheat"
                onChange={(e) => set({ allergens: e.target.value })}
              />
            </Field>
          </section>
        </div>

        <aside className="a-preview" aria-label="Preview">
          <p>What customers see</p>
          <div>
            <Photo src={draft.image} />
            <span>
              <h4>{draft.name || "Dish name"}</h4>
              <small lang="hi">{draft.hindi}</small>
              <small>{draft.description || "Short description"}</small>
              <b>
                {money(price)}
                {!!Number(draft.offer) && (
                  <del>{money(Number(draft.price))}</del>
                )}
              </b>
              <em>
                {packingText(
                  {
                    packing: {
                      mode,
                      amount: Number(draft.packing.amount) || 0,
                    },
                  },
                  s,
                )}
              </em>
            </span>
          </div>
        </aside>
      </div>

      {newGroup && (
        <GroupEditor
          ctx={ctx}
          group={{}}
          attach={false}
          close={() => setNewGroup(false)}
        />
      )}
      {leaving && (
        <Confirm
          title="Leave without saving?"
          yes="Discard changes"
          no="Keep editing"
          close={() => setLeaving(false)}
          onYes={close}
        >
          <p>What you changed on this dish will be lost.</p>
        </Confirm>
      )}
      {removing && (
        <Confirm
          title={"Remove " + dish.name + "?"}
          yes="Remove it"
          busy={busy}
          close={() => setRemoving(false)}
          onYes={async () => {
            if (
              await run(
                { action: "archive", id: dish.id, archived: true },
                "Removed. You can put it back any time.",
              )
            )
              close();
            else setRemoving(false);
          }}
        >
          <p>It disappears from the menu. Old orders keep it.</p>
        </Confirm>
      )}
    </Modal>
  );
}
