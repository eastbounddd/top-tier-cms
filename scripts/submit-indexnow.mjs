#!/usr/bin/env node
/**
 * Submit every published article URL from the live sitemap to IndexNow once.
 *
 * Deploy this change first so https://www.toptierstate.net/<key>.txt is live,
 * then from a machine that has the production cron secret:
 *
 *   CRON_SECRET=... node scripts/submit-indexnow.mjs
 *   CRON_SECRET=... node scripts/submit-indexnow.mjs https://www.toptierstate.net
 *
 * CRON_SECRET is the same value Vercel sends as `Authorization: Bearer …`
 * on cron jobs. Owners and editors can also POST /api/admin/indexnow in the
 * browser while signed in to the dashboard.
 */

const site = (process.argv[2] || process.env.SITE_URL || "https://www.toptierstate.net").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("Set CRON_SECRET to the production cron secret.");
  process.exit(1);
}

const response = await fetch(`${site}/api/admin/indexnow`, {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
});
const text = await response.text();
console.log(response.status);
console.log(text);
if (!response.ok) process.exit(1);
