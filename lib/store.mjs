import { configIssues } from "./config.mjs";
import { MongoClient } from "mongodb";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { day, shift } from "./model.mjs";
import { seed, defaultSettings, DATA_VERSION } from "./seed.mjs";
import { HOLD } from "./pricing.mjs";
export const demo =
  !process.env.STALL_MODE || process.env.STALL_MODE === "demo";
// Vercel sets this. A demo put there is a preview for anyone with the link.
export const hosted = demo && !!process.env.VERCEL;
export const secret = !demo
  ? process.env.SESSION_SECRET
  : hosted
    ? // Every copy Vercel runs must accept the others' sign-ins. Anyone can
      // sign in to the demo as anyone, so this protects nothing.
      "dummy-secret-shared-by-the-hosted-demo"
    : (globalThis.demoSecret ??= randomBytes(32).toString("hex"));
const arrays = [
  "products",
  "plans",
  "orders",
  "passes",
  "users",
  "intents",
  "groups",
  "offers",
  "broadcasts",
  "messages",
];
// The only lists an admin can delete entries from.
const removable = ["groups", "offers"];
const staffOnly = ["broadcasts", "messages"];
// Vercel's disk is read-only apart from the temporary folder.
const location = hosted ? tmpdir() + "/stall-demo" : process.cwd() + "/.data";
export function checkHost(req) {
  const host = (req.headers.get("host") || "").split(":")[0];
  if (demo) return hosted || ["localhost", "127.0.0.1"].includes(host);
  return configIssues(process.env, { messages: false }).length === 0;
}
async function connect() {
  const client = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  try {
    await client.connect();
    const mongo = client.db(process.env.MONGODB_DB || "daily_routine");
    await Promise.all([
      mongo
        .collection("orders")
        .createIndex({ date: 1, token: 1 }, { unique: true }),
      mongo.collection("orders").createIndex({ customer: 1, created: -1 }),
      mongo.collection("passes").createIndex({ customer: 1, created: -1 }),
      mongo.collection("intents").createIndex({ "quote.customer": 1 }),
      mongo.collection("settings").updateOne(
        { _id: "stall" },
        {
          $setOnInsert: {
            rules: seed(false).rules,
            settings: seed(false).settings,
            closed: [],
            revision: 0,
          },
        },
        { upsert: true },
      ),
    ]);
    return [client, mongo];
  } catch (e) {
    await client.close();
    throw e;
  }
}
async function database() {
  return (globalThis.stallClient ??= connect().catch((e) => {
    globalThis.stallClient = null;
    throw e;
  }));
}
export async function imageStore(id, data) {
  if (demo) {
    await mkdir(location, { recursive: true });
    return data
      ? writeFile(location + "/" + id, data)
      : readFile(location + "/" + id);
  }
  const [, db] = await database(),
    images = db.collection("images");
  if (data) return images.insertOne({ _id: id, data });
  return (await images.findOne({ _id: id }))?.data.buffer;
}
async function local(action) {
  await mkdir(location, { recursive: true });
  const path = location + "/demo.json";
  let db,
    init = false;
  try {
    db = JSON.parse(await readFile(path, "utf8"));
    if (db.version !== DATA_VERSION) {
      await rename(path, location + "/demo.before-v" + DATA_VERSION + ".json");
      db = seed();
      init = true;
    }
    // Settings added after this file was written take their defaults.
    db.settings = { ...defaultSettings(), ...db.settings };
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    db = seed();
    init = true;
  }
  const result = action ? action(db) : db;
  if (action || init) {
    await writeFile(path + ".tmp", JSON.stringify(db));
    await rename(path + ".tmp", path);
  }
  return result;
}
// One transaction per mutation. The settings document serializes token allocation.
export async function store(action, scope = null) {
  if (demo) {
    const task = (globalThis.stallQueue || Promise.resolve()).then(() =>
      local(action),
    );
    globalThis.stallQueue = task.catch(() => {});
    return task;
  }
  const [client, mongo] = await database();
  return client.withSession((session) =>
    session.withTransaction(
      async () => {
        const meta = mongo.collection("settings");
        const settings = await meta.findOne({ _id: "stall" }, { session });
        const db = settings
          ? {
              rules: settings.rules,
              closed: settings.closed,
              settings: { ...seed(false).settings, ...settings.settings },
            }
          : seed(false);
        const originals = {};
        for (const key of arrays) {
          if (settings) {
            const personal =
              key === "passes" || key === "orders" || key === "users";
            if (
              scope &&
              ((key === "intents" && !scope.intent && !scope.holds) ||
                (staffOnly.includes(key) && !scope.admin) ||
                (personal && key !== "orders" && !scope.admin && !scope.user))
            ) {
              db[key] = [];
              continue;
            }
            let filter = {};
            if (key === "intents" && scope?.intent)
              filter = { _id: scope.intent, "quote.customer": scope.user };
            else if (key === "intents" && scope?.holds)
              filter = { "quote.created": { $gt: Date.now() - HOLD } };
            else if (scope && personal && !scope.admin) {
              if (key === "users") filter = { _id: scope.user };
              else if (key === "passes") filter = { customer: scope.user };
              // Stock, the queue and offer limits depend on everyone's orders.
              // The API only ever returns a customer's own.
              else
                filter = {
                  $or: [
                    // An overnight shift is still on yesterday's date.
                    { date: { $in: [day(), shift(day(), -1)] } },
                    { "coupon.code": { $exists: true } },
                    ...(scope.user ? [{ customer: scope.user }] : []),
                  ],
                };
            }
            db[key] = await mongo
              .collection(key)
              .find(filter, { session, projection: { _id: 0 } })
              .toArray();
          }
          originals[key] = new Map(
            settings && action
              ? db[key].map((v) => [v.id, JSON.stringify(v)])
              : [],
          );
        }
        const result = action ? action(db) : db;
        if (action || !settings) {
          await meta.updateOne(
            { _id: "stall" },
            {
              $inc: { revision: 1 },
              $set: {
                rules: db.rules,
                closed: db.closed,
                settings: db.settings,
              },
            },
            { upsert: true, session },
          );
          for (const key of arrays) {
            const changed = db[key].filter(
              (v) => originals[key].get(v.id) !== JSON.stringify(v),
            );
            if (removable.includes(key)) {
              const kept = new Set(db[key].map((v) => v.id));
              const gone = [...originals[key].keys()].filter(
                (id) => !kept.has(id),
              );
              if (gone.length)
                await mongo
                  .collection(key)
                  .deleteMany({ _id: { $in: gone } }, { session });
            }
            if (changed.length)
              await mongo.collection(key).bulkWrite(
                changed.map((v) => ({
                  replaceOne: {
                    filter: { _id: v.id },
                    replacement: v,
                    upsert: true,
                  },
                })),
                { session },
              );
          }
        }
        return result;
      },
      { readConcern: { level: "snapshot" } },
    ),
  );
}
