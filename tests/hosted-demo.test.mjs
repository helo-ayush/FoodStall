// The demo as Vercel runs it: a public host, https, and several copies that do
// not share data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server.js";

test("a hosted demo loads, signs in and remembers the visitor", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "routine-hosted-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  delete process.env.STALL_MODE;
  Object.assign(process.env, { VERCEL: "1", TEMP: dir, TMP: dir, TMPDIR: dir });
  const { GET, POST } = await import("../app/api/stall/route.js");
  const host = "stall-preview.example.app";
  const req = (cookie = "", body, origin = "https://" + host) =>
    new NextRequest("https://" + host + "/api/stall", {
      method: body ? "POST" : "GET",
      headers: {
        host,
        origin,
        cookie,
        "x-forwarded-proto": "https",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  assert.equal((await GET(req())).status, 200);
  const account = { name: "Client Visitor", email: "client@example.com" };
  const login = { action: "login", role: "customer", account };
  assert.equal(
    (await POST(req("", login, "https://elsewhere.test"))).ok,
    false,
  );
  const signedIn = await POST(req("", login));
  assert.ok(signedIn.ok);
  assert.match(signedIn.headers.get("set-cookie"), /Secure/);
  const cookie = signedIn.headers.get("set-cookie").split(";")[0];
  // Another copy starts from the sample data, which has never seen them.
  await rm(join(dir, "stall-demo"), { recursive: true, force: true });
  const me = (await (await GET(req(cookie))).json()).me;
  assert.equal(me?.name, account.name);
});
