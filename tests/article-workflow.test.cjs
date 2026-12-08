const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(file, deps = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    name => deps[name] || require(name), module, module.exports,
  );
  return module.exports;
}

const { chicagoDate, publicArticles } = load("lib/articleWorkflow.ts");
const { followPromo, promoHtml, safeArticleUrl, videoHtml, withFollowPromo } =
  load("lib/articleBlocks.ts");

test("interprets Chicago scheduling in standard and daylight time and handles DST transitions", () => {
  assert.equal(chicagoDate("2027-01-16T09:00"), "2027-01-16T15:00:00.000Z");
  assert.equal(chicagoDate("2027-07-16T09:00"), "2027-07-16T14:00:00.000Z");
  assert.equal(chicagoDate("2027-03-14T02:30"), null);
  assert.equal(chicagoDate("2027-11-07T01:30"), "2027-11-07T06:30:00.000Z");
  assert.equal(chicagoDate("2027-02-31T12:00"), null);
  assert.match(publicArticles(), /^status\.eq\.published,and\(status\.eq\.scheduled,published_at\.lte\.\d{4}/);
});

test("inserts the mid-article follow card once and keeps other promo cards intact", () => {
  const body = "<p>One</p><p>Two</p><p>Three</p><p>Four</p>";
  const card = promoHtml(followPromo);
  assert.equal(withFollowPromo(body, false), body);
  assert.equal(withFollowPromo(body, true), body.replace("<p>Three</p>", "<p>Three</p>" + card));
  assert.equal(withFollowPromo(body + card, true), body + card);
  assert.match(promoHtml({ ...followPromo, title: "<script>" }), /&lt;script&gt;/);
  assert.equal(safeArticleUrl("//example.com"), "");
  assert.equal(safeArticleUrl("javascript:alert(1)"), "");
  assert.match(videoHtml("https://youtu.be/dQw4w9WgXcQ"), /youtube-nocookie\.com\/embed\//);
  assert.match(videoHtml("https://www.instagram.com/reel/abc123/"), /instagram\.com\/reel\/abc123\/embed\//);
  assert.equal(videoHtml("https://instagram.com.example.test/reel/abc123/"), "");
});

test("saving and publishing Weis markup writes repaired paragraphs to Supabase", async () => {
  const headingHtml = load("lib/articleHeadingHtml.ts");
  const writes = [];
  const existing = {
    id: "article-id", author_id: "writer-id", status: "draft",
    updated_at: "2026-12-01T12:00:00Z", body: { cover_credit: "Existing credit" },
  };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "writer-id" } } }) },
    from(table) {
      let written;
      const query = {
        select: () => query,
        eq: () => query,
        insert(payload) { written = payload; writes.push(payload); return query; },
        update(payload) { written = payload; writes.push(payload); return query; },
        async maybeSingle() {
          if (table === "profiles") return { data: { role: "writer" } };
          return { data: written ? { id: existing.id, updated_at: existing.updated_at } : existing };
        },
        single: async () => query.maybeSingle(),
      };
      return query;
    },
  };
  const { saveArticle } = load("app/dashboard/new/actions.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/articlePresentation": load("lib/articlePresentation.ts", { "./articleHeadingHtml": headingHtml }),
    "@/lib/articleHeadingHtml": headingHtml,
    "@/lib/storyLabels": load("lib/storyLabels.ts"),
    "@/lib/articleWorkflow": load("lib/articleWorkflow.ts"),
    "@/lib/articlePaths": load("lib/articlePaths.ts"),
    "@/lib/articleCategories": load("lib/articleCategories.ts"),
    "@/lib/indexnow": { scheduleArticleIndexNow() {} },
    "@/lib/supabase/server": { createClient: async () => client },
  });
  const weis = '<h2 data-pm-slice="1 1 []"><p>Despite arriving in South Bend with an impressive NFL coaching resume, Charlie Weis experienced similar struggles.&nbsp;</p><p class="SCXW123" paraid="42" style="font-family: Aptos">Weis had spent several years working alongside Bill Belichick and Tom Brady in New England...</p></h2>';
  const long = "Charlie Weis worked with Bill Belichick and Tom Brady long before arriving as head coach in South Bend. ".repeat(2).trim();
  const short = "<h2>A RULER WITH AN IRON FIST</h2><h3>Looking ahead</h3>";
  const fields = {
    title: "The Marcus Freeman Effect", slug: "the-marcus-freeman-effect", category: "College Football",
    status: "draft", labels: [], writer_profile_id: null,
    body: { html: weis + "<h3>" + long + "</h3>" + short, author_name: "Staff" },
  };
  assert.equal((await saveArticle(null, fields, null)).error, null);
  assert.equal((await saveArticle(existing.id, { ...fields, status: "published" }, existing.updated_at)).error, null);
  assert.equal(writes.length, 2);
  for (const { body } of writes) {
    const fragment = require("parse5").parseFragment(body.html);
    assert.deepEqual(fragment.childNodes.map(node => node.tagName), ["p", "p", "p", "h2", "h3"]);
    assert.match(body.html, /Despite arriving in South Bend/);
    assert.doesNotMatch(body.html, /data-pm-slice|SCXW|paraid|Aptos/);
    assert.ok(body.html.endsWith(short));
  }
  assert.equal(writes[1].body.cover_credit, "Existing credit");
});
