// One group of extras: the question, the choices and prices, and which dishes
// ask it.
import { useRef, useState } from "react";
import { Plus, Trash2, ArrowUp, Check } from "lucide-react";
import { Modal, Toggle, Field } from "../_ui/kit";
import { Seg, Confirm, Photo } from "./parts";

const blank = () => ({
  id: crypto.randomUUID(),
  name: "",
  price: "",
  available: true,
  default: false,
});

export default function GroupEditor({ ctx, group, close, attach = true }) {
  const { db, run, busy, notify } = ctx;
  const [name, setName] = useState(group.name || ""),
    [kind, setKind] = useState(group.kind || "many"),
    [required, setRequired] = useState(!!group.required),
    [max, setMax] = useState(group.max ? String(group.max) : ""),
    [options, setOptions] = useState(() =>
      group.options ? group.options.map((o) => ({ ...o })) : [blank()],
    ),
    [products, setProducts] = useState(() =>
      db.products
        .filter((p) => !p.archived && p.addons.includes(group.id))
        .map((p) => p.id),
    ),
    [removing, setRemoving] = useState(false),
    [leaving, setLeaving] = useState(false);
  const snapshot = JSON.stringify([name, kind, required, max, options, products]);
  const start = useRef(snapshot);
  const leave = () =>
    snapshot !== start.current ? setLeaving(true) : close();
  const change = (i, patch) =>
    setOptions((list) =>
      list.map((o, n) => (n === i ? { ...o, ...patch } : o)),
    );
  const makeDefault = (i, on) =>
    setOptions((list) =>
      list.map((o, n) => ({
        ...o,
        default: n === i ? on : kind === "one" ? false : o.default,
      })),
    );

  async function save() {
    const filled = options.filter((o) => o.name.trim());
    if (!name.trim()) return notify("Write the question the customer sees.");
    if (!filled.length) return notify("Add at least one choice.");
    const ok = await run(
      {
        action: "group",
        id: group.id,
        name,
        kind,
        required,
        max: Number(max) || 0,
        options: filled.map((o) => ({ ...o, price: Number(o.price) || 0 })),
        ...(attach && { products }),
      },
      "Extras saved",
    );
    if (ok) close();
  }

  return (
    <Modal
      title={group.id ? "Edit " + group.name : "New group of extras"}
      close={leave}
      kind="wide"
      className="a-groupEditor"
      footer={
        <div className="a-editorFoot">
          {group.id && (
            <button
              className="btn text danger"
              aria-label="Delete group"
              title="Delete group"
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={16} /> <span>Delete group</span>
            </button>
          )}
          <button className="btn ghost" onClick={leave}>
            Cancel
          </button>
          <button className="btn" disabled={busy} onClick={save}>
            <Check size={18} /> Save extras
          </button>
        </div>
      }
    >
      <div className="a-editorForm">
        <section>
          <h3>The question</h3>
          <Field label="What the customer is asked">
            <input
              value={name}
              maxLength={40}
              placeholder="e.g. Choose your chutney"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <div className="a-pair">
            <div className="field">
              <span>How many can they pick?</span>
              <Seg
                value={kind}
                onChange={setKind}
                label="How many"
                items={[
                  ["one", "Only one"],
                  ["many", "Several"],
                ]}
              />
            </div>
            {kind === "many" && (
              <Field label="At most" hint="Blank means no limit">
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={max}
                  onChange={(e) => setMax(e.target.value)}
                />
              </Field>
            )}
          </div>
          <Toggle
            label="They must choose"
            hint="The dish cannot be added without an answer."
            checked={required}
            onChange={setRequired}
          />
        </section>

        <section>
          <h3>Choices and prices</h3>
          <ul className="a-options">
            {options.map((o, i) => (
              <li key={o.id}>
                <div>
                  <input
                    aria-label="Choice name"
                    value={o.name}
                    maxLength={40}
                    placeholder="e.g. Extra cheese"
                    onChange={(e) => change(i, { name: e.target.value })}
                  />
                  <label className="a-rupee">
                    <span>+₹</span>
                    <input
                      aria-label="Extra price"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={o.price || ""}
                      placeholder="0"
                      onChange={(e) => change(i, { price: e.target.value })}
                    />
                  </label>
                </div>
                <div>
                  <button
                    type="button"
                    className="a-flag"
                    aria-pressed={!!o.default}
                    onClick={() => makeDefault(i, !o.default)}
                  >
                    <i>{o.default && <Check size={12} strokeWidth={3.5} />}</i>
                    Already ticked
                  </button>
                  <button
                    type="button"
                    className="a-flag"
                    aria-pressed={o.available !== false}
                    onClick={() =>
                      change(i, { available: o.available === false })
                    }
                  >
                    <i>
                      {o.available !== false && (
                        <Check size={12} strokeWidth={3.5} />
                      )}
                    </i>
                    In stock
                  </button>
                  <span>
                    <button
                      type="button"
                      className="iconBtn"
                      aria-label={"Move " + (o.name || "choice") + " up"}
                      disabled={i === 0}
                      onClick={() =>
                        setOptions((list) => {
                          const next = list.slice();
                          [next[i - 1], next[i]] = [next[i], next[i - 1]];
                          return next;
                        })
                      }
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      className="iconBtn"
                      aria-label={"Remove " + (o.name || "choice")}
                      disabled={options.length === 1}
                      onClick={() =>
                        setOptions((list) => list.filter((_, n) => n !== i))
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <button
            className="btn ghost"
            onClick={() => setOptions((list) => [...list, blank()])}
          >
            <Plus size={16} /> Add a choice
          </button>
        </section>

        {attach && (
          <section>
            <h3>Ask it on these dishes</h3>
            <div className="a-dishPick">
              {db.products
                .filter((p) => !p.archived)
                .map((p) => {
                  const on = products.includes(p.id);
                  return (
                    <button
                      type="button"
                      key={p.id}
                      aria-pressed={on}
                      onClick={() =>
                        setProducts((list) =>
                          on
                            ? list.filter((x) => x !== p.id)
                            : [...list, p.id],
                        )
                      }
                    >
                      <Photo src={p.image} />
                      <span>{p.name}</span>
                      <i>{on && <Check size={13} strokeWidth={3.5} />}</i>
                    </button>
                  );
                })}
            </div>
          </section>
        )}
      </div>
      {leaving && (
        <Confirm
          title="Leave without saving?"
          yes="Discard changes"
          no="Keep editing"
          close={() => setLeaving(false)}
          onYes={close}
        >
          <p>What you changed here will be lost.</p>
        </Confirm>
      )}
      {removing && (
        <Confirm
          title={"Delete “" + group.name + "”?"}
          yes="Delete group"
          busy={busy}
          close={() => setRemoving(false)}
          onYes={async () => {
            if (
              await run(
                { action: "removeGroup", id: group.id },
                "Group deleted",
              )
            )
              close();
          }}
        >
          <p>Dishes stop asking it. Old orders keep what was chosen.</p>
        </Confirm>
      )}
    </Modal>
  );
}
