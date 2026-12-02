const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");
const fixtures = require("./fixtures/school-hub-espn.json");

const teams = [
  { slug: "auburn", name: "Auburn", id: 2 },
  { slug: "clemson", name: "Clemson", id: 228 },
  { slug: "alabama", name: "Alabama", id: 333 },
];
function load(file, imports = {}, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(
    exports, name => Object.hasOwn(imports, name) ? imports[name] : require(name), ...Object.values(globals),
  );
  return exports;
}
const hub = load("lib/schoolHub.ts");
const espn = load("lib/schoolHubEspn.ts", {
  "@/lib/schools": { schools: teams, schoolEspnId: school => school.id },
});

test("maps ESPN's 2026–27 basketball season and publishes only completed score pairs", () => {
  assert.equal(espn.seasonStart({ displayName: "2026-27", year: 2027 }, "basketball"), 2026);
  assert.equal(espn.seasonStart({ year: 2027 }, "basketball"), 2026);
  const feed = structuredClone(fixtures.basketballScoreboard);
  const read = () => espn.readScoreboardGames(feed, "basketball").map(([id, game]) =>
    [id, game.season, game.school_score, game.opponent_score, game.status]);
  assert.deepEqual(read(), [
    ["2", 2026, 76, 51, "STATUS_FINAL"],
    ["228", 2026, 51, 76, "STATUS_FINAL"],
  ]);
  feed.events[0].competitions[0].competitors[1].score = null;
  assert.ok(read().every(([, , own, opponent]) => own === null && opponent === null));
  feed.events[0].competitions[0].competitors[1].score = "51";
  feed.events[0].competitions[0].status.type = { name: "STATUS_IN_PROGRESS", completed: false };
  assert.ok(read().every(([, , own, opponent]) => own === null && opponent === null));
});

test("a school dropping out of an ESPN poll gets a public null-rank upsert", () => {
  const [poll] = espn.readPolls(fixtures.basketballPoll, "basketball");
  const [auburn, , alabama] = espn.pollRows(teams, "basketball", poll, "2026-12-02T11:00:00Z");
  assert.deepEqual(auburn, {
    school_slug: "auburn", sport: "basketball", season: 2026, poll: "AP",
    national_rank: null, updated_at: "2026-12-02T11:00:00Z", is_public: true,
  });
  assert.equal(alabama.national_rank, 24);
});

test("the recent cron writes a scoreboard final into a pending game even when one poll feed fails", async () => {
  const pending = {
    school_slug: "auburn", sport: "basketball", season: 2026, external_id: null,
    starts_at: "2026-12-02T00:00:00Z", opponent: "Clemson", opponent_slug: "clemson",
  };
  const saves = [], rankings = [], revalidated = [], requests = [];
  const query = {
    select: () => query, gte: () => query, lte: () => query,
    or: () => Promise.resolve({ data: [pending] }),
  };
  const db = {
    from(table) {
      if (table === "school_hub_games") return query;
      assert.equal(table, "school_hub_rankings");
      return { upsert(rows, options) { rankings.push({ rows, options }); return {}; } };
    },
    async rpc(name, batch) {
      assert.equal(name, "sync_school_hub_games");
      saves.push(batch);
      const matched = batch.hub_slug === "auburn";
      return { data: { inserted: matched ? 0 : 1, updated: matched ? 1 : 0, finals: 1, conflicts: [] } };
    },
  };
  class FixedDate extends Date {
    static now() { return Date.parse("2026-12-02T11:00:00Z"); }
  }
  const route = load("app/api/cron/sync-school-hubs/route.ts", {
    "@/lib/schoolHubEspn": espn,
    "@/lib/schoolHub": hub,
    "@supabase/supabase-js": { createClient: () => db },
    "next/cache": { revalidatePath: slug => revalidated.push(slug) },
  }, {
    process: { env: { CRON_SECRET: "test-secret", NEXT_PUBLIC_SUPABASE_URL: "http://local.test", SUPABASE_SERVICE_ROLE_KEY: "test-key" } },
    Date: FixedDate,
    console: { error() {} },
    setTimeout: fn => queueMicrotask(fn),
    fetch: async input => {
      const url = new URL(input);
      requests.push(url.pathname);
      const basketball = url.pathname.includes("/basketball/");
      if (url.pathname.endsWith("/rankings")) {
        return basketball ? Response.json(fixtures.basketballPoll) : new Response(null, { status: 503 });
      }
      if (url.pathname.endsWith("/standings")) {
        return Response.json(basketball ? fixtures.basketballStandings : fixtures.footballStandings);
      }
      assert.ok(url.pathname.endsWith("/scoreboard"), url.pathname);
      return Response.json(basketball && url.searchParams.get("dates") === "20261201"
        ? fixtures.basketballScoreboard : { events: [] });
    },
  });
  const url = "http://local.test/api/cron/sync-school-hubs?mode=recent";
  assert.equal((await route.GET(new Request(url))).status, 401);
  assert.deepEqual(requests, []);
  const response = await route.GET(new Request(url, { headers: { authorization: "Bearer test-secret" } }));
  assert.equal(response.status, 200);
  const summary = await response.json();
  assert.deepEqual(summary.bySport, {
    football: { finalsWritten: 0, pollRowsUpserted: 0, standingsRowsUpserted: 1 },
    basketball: { finalsWritten: 2, pollRowsUpserted: 3, standingsRowsUpserted: 1 },
  });
  assert.deepEqual(summary.errors, ["football rankings: ESPN HTTP 503"]);
  assert.equal(saves[0].hub_slug, "auburn");
  assert.deepEqual(saves[0].games.map(game => [game.school_score, game.opponent_score, game.status]), [[76, 51, "STATUS_FINAL"]]);
  assert.ok(rankings.every(({ rows, options }) =>
    options.onConflict === "school_slug,sport,season,poll" && rows.every(row => row.is_public === true && row.season === 2026)));
  assert.ok(rankings.some(({ rows }) => rows.some(row => row.poll === "Standings" && row.conference_rank === 8 && row.conference_name === "SEC")));
  assert.ok(rankings.some(({ rows }) => rows.some(row => row.sport === "basketball" && row.poll === "Standings" && row.conference_rank === null)));
  assert.deepEqual(revalidated.sort(), ["/schools/alabama", "/schools/auburn", "/schools/clemson"]);
});
