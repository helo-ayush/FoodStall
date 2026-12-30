import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed.mjs";
import { manage } from "../lib/actions.mjs";

const offer = (until) => ({
  action: "offer",
  code: "DATE10",
  title: "Ten off",
  kind: "flat",
  value: 10,
  until,
});

test("offer dates must exist on the calendar", () => {
  for (const bad of ["2027-02-31", "9999-99-99", "2027-13-01", "soon"])
    assert.throws(() => manage(seed(), offer(bad)), /Check the date/, bad);
  assert.doesNotThrow(() => manage(seed(), offer("2028-02-29")));
});

test("malformed lists and unknown offers get a readable refusal", () => {
  const bad = [
    [{ action: "categories", categories: [null] }, /at least one category/],
    [{ action: "group", name: "Sauces", kind: "many", options: [null] }, /at least one choice/],
    [{ action: "removeOffer", id: "nothing" }, /offer no longer exists/],
  ];
  for (const [body, message] of bad)
    assert.throws(() => manage(seed(), body), message, body.action);
});
