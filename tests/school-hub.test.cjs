const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { parseFragment } = require("parse5");

const { outputText } = ts.transpileModule(readFileSync("lib/schoolHub.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const hub = {};
new Function("exports", outputText)(hub);

test("the transfers board displays only the current cycle and credits populated entries", () => {
  const { outputText } = ts.transpileModule(readFileSync("components/SchoolHubContent.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const component = {};
  const credit = {};
  new Function("exports", "require", ts.transpileModule(readFileSync("components/On3Credit.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText)(credit, require);
  const placeholder = new Proxy({}, { get: () => () => null });
  new Function("exports", "require", outputText)(component, name => {
    if (name === "@/lib/schoolHub") return hub;
    if (name === "@/components/On3Credit") return credit;
    if (name === "@/components/SchoolBoardList") return { SchoolBoardList: ({ children }) => createElement("ul", null, children) };
    return name.startsWith("@/") ? placeholder : require(name);
  });
  const render = entries => renderToStaticMarkup(createElement(component.SchoolHubContent, {
    school: { slug: "alabama", name: "Alabama", conference: "SEC" },
    data: { entries, games: [], links: [], coaches: [], rankings: [] }, articles: [], now: 0,
  }));
  const ak = { id: "current", board: "transfers", class_year: 2027, player_name: "AK Dear", position: "RB",
    status: "Out", portal_status: "Expected", detail: "No new school yet · expected" };
  const historical = { ...ak, id: "historical", class_year: 2026, player_name: "Previous cycle", portal_status: null };
  const html = render([historical, ak]);
  assert.ok(html.includes("2027 class · 1 player"));
  assert.ok(html.includes("AK Dear"));
  assert.ok(html.includes("RB · OUT · EXPECTED"));
  assert.ok(html.includes("No new school yet · expected"));
  assert.ok(html.includes("On3.com/Rivals"));
  assert.doesNotMatch(html, /Previous cycle|<small>2027 class/);
  const empty = render([historical]);
  assert.ok(empty.includes('hub-board-count">2027 class</p>'));
  assert.ok(empty.includes("No 2027 portal moves yet"));
  assert.doesNotMatch(empty, /On3\.com\/Rivals|<ul>/);
});

test("Next game shows a mapped opponent logo without wrapping the no-logo heading", () => {
  const { outputText } = ts.transpileModule(readFileSync("components/SchoolHubContent.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const component = {};
  const georgia = { slug: "georgia", name: "Georgia" };
  const placeholder = new Proxy({}, { get: () => () => null });
  const stubs = {
    "@/lib/schoolHub": hub,
    "@/lib/schools": { getSchoolBySlug: slug => slug === georgia.slug ? georgia : undefined },
    "@/lib/editorial": { schoolByName: name => name === georgia.name ? georgia : undefined },
    "@/lib/schoolColors": { schoolLogo: slug => slug === georgia.slug ? "/images/schools/georgia.webp" : undefined },
    "@/components/SchoolLogoImage": { SchoolLogoImage: ({ src, alt, width, height }) =>
      createElement("img", { src, alt, width, height }) },
  };
  new Function("exports", "require", outputText)(component, name => stubs[name] ?? (name.startsWith("@/") ? placeholder : require(name)));
  const nextGame = (opponent, opponent_slug = null) => {
    const game = { opponent, opponent_slug, sport: "football", site: "home", starts_at: "2026-09-05T19:00:00Z",
      school_score: null, opponent_score: null };
    const html = renderToStaticMarkup(createElement(component.SchoolHubContent, {
      school: { slug: "alabama", name: "Alabama", conference: "SEC" },
      data: { games: [game], entries: [], links: [], coaches: [], rankings: [] },
      articles: [], now: Date.parse("2026-09-04T12:00:00Z"),
    }));
    const section = html.match(/<section class="hub-card"><h2>Next game<\/h2>(.*?)<\/section>/)?.[1];
    assert.ok(section);
    return section;
  };
  for (const slug of [georgia.slug, null]) {
    assert.match(nextGame("Georgia", slug),
      /<div class="hub-next-matchup"><img (?=[^>]*alt="Georgia logo")(?=[^>]*width="48")(?=[^>]*height="48")(?=[^>]*src="\/images\/schools\/georgia\.webp")[^>]*\/><h3>vs Georgia<\/h3><\/div>/);
  }
  const noLogo = nextGame("Eastern Kentucky");
  assert.match(noLogo, /<\/p><h3>vs Eastern Kentucky<\/h3><p class="hub-meta">/);
  assert.doesNotMatch(noLogo, /<img|hub-next-matchup/);
});

test("shared Record card renders four tiles and keeps rank and standing in the same grid", () => {
  const { outputText } = ts.transpileModule(readFileSync("components/SchoolRecordCard.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const component = {};
  new Function("exports", "require", outputText)(component, name => name === "@/lib/schoolHub" ? hub : require(name));
  const final = { season: 2026, starts_at: "2026-11-01T23:00Z", school_score: 28, opponent_score: 10 };
  const football = { ...final, sport: "football", is_conference_game: true };
  const basketball = { ...final, sport: "basketball", is_conference_game: false };
  const rankings = [
    { sport: "football", season: 2026, poll: "CFP", national_rank: 9 },
    { sport: "basketball", season: 2026, poll: "AP", national_rank: 12 },
    { sport: "basketball", season: 2026, poll: "Standings", conference_name: "SEC", conference_rank: 4 },
  ];
  const render = games => renderToStaticMarkup(createElement(component.SchoolRecordCard, {
    games, rankings, conference: "SEC", now: Date.parse("2026-12-01T12:00Z"),
  }));
  const text = node => node.value ?? node.childNodes.map(text).join("");
  const grids = parseFragment(render([football, basketball])).childNodes[0].childNodes.filter(node => node.tagName === "dl");
  assert.equal(grids.length, 1);
  assert.deepEqual(grids[0].childNodes.map(tile => tile.childNodes.map(text)), [
    ["Football overall", "1–0 CFP #9"], ["Football SEC", "1–0"],
    ["Basketball overall", "1–0 AP #12"], ["Basketball SEC", "0–0"],
  ]);
  assert.doesNotMatch(render([football, basketball, { ...basketball, is_conference_game: true, opponent_score: null }]), /4th in SEC/);
  assert.match(render([football, { ...basketball, is_conference_game: true }]), /1–0<\/span> <small>4th in SEC<\/small>/);
  assert.doesNotMatch(render([football]), /Basketball/);
});

test("counts Central Time calendar days across a DST change", () => {
  const now = Date.parse("2026-10-31T23:30:00-05:00");
  assert.equal(hub.countdown("2026-10-31T23:50:00-05:00", now), "Today");
  assert.equal(hub.countdown("2026-11-01T20:00:00-06:00", now), "Tomorrow");
  assert.equal(hub.countdown("2026-11-02T07:00:00-06:00", now), "In 2 days");
  assert.equal(hub.formatGameTime("2026-11-02T01:00:00Z"), "7:00 PM CT");
});

test("formats a board check in Central Time and omits missing or invalid timestamps", () => {
  assert.equal(hub.formatCheckedAt("2026-12-10T18:05:00Z"), "Checked Dec 10, 12:05 PM CT");
  assert.equal(hub.formatCheckedAt(null), "");
  assert.equal(hub.formatCheckedAt("invalid"), "");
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

test("compact schedule retains the soonest games and fills with the most recent past games", () => {
  const now = Date.parse("2026-11-17T00:00:00Z");
  const games = Array.from({ length: 20 }, (_, i) => ({
    id: i, starts_at: new Date(Date.UTC(2026, 10, i + 1)).toISOString(),
    school_score: i < 16 ? 7 : null, opponent_score: i < 16 ? 3 : null,
  }));
  assert.deepEqual(hub.compactSchedule(games, now).map(game => game.id), games.slice(6).map(game => game.id));
  const allUpcoming = games.map(game => ({ ...game, school_score: null, opponent_score: null }));
  assert.deepEqual(hub.compactSchedule(allUpcoming, Date.UTC(2026, 9, 1)).map(game => game.id),
    games.slice(0, 14).map(game => game.id));
});

test("selects current-season rankings with CFP preference over AP for football", () => {
  const rows = [
    { sport: "football", season: 2026, poll: "Standings", national_rank: 1 },
    { sport: "football", season: 2026, poll: "AP", national_rank: 12 },
    { sport: "football", season: 2026, poll: "CFP", national_rank: 8 },
    { sport: "football", season: 2026, poll: "CFP", national_rank: 10 },
    { sport: "basketball", season: 2026, poll: "AP", national_rank: 15 },
    { sport: "basketball", season: 2025, poll: "AP", national_rank: 7 },
  ];
  assert.equal(hub.currentHubRanking(rows, "football", 2026).national_rank, 8);
  assert.equal(hub.currentHubRanking(rows, "basketball", 2026).national_rank, 15);
  assert.equal(hub.currentHubRanking(rows, "basketball", 2027), undefined);
  assert.equal(hub.currentHubRanking([rows[1], { ...rows[2], national_rank: null }], "football", 2026).national_rank, 12);
  assert.deepEqual([1, 2, 3, 11, 12, 13, 21].map(hub.ordinal), ["1st", "2nd", "3rd", "11th", "12th", "13th", "21st"]);
});

test("normalizes ESPN season labels, final scores and authoritative conference flags", () => {
  const { outputText } = ts.transpileModule(readFileSync("lib/schoolHubEspn.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const espn = {};
  new Function("exports", "require", outputText)(espn, () => ({
    schools: [{ slug: "kentucky", name: "Kentucky", id: 96 }],
    schoolEspnId: school => school.id,
  }));
  const event = { id: "401", date: "2027-01-02T01:00:00Z", competitions: [{
    neutralSite: true, status: { type: { name: "STATUS_FINAL", completed: true } },
    competitors: [
      { team: { id: "333" }, homeAway: "home", score: { value: 0 } },
      { team: { id: "96" }, homeAway: "away", score: "2" },
    ],
  }] };
  const [game] = espn.readSchedule({ events: [event], season: { year: 2027, displayName: "2026-27" } }, "basketball", 333);
  assert.deepEqual([game.external_id, game.season, game.site, game.school_score, game.opponent_score, game.opponent_slug],
    ["401", 2026, "neutral", 0, 2, "kentucky"]);
  assert.equal(game.is_conference_game, null);
  event.competitions[0].conferenceCompetition = true;
  assert.equal(espn.readScoreboard({ events: [event] })[0][1].flag, true);
  assert.equal(espn.scoreboardDay(event.date), "20270101");
  assert.equal(espn.readPolls({ rankings: [{ name: "College Football Playoff Rankings", season: { year: 2026 },
    ranks: [{ current: 3, team: { id: "333" } }] }] }, "football")[0].ranks.get("333"), 3);
});
