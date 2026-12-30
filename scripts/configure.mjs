import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { configIssues } from "../lib/config.mjs";
import nextEnv from "@next/env";
if (process.argv.includes("--init")) {
  const path = ".env.local";
  const secret = () => randomBytes(32).toString("hex");
  // Whole lines are replaced so a placeholder is never left in front of a secret.
  const template = (await readFile(".env.example", "utf8"))
    .replace(/^SESSION_SECRET=.*$/m, "SESSION_SECRET=" + secret())
    .replace(
      /^RAZORPAY_WEBHOOK_SECRET=.*$/m,
      "RAZORPAY_WEBHOOK_SECRET=" + secret(),
    );
  try {
    await writeFile(path, template, { flag: "wx", mode: 0o600 });
    console.log(
      "Created .env.local with private session and webhook secrets. Fill in the remaining values and register the webhook secret in Razorpay.",
    );
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    console.log("Kept existing .env.local unchanged.");
  }
} else {
  nextEnv.loadEnvConfig(process.cwd(), false);
  const issues = configIssues(process.env);
  if (issues.length) {
    console.error(issues.join("\n"));
    process.exitCode = 1;
  } else
    console.log(
      "Configuration fields present. Provider connections still need a staging test.",
    );
}
