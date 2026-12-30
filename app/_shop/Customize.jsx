// "What would you like with that?" Asked before anything with extras is added.
import { useState } from "react";
import { Check, X, ShoppingBag } from "lucide-react";
import { Modal, Stepper } from "../_ui/kit";
import { useCount } from "./motion";
import { money } from "../../lib/model.mjs";
import {
  price,
  groupsFor,
  defaultSelection,
  selectionProblem,
  chosenOptions,
  packingText,
  round2,
} from "../../lib/pricing.mjs";

const rule = (g) =>
  g.kind === "one"
    ? "Pick 1"
    : g.max > 0
      ? "Pick up to " + g.max
      : "Pick as many as you like";

// The picks after tapping one choice of a group.
export function toggle(current, g, id) {
  const mine = g.options.map((o) => o.id),
    others = current.filter((x) => !mine.includes(x)),
    here = current.filter((x) => mine.includes(x));
  if (g.kind === "one")
    return here.includes(id) && !g.required ? others : [...others, id];
  if (here.includes(id)) return current.filter((x) => x !== id);
  if (g.max > 0 && here.length >= g.max) return current;
  return [...current, id];
}

// One question and its choices.
export function ChoiceGroup({ g, picks, choose, name = g.id }) {
  const count = g.options.filter((o) => picks.includes(o.id)).length;
  const full = g.kind === "many" && g.max > 0 && count >= g.max;
  return (
    <fieldset className="choiceGroup">
      <legend>
        <span>
          <b>{g.name}</b>
          <small>{rule(g)}</small>
        </span>
        {g.required ? (
          <em className={count ? "met" : ""}>
            {count ? (
              <>
                <Check size={12} strokeWidth={3} /> Done
              </>
            ) : (
              "Required"
            )}
          </em>
        ) : (
          <em className="optional">Optional</em>
        )}
      </legend>
      <div>
        {g.options.map((o) => {
          const on = picks.includes(o.id);
          const off = o.available === false || (full && !on);
          return (
            <label
              key={o.id}
              className={
                (on ? "on " : "") +
                (off ? "off " : "") +
                (g.kind === "one" ? "one" : "many")
              }
            >
              <span>{o.name}</span>
              <em>
                {o.available === false
                  ? "Sold out"
                  : o.price > 0
                    ? "+" + money(o.price)
                    : "Free"}
              </em>
              <input
                type={g.kind === "one" ? "radio" : "checkbox"}
                name={name}
                checked={on}
                disabled={off}
                onChange={() => {}}
                onClick={() => choose(g, o.id)}
              />
              <i aria-hidden="true">
                <Check size={13} strokeWidth={4} />
              </i>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function Customize({ db, type, product: p, line, close, save }) {
  const groups = groupsFor(p, db.groups);
  const offered = groups.flatMap((g) =>
    g.options.filter((o) => o.available !== false).map((o) => o.id),
  );
  const [picks, setPicks] = useState(() =>
      line
        ? line.options.filter((id) => offered.includes(id))
        : defaultSelection(p, db.groups),
    ),
    [qty, setQty] = useState(line?.qty || 1),
    [note, setNote] = useState(line?.note || "");

  const choose = (g, id) => setPicks((current) => toggle(current, g, id));
  const unit = round2(
    price(p) +
      chosenOptions(p, db.groups, picks).reduce((s, o) => s + o.price, 0),
  );
  const total = useCount(round2(unit * qty), 300);
  const problem = selectionProblem(p, db.groups, picks);
  const max = p.left === null ? 99 : Math.max(1, p.left);

  return (
    <Modal
      title={p.name}
      close={close}
      kind="sheet"
      className={"customize" + (p.image ? " hasCover" : "")}
      bare
      footer={
        <>
          {problem && <p className="errorText">{problem}</p>}
          <div className="customFoot">
            <Stepper value={qty} min={1} max={max} onChange={setQty} />
            <button
              className="btn green"
              disabled={!!problem || p.soldOut}
              onClick={(e) =>
                save(
                  { id: p.id, qty, options: picks, note: note.trim() },
                  e.currentTarget,
                )
              }
            >
              <span>
                {p.soldOut ? "Sold out" : line ? "Update item" : "Add item"}
              </span>
              <b>{money(total)}</b>
            </button>
          </div>
        </>
      }
    >
      <header className="customHead">
        <button className="closeRound" aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
        {p.image && (
          <span className="cover">
            <img src={p.image} alt="" />
          </span>
        )}
        <div>
          <h2>{p.name}</h2>
          <b>{money(price(p))}</b>
        </div>
        <p>{p.description}</p>
        {p.allergens && <small>Contains: {p.allergens}</small>}
        {p.prep > 0 && <small>Takes about {p.prep} min to make</small>}
      </header>

      {groups.map((g) => (
        <ChoiceGroup key={g.id} g={g} picks={picks} choose={choose} />
      ))}

      {p.allowNote !== false && (
        <label className="cookNoteField">
          <span>Any special request?</span>
          <input
            maxLength={100}
            value={note}
            placeholder="e.g. less oil, cut in half"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      )}
      {db.settings.types.take && (
        <p className="packHint">
          <ShoppingBag size={15} />
          {type === "take" ? "Takeaway: " : "If you take it away: "}
          {packingText(p, db.settings)}
        </p>
      )}
    </Modal>
  );
}
