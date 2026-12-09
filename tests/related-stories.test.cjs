const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, deps = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  new Function("exports", "require", outputText)(exports, path =>
    Object.hasOwn(deps, path) ? deps[path] : require(path));
  return exports;
}

const paths = load("lib/articlePaths.ts");
const catalog = load("lib/schools.ts");
const editorial = load("lib/editorial.ts", {
  "@/lib/trackerStats": {},
  "@/lib/articleWorkflow": {},
  "@/lib/schools": catalog,
  "@/lib/writers": {},
  "@/lib/pageMetadata": {},
  "@/lib/articlePaths": paths,
  "@/lib/articleCategories": load("lib/articleCategories.ts"),
});
const { pickMoreOnSchool } = load("lib/relatedStories.ts", {
  "@/lib/articlePaths": paths,
  "@/lib/editorial": editorial,
  "@/lib/schools": catalog,
});
const link = ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children);
const cards = load("components/ArticleRecirculation.tsx", {
  "next/link": { default: link },
  "@/components/StoryLabels": { StoryLabels: () => null },
  "@/components/Editorial": {
    EditorialThumbnail: ({ article, className, sizes, priority }) =>
      React.createElement("img", { src: article.image_url, className, sizes, "data-priority": priority, alt: "" }),
  },
  "@/lib/editorial": { ...editorial, editorialDate: date => date },
});
const { ArticleMoreOn } = load("components/ArticleMoreOn.tsx", {
  "next/link": { default: link },
  "@/components/ArticleRecirculation": cards,
});

const story = (slug, day, fields = {}) => ({
  id: slug, slug, title: slug, image_url: "/cover.webp", category: "College Football",
  published_at: `2026-12-${String(day).padStart(2, "0")}T12:00:00Z`, ...fields,
});
const auburn = catalog.getSchoolBySlug("auburn");
const tagged = (slug, day, fields) => story(slug, day, { school: "Auburn", ...fields });
const pick = (overrides = {}) => pickMoreOnSchool({
  current: story("n", 8), school: auburn, schoolStories: [], categoryStories: [], generalStories: [], ...overrides,
});
const slugs = ({ next, more }) => [next, ...more].filter(Boolean).map(({ slug }) => slug);
const render = selection => renderToStaticMarkup(React.createElement(ArticleMoreOn, {
  selection, schoolName: "Auburn", schoolLabels: new Map(),
}));

test("school stories win and the current ID and canonical path are excluded", () => {
  const result = pick({
    schoolStories: [
      tagged("id-match", 8, { id: "n" }), tagged(paths.legacyArticleSlug, 8),
      tagged("one", 7), tagged("two", 6), tagged("three", 5), tagged("four", 4),
    ],
    categoryStories: [story("category", 8)],
    generalStories: [story("latest", 8)],
  });
  assert.deepEqual(slugs(result), ["one", "two", "three", "four"]);
  assert.equal(result.heading, "More on Auburn");
});

test("secondary school aliases count and the pool tops up by category then latest without duplicate paths", () => {
  const secondary = story("secondary", 6, { body: { secondary_school: "WVU" } });
  const result = pick({
    school: catalog.getSchoolBySlug("west-virginia"),
    schoolStories: [tagged("wrong-school", 7), secondary],
    categoryStories: [secondary, story("category", 7), story("category", 6, { id: "duplicate" })],
    generalStories: [story("category", 7), story("latest", 7), story("last", 6)],
  });
  assert.deepEqual(slugs(result), ["secondary", "category", "latest", "last"]);
  assert.equal(result.heading, "More College Football");
});

test("next takes the newest strictly older school story, otherwise the newest candidate", () => {
  const newer = tagged("newer", 10);
  const equal = tagged("equal", 8);
  assert.equal(pick({ schoolStories: [newer, equal, tagged("older", 4), tagged("closest", 7)] }).next.slug, "closest");
  assert.equal(pick({ schoolStories: [equal, newer], categoryStories: [story("newest", 11)] }).next.slug, "newest");
});

test("an empty result renders nothing", () => {
  const result = pick();
  assert.equal(result.next, undefined);
  assert.deepEqual(result.more, []);
  assert.equal(render(result), "");
});

test("only catalog schools receive a hub link", () => {
  assert.equal(pick().hubHref, "/schools/auburn");
  const result = pick({ school: { slug: "unknown", name: "Unknown" }, categoryStories: [story("category", 7)] });
  assert.equal(result.hubHref, undefined);
  assert.equal(result.heading, "More College Football");
  assert.doesNotMatch(render(result), /Visit the/);
  assert.equal(pick({ school: undefined, generalStories: [story("latest", 7)] }).heading, "Latest from Top Tier");
});

test("the section renders one next card, up to three smaller links, and correctly sized images without priority", () => {
  const result = pick({ schoolStories: ["one", "two", "three", "four", "five"].map((slug, i) => tagged(slug, 7 - i)) });
  const html = render(result);
  assert.match(html, /class="editorial-section more-on" aria-labelledby="more-on-heading"/);
  assert.match(html, /href="\/schools\/auburn">Visit the Auburn hub/);
  assert.match(html, /href="\/articles\/one"[^>]*data-more-on="next"[^>]*>.*Next story/);
  for (const slug of ["two", "three", "four"]) {
    assert.match(html, new RegExp(`href="/articles/${slug}"[^>]*data-more-on="more"`));
  }
  assert.equal((html.match(/data-more-on="more"/g) ?? []).length, 3);
  assert.equal((html.match(/sizes="112px"/g) ?? []).length, 3);
  assert.match(html, /sizes="\(max-width: \d+px\) .*px"/);
  assert.doesNotMatch(html, /priority|href="\/articles\/five"/);
  assert.equal((render(pick({ schoolStories: [tagged("one", 7)] })).match(/data-more-on=/g) ?? []).length, 1);
});
