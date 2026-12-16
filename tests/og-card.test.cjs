const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("photo share cards leave the bottom band clear for the X title pill", () => {
  const source = fs.readFileSync("lib/og/cards.tsx", "utf8");
  const clearance = Number(source.match(/export const xTitleClearance = (\d+)/)[1]);
  assert.ok(clearance >= 120 && clearance <= 180, `clearance ${clearance} should sit above the X caption without crowding the photo`);
  assert.match(source, /bottom: xTitleClearance/);
});
