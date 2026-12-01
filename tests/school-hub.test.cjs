const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const { outputText } = ts.transpileModule(readFileSync("lib/schoolHub.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const hub = {};
new Function("exports", outputText)(hub);

test("counts Central Time calendar days across a DST change", () => {
  const now = Date.parse("2026-10-31T23:30:00-05:00");
  assert.equal(hub.countdown("2026-10-31T23:50:00-05:00", now), "Today");
  assert.equal(hub.countdown("2026-11-01T20:00:00-06:00", now), "Tomorrow");
  assert.equal(hub.countdown("2026-11-02T07:00:00-06:00", now), "In 2 days");
  assert.equal(hub.formatGameTime("2026-11-02T01:00:00Z"), "7:00 PM CT");
});

test("derives records by sport and season from scored games only", () => {
  const now = Date.parse("2026-11-04T12:00:00Z");
  const past = { sport: "football", season: 2026, starts_at: "2026-10-03T22:00:00Z", school_score: 0, opponent_score: 6 };
  const games = [
    { ...past, season: 2025, starts_at: "2025-10-03T22:00:00Z", school_score: 10 },
    past,
    { ...past, school_score: 14, conference_game: true },
    { ...past, starts_at: "2026-11-11T22:00:00Z", school_score: null, opponent_score: null },
    { ...past, sport: "basketball", school_score: 10 },
  ];
  const football = hub.seasonGames(games, "football", now);
  assert.equal(football.length, 3);
  assert.equal(hub.record(football), "1–1");
  assert.equal(hub.record(football.filter(game => game.conference_game)), "1–0");
  assert.equal(hub.record(hub.seasonGames(games, "basketball", now)), "1–0");
  assert.equal(hub.record([]), undefined);
  assert.equal(hub.isUpcoming(football.at(-1), now), true);
  assert.equal(hub.isUpcoming({ ...past, starts_at: "2026-11-11T22:00:00Z" }, now), false);
});
