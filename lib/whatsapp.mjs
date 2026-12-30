// Sends stall messages through the WhatsApp Cloud API. The demo, and any setup
// still holding dummy keys, only records what would have gone out.
import { randomUUID } from "node:crypto";
import { isDummy } from "./config.mjs";

export const whatsappLive = (env = process.env) =>
  env.STALL_MODE === "live" &&
  !isDummy(env.WHATSAPP_TOKEN) &&
  !isDummy(env.WHATSAPP_PHONE_ID);

function body(message, env) {
  const to = "91" + message.to;
  // Marketing messages must use an approved template outside a 24-hour chat.
  if (env.WHATSAPP_TEMPLATE)
    return {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE,
        language: { code: env.WHATSAPP_TEMPLATE_LANG || "en" },
        components: [
          {
            type: "body",
            parameters: [{ type: "text", text: message.text }],
          },
        ],
      },
    };
  return {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { body: message.text },
  };
}

export async function sendWhatsApp(
  messages,
  env = process.env,
  fetcher = fetch,
) {
  const live = whatsappLive(env);
  const results = [];
  for (const message of messages) {
    let status = "Simulated";
    if (live) {
      try {
        const response = await fetcher(
          "https://graph.facebook.com/v23.0/" +
            env.WHATSAPP_PHONE_ID +
            "/messages",
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + env.WHATSAPP_TOKEN,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body(message, env)),
            signal: AbortSignal.timeout(10000),
          },
        );
        status = response.ok ? "Sent" : "Failed";
      } catch {
        status = "Failed";
      }
    }
    results.push({ ...message, id: randomUUID(), created: Date.now(), status });
  }
  return results;
}
