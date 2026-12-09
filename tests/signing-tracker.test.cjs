const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

function load(file, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => imports[name] ?? require(name));
  return exports;
}

const hub = load("lib/schoolHub.ts");
const editorial = { editorialDate: () => "Dec 1, 2026 at 8:00 AM CST", itemList: () => ({}) };
const tracker = load("lib/signingTracker.ts", { "@/lib/editorial": editorial, "@/lib/schoolHub": hub });
const year = hub.SIGNING_CLASS_YEAR;
const schools = [
  { slug: "alabama", name: "Alabama", conference: "SEC" },
  { slug: "clemson", name: "Clemson", conference: "ACC" },
  { slug: "duke", name: "Duke", conference: "ACC" },
  { slug: "georgia", name: "Georgia", conference: "SEC" },
  { slug: "purdue", name: "Purdue", conference: "Big Ten" },
];
const entry = (id, school_slug, status, fields = {}) => ({
  id, school_slug, status, class_year: year, board: "recruiting", player_name: `Player ${id}`,
  position: "QB", stars: 4, detail: "Test detail", announced_on: "2026-12-01", last_seen_at: null, ...fields,
});

test("counts recruiting rows in the signing class, ignores unknown schools, and sorts by signed, total, then name", () => {
  const rows = [
    entry("1", "alabama", "Signed"), entry("2", "clemson", "Signed"), entry("3", "duke", "Signed"),
    entry("4", "clemson", "Verbal"), entry("5", "duke", "Verbal"), entry("6", "georgia", "Verbal"),
    entry("7", "typo", "Signed"), entry("8", "purdue", "Signed", { class_year: year - 1 }),
    entry("9", "purdue", "Signed", { board: "transfers" }), entry("10", "purdue", "Entered"),
  ];
  const result = tracker.buildSigningTracker(rows, schools);
  assert.deepEqual(result.totals, { signed: 3, verbal: 3, schoolsWithSignees: 3 });
  assert.deepEqual(result.conferences, ["ACC", "SEC"]);
  assert.deepEqual(result.bySchool.map(({ slug, signed, verbal, total, latestOn }) => [slug, signed, verbal, total, latestOn]), [
    ["clemson", 1, 1, 2, "2026-12-01"], ["duke", 1, 1, 2, "2026-12-01"],
    ["alabama", 1, 0, 1, "2026-12-01"], ["georgia", 0, 1, 1, "2026-12-01"],
  ]);
});

test("orders recent entries by On3 date and descending ID and finds the latest known sync", () => {
  const result = tracker.buildSigningTracker([
    entry("01", "alabama", "Signed", { last_seen_at: "2026-12-01T12:00:00Z" }),
    entry("03", "alabama", "Verbal", { announced_on: "2026-11-30", last_seen_at: "2026-12-02T12:00:00Z" }),
    entry("02", "duke", "Signed", { last_seen_at: "2026-12-02T08:00:00-06:00" }),
    entry("04", "typo", "Signed", { last_seen_at: "2026-12-03T12:00:00Z" }),
  ], schools);
  assert.deepEqual(result.recent.map(({ id, name, slug, conference }) => [id, name, slug, conference]), [
    ["02", "Duke", "duke", "ACC"], ["01", "Alabama", "alabama", "SEC"], ["03", "Alabama", "alabama", "SEC"],
  ]);
  assert.equal(result.lastSyncedAt, "2026-12-02T08:00:00-06:00");
  assert.equal(tracker.buildSigningTracker([entry("1", "duke", "Signed")], schools).lastSyncedAt, null);
});

function fakeDb(failedFrom = -1) {
  const calls = [];
  const db = {
    from(table) { calls.push(["table", table]); return this; },
    select(columns) { calls.push(["select", columns]); return this; },
    eq(...args) { calls.push(["eq", ...args]); return this; },
    in(...args) { calls.push(["in", ...args]); return this; },
    order(...args) { calls.push(["order", ...args]); return this; },
    async range(from, to) {
      calls.push(["range", from, to]);
      if (from === failedFrom) return { error: { message: "fixture page failed" } };
      const count = Math.min(1000, 2037 - from);
      return { data: Array.from({ length: count }, (_, i) => entry(String(from + i), "alabama", "Signed")) };
    },
  };
  return { db, calls };
}

test("queries only public recruiting statuses in the class and exhausts 1000 + 1000 + 37 rows", async () => {
  const { db, calls } = fakeDb();
  assert.equal((await tracker.loadSigningClass(db)).length, 2037);
  assert.equal(calls[0][1], "school_hub_board_entries");
  assert.deepEqual(calls.filter(call => ["eq", "in"].includes(call[0])), [
    ["eq", "board", "recruiting"], ["eq", "class_year", year], ["in", "status", ["Signed", "Verbal"]], ["eq", "is_public", true],
  ]);
  assert.deepEqual(calls.filter(call => call[0] === "order"), [
    ["order", "announced_on", { ascending: false }], ["order", "id", { ascending: false }],
  ]);
  assert.deepEqual(calls.filter(call => call[0] === "range"), [
    ["range", 0, 999], ["range", 1000, 1999], ["range", 2000, 2999],
  ]);
  for (const from of [0, 1000, 2000]) await assert.rejects(tracker.loadSigningClass(fakeDb(from).db), /fixture page failed/);
});

async function renderPage(entries) {
  const link = { default: ({ href, children }) => createElement("a", { href }, children), __esModule: true };
  const credit = load("components/On3Credit.tsx");
  const rows = load("components/SigningTrackerRows.tsx", { "@/lib/schoolHub": hub, "next/link": link });
  const explorer = load("components/SigningTrackerExplorer.tsx", {
    "@/components/On3Credit": credit, "@/components/SigningTrackerRows": rows, "@/lib/schoolHub": hub, "next/link": link,
  });
  let actualProps;
  const page = load(`app${hub.SIGNING_TRACKER_PATH}/page.tsx`, {
    "next/link": link, "@/components/Editorial": { JsonLd: () => null },
    "@/components/Header": { Header: () => null }, "@/components/Footer": { Footer: () => null },
    "@/components/SigningTrackerRows": rows,
    "@/components/SigningTrackerExplorer": { SigningTrackerExplorer(props) {
      actualProps = props;
      return createElement(explorer.SigningTrackerExplorer, props);
    } },
    "@/lib/editorial": editorial, "@/lib/schools": { schools },
    "@/lib/schoolHub": hub, "@/lib/pageMetadata": { pageMetadata: () => ({}) },
    "@/lib/signingTracker": { ...tracker, loadSigningClass: async () => entries },
    "@/lib/structuredData": { breadcrumbSchema: () => ({}) },
  });
  const html = renderToStaticMarkup(await page.default());
  return { html, actualProps };
}

test("SSR shows the first 50 signed rows, On3 credit and hub links with no class ranking claims", async () => {
  const entries = [
    ...Array.from({ length: 601 }, (_, i) => entry(String(i), "alabama", "Verbal", { announced_on: "2026-12-02" })),
    ...Array.from({ length: 51 }, (_, i) => entry(String(i).padStart(3, "0"), "duke", "Signed")),
  ];
  const { html, actualProps } = await renderPage(entries);
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  assert.match(html, new RegExp(`<h1>${year} Early Signing Period Tracker</h1>`));
  assert.equal((html.match(/class="signing-player"/g) ?? []).length, 50);
  assert.match(html, /Showing 50 of 51 signees/);
  assert.equal((html.match(/On3\.com\/Rivals<\/a>/g) ?? []).length, 2);
  assert.match(html, /href="\/schools\/duke#hub-boards"/);
  assert.doesNotMatch(html, /ranking|No\. 1 class/i);
  assert.equal(actualProps.entries.length, 600);
  assert.ok(actualProps.entries.every(row => row.status === "Verbal"));
  assert.deepEqual(Object.keys(actualProps.entries[0]).sort(), [
    "announced_on", "detail", "id", "player_name", "position", "school_slug", "stars", "status",
  ]);
});

test("SSR renders an empty-state message without a synthetic timestamp when no rows exist", async () => {
  const { html } = await renderPage([]);
  assert.match(html, /no signees yet/i);
  assert.match(html, /5 hub schools have no On3 recruiting entries yet/);
  assert.doesNotMatch(html, /ranking|No\. 1 class|Last synced|class="signing-player"/i);
});
