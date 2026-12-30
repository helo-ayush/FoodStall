# Daily Routine

A website for one vegetarian food stall: customers order from their phone to eat at the stall or take away, and the owner runs the kitchen, the counter and the menu from the same app. No home delivery. Built with Next.js, React, MongoDB, Google Identity Services, Razorpay and the WhatsApp Cloud API. The currency is INR. Daily boundaries use India Standard Time.

It ships with dummy keys, so everything can be tried on one computer: sign-in, payments and WhatsApp messages are stand-ins until real keys are set.

## Try the local app

Use Node 22.13+ or Node 24 with npm. On Windows, double-click `Start-Daily-Routine.cmd` in the project folder. It installs missing packages on the first run, starts the Next.js development server on the loopback interface and opens the [menu](http://127.0.0.1:3000/) and [admin](http://127.0.0.1:3000/admin) in two tabs. Keep its terminal open. Press Ctrl+C there to stop it. The launcher reads .env.local when present and otherwise starts a local demo. A hosted configuration with an HTTPS origin belongs on that host. For a local connected test, use Razorpay test keys with the exact local origin.

For a manual start, run `npm install` in a fresh copy, then run `npm run dev -- --hostname 127.0.0.1`. Customer and staff demo logins are independent even in the same browser. Both tabs share menu, order and membership records.

Leave the environment file unset for this local demo. Customer checkout and the staff sign-in page each provide a demo login. Payment is simulated. The demo stores orders, users, plans, settings and uploads in the local .data folder. A server restart can sign you out without losing records. To start again, stop the local server and rename .data to a backup name. On your own computer the demo answers to localhost or 127.0.0.1 only, apart from the Vercel preview below. Never proxy it to a public host: the check reads the Host header, which a proxy can rewrite. `npm run dev` and `npm start` listen on this computer only.

## Preview it on Vercel

Import the repository into Vercel and deploy. No environment variables are needed: without STALL_MODE=live the site runs as the demo, with simulated sign-in, payment and WhatsApp.

It is a preview, not a stall. Anyone with the link can open the owner side, so do not type real phone numbers into it. Orders and changes are kept in Vercel's temporary folder: they go back to the sample data after a quiet spell or a new deployment, and two visitors may briefly see different data.

## What the customer gets

- A menu with photos, search, categories and offers. Adding a dish asks for its extras and any written request.
- The bag asks **eat here or takeaway** before the order is placed, and shows the packing charge.
- Pay online or at the counter, get a token number and follow it under **My orders**.
- A **meal pass**: prepaid food for a number of days, collected within a daily pickup window.
- One profile page with rewards, the optional WhatsApp number and the offers switch.
- A token screen at `/board` for a TV or tablet. It fills the screen and never scrolls; use its Full screen button.

## Run the stall (`/admin`)

- **Today:** money collected, orders, what is still to be paid, sales by hour, top sellers, a printable summary and an orders CSV.
- **Kitchen:** orders move from New to Cooking to Ready to handed over. Past orders are searchable.
- **Billing:** ring up a walk-in with extras, eat here or takeaway, cash, UPI or card, or sell a meal pass.
- **Menu:** photos, price and offer price, category, Hindi name, minutes to make, how many are made a day, labels, allergens and written requests. Each dish has its own takeaway packing rule: the stall default, free, per piece, once per dish, a percentage, or eat here only.
- **Extras:** the questions asked when a dish is added, their choices and prices, and which dishes ask them.
- **Offers:** codes with limits and dates, a banner on the menu, and messages to customers who agreed to receive them.
- **Customers** and **Passes:** contacts, history, loyalty level and daily pickups.
- **Settings:** stall details and logo, opening hours, eat here and takeaway switches, table numbers, default packing, carry bag and packing cap, phone order limits, payment methods, loyalty levels and a QR poster.

## Configure the hosted application

1. Run `npm run setup` once when you are ready to connect the provider accounts. This creates .env.local with independent, random session and webhook secrets and leaves any existing file untouched. Fill the other fields listed in .env.example. Keep .env.local private. Set STALL_MODE to live for connected services, including tests with Razorpay test credentials. Set APP_ORIGIN to the exact HTTPS site origin. Put these variables in the server environment of your host and restart after changes. Run `npm run check:config` to catch missing or malformed fields. This check does not contact external services.
2. Set MONGODB_URI and MONGODB_DB for a MongoDB replica set or Atlas cluster that supports transactions. Use a database user with read/write access to the selected database. The hosted database starts empty with default loyalty rules. Populate products and plans in the admin area. Demo transactions never migrate.
3. Create a Google OAuth web client and register the HTTPS origin under authorized JavaScript origins. Set GOOGLE_CLIENT_ID and a comma-separated ADMIN_EMAILS list of trusted Gmail or Google Workspace accounts. Sign in to the admin and the shop separately. The server rechecks the allowlist for each staff request. The server verifies the Google ID token before creating an HTTP-only session. Admin privileges are checked on the server. Rotate SESSION_SECRET to invalidate existing sessions immediately when removing staff.
4. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET. Start with test credentials. Enable automatic capture, configure the payment.captured event to POST to the site's /api/stall endpoint and put the webhook signing secret in RAZORPAY_WEBHOOK_SECRET. Server-side verification checks the payment, order, currency and amount. Checkout and webhook confirmation share an idempotent fulfillment path. If checkout is interrupted, the same browser remembers the provider order ID for that account. Returning to the shop triggers a status check. Check payment retrieves an existing receipt or looks up captured payments. An authorization alone never issues a token. If a payment is still pending, check your orders and the provider dashboard before trying another charge. Use a publicly reachable HTTPS endpoint for webhook testing. A local-only server cannot receive provider webhooks.
5. For WhatsApp, set WHATSAPP_TOKEN and WHATSAPP_PHONE_ID from the WhatsApp Cloud API, and WHATSAPP_TEMPLATE with a message template that Meta has approved for promotions. Until then messages are only simulated.
6. Run `npm test`, `npm run build` and `npm start` (on a host that must be reachable from other machines, `npm start -- --hostname 0.0.0.0`). Verify customer and staff logins, payment capture, signed webhook retries, order status, logo upload and daily collections in staging before taking money. Use a separate database for staging. Switch to live Razorpay keys and the corresponding webhook only after verification.

## Staging checks

- Start with a separate database. Add a low-price test dish, a launch, an offer and a meal plan. Confirm a customer sees only the active listings.
- Sign in with an allowed staff account and a separate customer account. Check the contact prompt, including the option to skip.
- Use a Razorpay test payment for a dish. Compare the amount and daily token on both sides. Retry the captured webhook and confirm the queue has only one matching token. Complete that token and check customer history and loyalty.
- Close the checkout without paying and confirm the basket can be used again. Verify the interrupted checkout recovery with a captured test order.
- Buy a test pack, confirm its dates, tick a pickup on a valid day and check the member history. Verify the closure credit and reversal on an eligible day before any pickups.
- Open Settings and check a logo upload after a restart. Check the mobile layout at the stall before sharing the URL.

## Operational scope

The app targets one small stall. The admin view reads full order history. Add pagination and aggregated reporting as volume grows. Use HTTPS and configure hosting limits for API traffic and uploads. Back up MongoDB. Staff handle disputes and any exceptional refunds outside the app. There is no delivery and no automatic recurring billing. WhatsApp numbers are not verified.

The included photos are generated examples. Replace them with actual stall products and check prices, ingredients and allergen notes before launch.
