// Extras at the counter: the usual choices are already ticked, so most dishes
// need one tap on "Add".
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Modal, Stepper } from "../_ui/kit";
import { Photo } from "./parts";
import { money } from "../../lib/model.mjs";
import {
  price,
  groupsFor,
  defaultSelection,
  selectionProblem,
  chosenOptions,
  round2,
} from "../../lib/pricing.mjs";

export function toggleChoice(current, group, id) {
  const mine = group.options.map((o) => o.id),
    others = current.filter((x) => !mine.includes(x)),
    here = current.filter((x) => mine.includes(x));
  if (group.kind === "one")
    return here.includes(id) && !group.required ? others : [...others, id];
  if (here.includes(id)) return current.filter((x) => x !== id);
  if (group.max > 0 && here.length >= group.max) return current;
  return [...current, id];
}

export function Choices({ groups, picks, onPick }) {
  return groups.map((g) => {
    const count = g.options.filter((o) => picks.includes(o.id)).length;
    const full = g.kind === "many" && g.max > 0 && count >= g.max;
    return (
      <fieldset className="a-choices" key={g.id}>
        <legend>
          {g.name}
          <small>
            {g.kind === "one"
              ? "Pick 1"
              : g.max > 0
                ? "Up to " + g.max
                : "Any"}
          </small>
          {g.required && !count && <em>Required</em>}
        </legend>
        <div>
          {g.options.map((o) => {
            const on = picks.includes(o.id);
            const sold = o.available === false;
            return (
              <button
                type="button"
                key={o.id}
                aria-pressed={on}
                disabled={sold || (full && !on)}
                onClick={() => onPick(g, o.id)}
              >
                {on ? <Check size={16} strokeWidth={3} /> : <Plus size={16} />}
                {o.name}
                {sold ? (
                  <small>sold out</small>
                ) : (
                  o.price > 0 && <small>+{money(o.price)}</small>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  });
}

export default function QuickPick({ db, product: p, line, close, save }) {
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
  const unit = round2(
    price(p) +
      chosenOptions(p, db.groups, picks).reduce((s, o) => s + o.price, 0),
  );
  const problem = selectionProblem(p, db.groups, picks);
  const max = p.left === null ? 99 : Math.max(1, p.left);

  return (
    <Modal
      title={p.name}
      close={close}
      kind="sheet"
      className="a-quick"
      footer={
        <>
          {problem && <p className="errorText">{problem}</p>}
          <div className="a-quickFoot">
            <Stepper value={qty} min={1} max={max} onChange={setQty} />
            <button
              className="btn"
              autoFocus
              disabled={!!problem || p.soldOut}
              onClick={() =>
                save({ id: p.id, qty, options: picks, note: note.trim() })
              }
            >
              {p.soldOut ? "Sold out" : line ? "Update" : "Add to bill"}
              <b>{money(round2(unit * qty))}</b>
            </button>
          </div>
        </>
      }
    >
      <div className="a-quickTop">
        <Photo src={p.image} />
        <div>
          <b>{money(price(p))}</b>
          <p>{p.description}</p>
        </div>
      </div>
      <Choices
        groups={groups}
        picks={picks}
        onPick={(g, id) => setPicks((now) => toggleChoice(now, g, id))}
      />
      {p.allowNote !== false && (
        <label className="field">
          <span>Special request</span>
          <input
            maxLength={100}
            value={note}
            placeholder="e.g. less oil, cut in half"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      )}
    </Modal>
  );
}
