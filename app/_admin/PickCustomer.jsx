// Find the person at the counter by name, phone or email.
import { useState } from "react";
import { UserRound, ChevronRight } from "lucide-react";
import { Modal, SearchBox } from "../_ui/kit";
import { Avatar } from "./parts";

export default function PickCustomer({
  users,
  choose,
  close,
  walkIn = true,
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = users.filter((u) =>
    [u.name, u.email, u.phone].some((v) => v?.toLowerCase().includes(q)),
  );
  return (
    <Modal title="Who is this for?" close={close} kind="sheet">
      <div className="stack">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="Name, phone or email"
        />
        <div className="a-people">
          {walkIn && (
            <button onClick={() => choose("")}>
              <span className="a-avatar walk">
                <UserRound size={19} />
              </span>
              <span>
                <b>Walk-in</b>
                <small>No account needed</small>
              </span>
              <ChevronRight size={18} />
            </button>
          )}
          {list.map((u) => (
            <button key={u.id} onClick={() => choose(u.id)}>
              <Avatar name={u.name} />
              <span>
                <b>{u.name}</b>
                <small>{u.phone || u.email}</small>
              </span>
              {u.discount > 0 ? (
                <em>{u.discount}% off</em>
              ) : (
                <ChevronRight size={18} />
              )}
            </button>
          ))}
          {!list.length && (
            <p className="a-quiet">
              No account matches. They can sign in once on the customer site to
              get one.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
