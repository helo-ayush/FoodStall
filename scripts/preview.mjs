import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import nextEnv from "@next/env";
import { configIssues } from "../lib/config.mjs";
nextEnv.loadEnvConfig(process.cwd(), true);
const demo = !process.env.STALL_MODE || process.env.STALL_MODE === "demo";
if (!demo && configIssues(process.env, { messages: false }).length) {
  console.error(configIssues(process.env, { messages: false }).join("\n"));
  process.exit(1);
}
const root = fileURLToPath(new URL("../", import.meta.url));
const host =
  !demo && new URL(process.env.APP_ORIGIN).hostname === "localhost"
    ? "localhost"
    : "127.0.0.1";
const port = 3000;
const origin = "http://" + host + ":" + port;
const api = origin + "/api/stall";

async function ready(timeout) {
  try {
    const response = await fetch(api, {
      signal: AbortSignal.timeout(timeout),
      redirect: "error",
    });
    if (!response.ok) return false;
    const data = await response.json();
    return (
      data.demo === demo &&
      Array.isArray(data.plans) &&
      Array.isArray(data.rules) &&
      Array.isArray(data.products)
    );
  } catch {
    return false;
  }
}

function launch() {
  for (const url of [origin + "/admin", origin + "/"]) {
    console.log(url);
    if (process.platform === "win32" && !process.argv.includes("--no-open")) {
      const open = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
        windowsHide: true,
        stdio: "ignore",
      });
      open.on("error", () =>
        console.log("Open the address above in your browser."),
      );
      open.unref();
    }
  }
}

if (await ready(1200)) {
  console.log("Daily Routine is already running.");
  launch();
} else {
  console.log(
    "Opening Daily Routine. Leave this window open while you browse. Press Ctrl+C to stop.",
  );
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "dev",
      "--webpack",
      "--hostname",
      host,
      "--port",
      String(port),
    ],
    {
      cwd: root,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: "inherit",
    },
  );
  const exited = once(server, "exit");
  let loaded = false;
  for (let i = 0; i < 25 && server.exitCode === null; i++) {
    await delay(500);
    if (await ready(3500)) {
      loaded = true;
      break;
    }
  }
  if (loaded) launch();
  else if (server.exitCode === null)
    console.log(
      "Still waiting for the server. Try opening " +
        origin +
        " in your browser.",
    );
  const [status] = await exited;
  process.exitCode = status ?? 0;
}
