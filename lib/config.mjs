// Placeholder keys ship with the project so every feature can be tried. They are
// never treated as real credentials.
export const isDummy = (value) => !value?.trim() || /dummy/i.test(value);

// The config check reports every key. A running site passes messages: false,
// because a stall without WhatsApp keys still takes orders and payments.
export function configIssues(env, { messages = true } = {}) {
  const issues = [];
  if (env.STALL_MODE !== "live")
    issues.push("Set STALL_MODE to live for connected services.");
  for (const key of [
    "MONGODB_URI",
    "GOOGLE_CLIENT_ID",
    "ADMIN_EMAILS",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    ...(messages ? ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"] : []),
  ]) {
    if (!env[key]?.trim()) issues.push("Missing " + key);
    else if (/dummy/i.test(env[key]))
      issues.push("Replace the dummy value of " + key);
  }
  if (!env.SESSION_SECRET || env.SESSION_SECRET.trim().length < 32)
    issues.push("SESSION_SECRET must have at least 32 characters.");
  else if (/dummy/i.test(env.SESSION_SECRET))
    issues.push("Replace the dummy value of SESSION_SECRET");
  if (env.MONGODB_URI && !/^mongodb(\+srv)?:\/\//.test(env.MONGODB_URI))
    issues.push("Invalid MONGODB_URI scheme.");
  if (
    env.ADMIN_EMAILS &&
    !env.ADMIN_EMAILS.split(",").every((x) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim()),
    )
  )
    issues.push("Check the addresses in ADMIN_EMAILS.");
  if (/@example\.(com|net|org)\b/i.test(env.ADMIN_EMAILS || ""))
    issues.push("Replace the placeholder address in ADMIN_EMAILS.");
  try {
    const url = new URL(env.APP_ORIGIN);
    if (
      url.origin !== env.APP_ORIGIN.replace(/\/$/, "") ||
      url.hostname.endsWith(".example") ||
      !(
        url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(url.hostname) &&
          env.RAZORPAY_KEY_ID?.startsWith("rzp_test_"))
      )
    )
      throw Error();
  } catch {
    issues.push(
      "Set APP_ORIGIN to the HTTPS site origin. Loopback HTTP requires Razorpay test keys.",
    );
  }
  if (
    env.RAZORPAY_KEY_SECRET &&
    env.RAZORPAY_KEY_SECRET === env.RAZORPAY_WEBHOOK_SECRET
  )
    issues.push("Use a separate signing secret for the Razorpay webhook.");
  return issues;
}
export function allowedAdmin(email, env = process.env) {
  return (
    !!email &&
    (env.ADMIN_EMAILS || "")
      .split(",")
      .some((entry) => entry.trim().toLowerCase() === email.toLowerCase())
  );
}
export function identity(payload, staff, env = process.env) {
  const email = payload?.email;
  if (payload?.email_verified !== true || !payload.sub || !email) return null;
  if (
    staff &&
    (!allowedAdmin(email, env) ||
      (!email.toLowerCase().endsWith("@gmail.com") && !payload.hd))
  )
    return null;
  return { id: payload.sub, name: payload.name || email, email };
}
