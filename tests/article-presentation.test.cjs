const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(file, resolveImport = require) {
  const exported = {};
  const { outputText } = ts.transpileModule(readFileSync("lib/" + file + ".ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function("require", "exports", outputText)(resolveImport, exported);
  return exported;
}
const headingHtml = load("articleHeadingHtml");
const exportsStub = load("articlePresentation", id => id === "./articleHeadingHtml" ? headingHtml : require(id));
const { articlePresentation, normalizeArticleText } = exportsStub;

const weis = '<h2 data-pm-slice="1 1 []" style="font-family: Barlow Condensed"><p>Despite arriving in South Bend with an impressive NFL coaching resume, Charlie Weis experienced similar struggles.&nbsp;</p><p data-pm-slice="1 1 []" style="font-family: Aptos; margin: 0">Weis had spent several years working alongside Bill Belichick and Tom Brady in New England...</p><p class="SCXW123 keep" paraid="42" paraeid="777">His tenure had its ups and downs.</p></h2>';
const realHeading = "<h2>A RULER WITH AN IRON FIST</h2>";

test("unwraps the pasted Weis paragraphs and retains a real short heading", () => {
  const cleaned = headingHtml.normalizeArticleHeadings(weis + realHeading, "paste");
  const body = require("parse5").parseFragment(cleaned);
  assert.deepEqual(body.childNodes.map(node => node.tagName), ["p", "p", "p", "h2"]);
  assert.equal(body.childNodes[1].attrs.find(attr => attr.name === "style").value, "margin: 0");
  assert.equal(body.childNodes[2].attrs.find(attr => attr.name === "class").value, "keep");
  assert.doesNotMatch(cleaned, /data-pm-slice|Aptos|Barlow|SCXW|paraid|paraeid/);
  assert.ok(cleaned.endsWith(realHeading));
  assert.deepEqual(headingHtml.articleHeadingIssues(weis), { long: true, wrapped: true, outnumber: false });
});

test("repairs legacy wrappers and long headings before public article formatting", () => {
  const longText = "The coaches spent years working together and discussing how the offense should develop in the offseason. ".repeat(2).trim();
  const html = weis + "<h3><strong>" + longText + "</strong></h3>" + realHeading;
  const body = articlePresentation(html).body;
  assert.match(body, /<p><strong>The coaches/);
  assert.doesNotMatch(body, /<p[^>]*>\s*<p|data-pm-slice|Barlow|<h3/);
  assert.ok(body.endsWith(realHeading));
});

test("uses distinct character limits and warns without changing editor markup", () => {
  const medium = "<h1>" + "word ".repeat(26).trim() + "</h1>";
  assert.equal(headingHtml.normalizeArticleHeadings(medium), medium);
  assert.match(headingHtml.normalizeArticleHeadings(medium, "paste"), /^<p>/);
  assert.deepEqual(headingHtml.articleHeadingIssues(medium + realHeading + "<p>Body</p>"), {
    long: true, wrapped: false, outnumber: true,
  });
  const inline = "<h2><span title='looks like <p>'>Short text</span></h2>";
  assert.equal(headingHtml.normalizeArticleHeadings(inline), inline);
  assert.equal(headingHtml.normalizeArticleHeadings("<h3><ul><li>Item</li></ul></h3>"), "<ul><li>Item</li></ul>");
});

test("removes CMS foreground overrides while retaining lists, links and layout styles", () => {
  const html = `<ul style="color:white!important; padding: 8px"><li class="text-white" style='COLOR:#fff; -webkit-text-fill-color:#fafafa !important'><strong>Teams</strong> <a href="/schools/lsu" title="Keep color='red'">LSU</a></li></ul><font color="#fff">Legacy text</font>`;
  assert.equal(normalizeArticleText(html), `<ul style="padding: 8px"><li class="text-white"><strong>Teams</strong> <a href="/schools/lsu" title="Keep color='red'">LSU</a></li></ul><font>Legacy text</font>`);
});

test("keeps ranked markup and table structure while removing explicit text colors", () => {
  const data = articlePresentation(`<h2 style="color:#fff!important">3. Third</h2><div style="color:white">NFL line: 2 yards.</div><h2>2. Second</h2><h2>1. First</h2><table><thead><tr><th style="color:#fff">Team</th></tr></thead><tbody><tr><td style="color:white">LSU</td></tr></tbody></table>`);
  assert.equal(data.ranks.length, 3);
  assert.match(data.body, /id="rank-3" class="ranked-heading"/);
  assert.match(data.body, /<div class="rank-stat">NFL line: 2 yards.<\/div>/);
  assert.match(data.body, /<th>Team<\/th>/);
  assert.match(data.body, /<td>LSU<\/td>/);
  assert.doesNotMatch(data.body, /style=/);
});

test("prefers authored takeaways and removes the duplicated body list", () => {
  const html = "<h2>Intro</h2><p>Keep this.</p><h2><strong>Key Takeaways:</strong></h2><p><br></p><div><ul><li><strong>Game time:</strong> Friday at noon.</li><li>Keep an eye on the secondary.</li></ul></div><p>Keep this too.</p>";
  const extracted = articlePresentation(html);
  assert.deepEqual(extracted.takeaways, ["**Game time:** Friday at noon.", "Keep an eye on the secondary."]);
  assert.equal(extracted.body, "<h2>Intro</h2><p>Keep this.</p><p>Keep this too.</p>");
  const authored = ["**Editor note:** A completely different takeaway."];
  assert.deepEqual(articlePresentation(html, "Unused excerpt", authored).takeaways, authored);
  assert.deepEqual(exportsStub.takeawayLead(authored[0]), { lead: "Editor note:", rest: " A completely different takeaway." });
  assert.deepEqual(exportsStub.authoredTakeaways({ takeaways: ["Legacy takeaway"] }), ["Legacy takeaway"]);
  assert.deepEqual(exportsStub.authoredTakeaways({ keyTakeaways: [], takeaways: ["Removed legacy takeaway"] }), []);
});

test("fallback omits repeated sentences, case or punctuation duplicates, fragments, and ellipses", () => {
  const html = "<p>The Iron Bowl. The Tigers will get their final home game.</p><p>The TIGERS will get their final home game!</p><p>Alabama needs to protect the football late...</p>";
  assert.deepEqual(articlePresentation(html, "The Tigers will get their final home game.").takeaways, [
    "The Tigers will get their final home game.", "Alabama needs to protect the football late",
  ]);
  assert.deepEqual(articlePresentation("<p>The Iron Bowl.</p>", "Only one useful sentence is available here.").takeaways, []);
  const five = Array.from({ length: 5 }, (_, i) => "<p>This sentence is a different useful point " + i + ".</p>").join("");
  assert.equal(articlePresentation(five).takeaways.length, 4);
});
