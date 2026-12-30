// "What extra would you like?" Every group of extras in one place, with a
// switch on each choice for when it runs out.
import { useState } from "react";
import { Plus, Pencil, CirclePlus } from "lucide-react";
import { SearchBox } from "../_ui/kit";
import { PageHead, Blank } from "./parts";
import GroupEditor from "./GroupEditor";
import { money } from "../../lib/model.mjs";

export default function Addons({ ctx }) {
  const { db, run, busy } = ctx;
  const [editing, setEditing] = useState(null),
    [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const groups = db.groups.filter((g) =>
    (g.name + " " + g.options.map((o) => o.name).join(" "))
      .toLowerCase()
      .includes(q),
  );
  const out = db.groups
    .flatMap((g) => g.options)
    .filter((o) => o.available === false).length;
  return (
    <>
      <PageHead
        title="Extras"
        hint={
          "Switch a choice off when it runs out." +
          (out ? " " + out + " off right now." : "")
        }
      >
        <button className="btn" onClick={() => setEditing({})}>
          <Plus size={18} /> New group
        </button>
      </PageHead>
      <div className="a-toolRow">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="Find a group or choice"
        />
      </div>
      <div className="a-groups">
        {groups.map((g) => {
          const used = db.products.filter(
            (p) => !p.archived && p.addons.includes(g.id),
          );
          return (
            <article className="a-card a-group" key={g.id} data-reveal="">
              <header>
                <div>
                  <h2>{g.name}</h2>
                  <p>
                    <span>
                      {g.kind === "one"
                        ? "Pick one"
                        : g.max
                          ? "Pick up to " + g.max
                          : "Pick any"}
                    </span>
                    {g.required && <em>Required</em>}
                  </p>
                </div>
                <button
                  className="btn small ghost"
                  aria-label={"Edit " + g.name}
                  onClick={() => setEditing(g)}
                >
                  <Pencil size={14} /> Edit
                </button>
              </header>
              <ul>
                {g.options.map((o) => {
                  const on = o.available !== false;
                  return (
                    <li key={o.id}>
                      <button
                        role="switch"
                        aria-checked={on}
                        disabled={busy}
                        onClick={() =>
                          run(
                            {
                              action: "option",
                              group: g.id,
                              id: o.id,
                              available: !on,
                            },
                            o.name + (on ? " is finished" : " is back"),
                          )
                        }
                      >
                        <span>{o.name}</span>
                        <b>
                          {!on
                            ? "Finished"
                            : o.price
                              ? "+" + money(o.price)
                              : "Free"}
                        </b>
                        <i aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <footer>
                {used.length ? (
                  <>
                    <span>
                      {used.slice(0, 5).map((p) => (
                        <img key={p.id} src={p.image} alt="" title={p.name} />
                      ))}
                    </span>
                    Asked on {used.length}{" "}
                    {used.length === 1 ? "dish" : "dishes"}
                  </>
                ) : (
                  "Not on any dish yet"
                )}
              </footer>
            </article>
          );
        })}
      </div>
      {!groups.length && (
        <Blank
          icon={CirclePlus}
          title={q ? "Nothing matches" : "No extras yet"}
        >
          {!q && (
            <button className="btn" onClick={() => setEditing({})}>
              Create the first group
            </button>
          )}
        </Blank>
      )}
      {editing && (
        <GroupEditor ctx={ctx} group={editing} close={() => setEditing(null)} />
      )}
    </>
  );
}
