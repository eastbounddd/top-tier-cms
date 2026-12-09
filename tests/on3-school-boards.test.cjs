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
const html = (list, pagination = { count: list.length, pageCount: 1, limit: 300 }) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { playerList: { list, pagination } } } })}</script>`;
const alabama = { key: 1867, name: "Alabama" };
const auburn = { key: 2011, name: "Auburn" };
const player = {
  key: 107, fullName: "Example Player", slug: "example-player-107", position: { abbr: "RB" },
  defaultAsset: { assetType: "Image", domain: "on3static.com", source: "/uploads/assets/player.jpg" },
};
const row = {
  player, rating: { consensusStars: 4, stars: 3 },
  status: { type: "Expected", transferredAsset: alabama, committedAsset: null, date: "2026-11-21T00:00:00Z" },
  organizationHistory: [{ team: alabama }],
};
const commits = body => parser.parseOn3Commits(body, sources.commits, sources.team);
const transfers = list => parser.parseOn3Transfers(html(list), sources.transfers, sources.team);

test("reads the real playerList shape, strips other schools' commits and validates assets", () => {
  const signed = { ...row, status: { ...row.status, type: "Signed", committedAsset: alabama } };
  const ignored = { ...signed, status: { ...signed.status, committedAsset: auburn } };
  const verbal = {
    ...row, player: { ...player, key: 108, defaultAsset: { ...player.defaultAsset, domainOverride: "other.example" } },
    status: { ...signed.status, type: "Committed" },
  };
  assert.deepEqual(commits(html([signed, ignored, verbal])), [{
    external_id: "107", player_name: "Example Player", position: "RB", status: "Signed", stars: 4,
    detail: null, announced_on: "2026-11-21", source_url: sources.commits,
    headshot_url: "https://on3static.com/uploads/assets/player.jpg",
  }, {
    external_id: "108", player_name: "Example Player", position: "RB", status: "Verbal", stars: 4,
    detail: null, announced_on: "2026-11-21", source_url: sources.commits, headshot_url: null,
  }]);
});

test("rejects missing, partial or paginated playerList payloads while allowing verified empty results", () => {
  for (const input of ["<title>Blocked</title>", html([], {}), html([row], { count: 2, pageCount: 1 }),
    html([row], { count: 1, pageCount: 2 })]) assert.throws(() => commits(input));
  assert.deepEqual(commits(html([])), []);
});

test("accepts zero pages only for a verified empty collection", () => {
  const parseTransfers = body => parser.parseOn3Transfers(body, sources.transfers, sources.team);
  const empty = html([], { count: 0, pageCount: 0, limit: 300 });
  assert.deepEqual(commits(empty), []);
  assert.deepEqual(parseTransfers(empty), { portal: [], transfers: [] });
  for (const invalid of [html([row], { count: 1, pageCount: 0 }), html([], { count: 1, pageCount: 0 })]) {
    for (const parse of [commits, parseTransfers]) {
      assert.throws(() => parse(invalid), /missing a verified total or is paginated/);
    }
  }
});

test("skips undated commits and transfers with a warning and retains dated players", () => {
  const undated = { ...row, player: { ...player, key: 108, fullName: "Undated Player" },
    status: { ...row.status, date: null, transferEntered: null } };
  const signed = entry => ({ ...entry, status: { ...entry.status, type: "Signed", committedAsset: alabama } });
  const commitWarnings = [];
  assert.deepEqual(parser.parseOn3Commits(html([signed(undated), signed(row)]), sources.commits, sources.team, commitWarnings),
    commits(html([signed(row)])));
  assert.deepEqual(commitWarnings, ["Skipped On3 commit without an announcement date: Undated Player"]);
  const transferWarnings = [];
  assert.deepEqual(parser.parseOn3Transfers(html([undated, row]), sources.transfers, sources.team, transferWarnings), transfers([row]));
  assert.deepEqual(transferWarnings, ["Skipped On3 transfer without an announcement date: Undated Player"]);
  const badDate = { ...row, status: { ...row.status, date: "2026-02-30" } };
  assert.throws(() => commits(html([signed(badDate)])), /valid announcement date/);
  assert.throws(() => transfers([badDate]), /valid announcement date/);
});

test("refuses non-On3 hosts and non-HTTPS URLs without issuing a request", async () => {
  let requests = 0;
  const { fetchOn3Html } = load("lib/on3Fetch.ts", { "node:https": { default: {
    request() { requests++; throw new Error("Unexpected request"); },
  } } });
  for (const url of ["https://example.com/", "http://www.on3.com/"]) {
    await assert.rejects(fetchOn3Html(url), /Refusing to fetch a non-On3 URL/);
  }
  assert.equal(requests, 0);
});

test("portal progress keeps the same transfer identity and updates the detail", () => {
  // The RPC adopts an unlinked seed row by school, board, class, normalized name and direction.
  // Subsequent snapshots update that row by the stable external_id under the same school, board and class.
  const states = [
    ["Expected", null, "Expected", "No new school yet · expected"],
    ["Entered", null, "Entered", "No new school yet · entered"],
    ["Committed", auburn, "Committed", "To Auburn · committed"],
    ["Signed", auburn, "Committed", "To Auburn · committed"],
    ["Enrolled", auburn, "Committed", "To Auburn · enrolled"],
    ["Withdrawn", null, "Withdrawn", "Withdrew from the portal, staying at Alabama"],
  ];
  for (const [type, committedAsset, portalStatus, detail] of states) {
    const movement = transfers([{ ...row, status: { ...row.status, type, committedAsset, transferEntered: "2026-11-18T00:00:00Z" } }]);
    const [entry] = movement.transfers;
    const [portal] = movement.portal;
    assert.equal(movement.transfers.length, 1);
    assert.deepEqual([entry.external_id, entry.status, entry.portal_status, entry.detail, entry.announced_on],
      ["107", "Out", portalStatus, detail, "2026-11-18"]);
    assert.equal(portal.status, portalStatus);
    assert.equal("portal_status" in portal, false);
  }
});

test("incoming transfer uses the previous school and falls back to standalone stars", () => {
  const result = transfers([{
    ...row, rating: { stars: 3 }, status: { ...row.status, type: "Enrolled", transferredAsset: auburn, committedAsset: alabama },
  }]);
  const [entry] = result.transfers;
  assert.deepEqual([entry.status, entry.portal_status, entry.detail, entry.stars], ["In", "Committed", "From Auburn · enrolled", 3]);
});

test("maps every configured hub and selects the upcoming class after June", () => {
  const { schools } = load("lib/schools.ts");
  assert.ok(schools.length > 0);
  assert.deepEqual(schools.filter(school => !parser.on3BoardSources(school.slug, 2027)), []);
  assert.equal(parser.on3ClassYear(new Date("2026-12-01T12:00Z")), 2027);
  assert.equal(parser.on3ClassYear(new Date("2027-07-01T03:00Z")), 2027);
});
