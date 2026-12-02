const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => dependencies[name] ?? require(name));
  return exports;
}

const teams = load("lib/on3Teams.ts");
const parser = load("lib/on3SchoolBoards.ts", { "./on3Teams": teams });
const sources = parser.on3BoardSources("alabama", 2027);
const html = pageProps => `<script type="application/json" id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps } })}</script>`;
const feed = rows => ({ items: rows, totalCount: rows.length });
const row = {
  player: {
    id: 107, name: "Example Player", position: "QB", stars: 4, nationalRank: 59,
    headshotUrl: "https://on3static.com/cdn-cgi/image/width=120/uploads/assets/player.jpg",
  },
  date: "2026-11-21",
};

test("extracts ranked commits, supported headshots and signed status from embedded JSON", () => {
  const result = parser.parseOn3Commits(html({ commits: feed([{ ...row, status: "Signed" }]) }), sources.commits);
  assert.deepEqual(result[0], {
    external_id: "107", player_name: "Example Player", position: "QB", status: "Signed", stars: 4,
    detail: "National #59", announced_on: "2026-11-21", source_url: sources.commits,
    headshot_url: "https://on3static.com/uploads/assets/player.jpg",
  });
});

test("rejects incomplete snapshots and distinguishes a verified empty board", () => {
  for (const input of ["<title>Blocked</title>", html({ commits: [] }), html({
    commits: { ...feed([{ ...row, status: "Signed" }]), hasNextPage: true },
  })]) {
    assert.throws(() => parser.parseOn3Commits(input, sources.commits));
  }
  assert.deepEqual(parser.parseOn3Commits(html({ commits: feed([]) }), sources.commits), []);
});

test("preserves portal statuses and only lists qualifying movement on transfers", () => {
  const snapshot = parser.parseOn3Transfers(html({ transfers: {
    incoming: feed([{ ...row, status: "Committed" }]),
    outgoing: feed([{ ...row, status: "Expected", player: {
      ...row.player, id: 108, headshotUrl: "https://on3static.com/uploads/default-player.jpg",
    } }]),
  } }), sources.transfers, sources.team);
  assert.deepEqual(snapshot.portal.map(item => item.status), ["Committed", "Expected"]);
  assert.equal(snapshot.portal[1].headshot_url, null);
  assert.deepEqual(snapshot.transfers.map(item => item.status), ["In"]);
});

test("maps every configured hub and selects the upcoming class after June", () => {
  const { schools } = load("lib/schools.ts");
  assert.ok(schools.length > 0);
  assert.deepEqual(schools.filter(school => !parser.on3BoardSources(school.slug, 2027)), []);
  assert.equal(parser.on3ClassYear(new Date("2026-12-01T12:00Z")), 2027);
  assert.equal(parser.on3ClassYear(new Date("2027-07-01T03:00Z")), 2027);
});
