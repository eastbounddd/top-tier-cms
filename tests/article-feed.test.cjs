const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");

const site = "https://www.toptierstate.net";
const published = "2025-12-02T18:30:00.000Z";
const article = {
  id: 100, slug: "first-story", title: "Football & <More>", status: "published", published_at: published,
  excerpt: "More & better", category: "College Football", school: "Auburn", is_sponsored: true,
  cover_image_url: "https://abcd.supabase.co/storage/v1/object/public/article-images/cover.webp?x=1&y=2",
  updated_at: "2026-01-15T12:00:00.000Z",
  author_name: "Column Writer", writer_profile_id: "writer-1",
  body: {
    author_name: "Body Writer", secondary_school: "Florida St",
    html: '<h1>Section</h1><p style="color:#ffffff"><span class="pasted" style="color:#fff"><a href="/articles/related">Related]]>note</a></span></p><p></p><p>&nbsp;</p><p>https://x.com/TopTierStateX/status/123</p><p><img src="images/inline.png" title="x"></p><p><img src="https://encrypted-tbn0.gstatic.com/images?q=abc"></p><iframe src="https://www.youtube.com/embed/abc"></iframe><table><tr><td>A</td><td>B</td></tr></table><aside class="cms-promo">Follow us</aside>',
  },
};

function harness(articles) {
  const requests = [];
  const modules = new Map();
  async function fetchStub(input) {
    const url = new URL(input);
    assert.equal(url.origin, "https://local.test");
    requests.push(url);
    if (url.pathname.endsWith("/writer_profiles")) {
      assert.equal(url.searchParams.get("id"), "in.(writer-1)");
      return Response.json([{ id: "writer-1", name: "kary haeth" }]);
    }
    assert.equal(url.pathname, "/rest/v1/articles");
    const query = url.searchParams;
    assert.match(query.get("select"), /secondary_school:body->>secondary_school/);
    assert.equal(query.get("order"), "published_at.desc.nullslast,id.desc");
    assert.equal(query.get("limit"), "50");
    const [status, slugs, tagged] = query.getAll("or");
    const deadline = status.match(/^\(status\.eq\.published,and\(status\.eq\.scheduled,published_at\.lte\.(.+)\)\)$/)?.[1];
    assert.ok(deadline);
    assert.match(deadline, /:00\.000Z$/);
    assert.match(slugs, /^\(slug\.eq\.n,and\(slug\.like\.___\*,slug\.match\./);
    const pattern = new RegExp(JSON.parse(slugs.slice(slugs.indexOf('"'), -2)));
    const [notNull, latest] = query.getAll("published_at");
    assert.equal(notNull, "not.is.null");
    assert.match(latest, /^lte\./);
    const category = query.get("category")?.slice(3);
    if (category) assert.equal(query.get("category"), "eq." + category);
    const tags = tagged ? [...tagged.matchAll(/(?:school|body->>secondary_school)\.ilike\.("[^"]+")/g)]
      .map(match => JSON.parse(match[1]).toLowerCase()) : [];
    return Response.json(articles.filter(row =>
      (row.status === "published" || row.status === "scheduled" && row.published_at <= deadline) &&
      row.published_at && row.published_at <= latest.slice(4) &&
      (row.slug === "n" || row.slug.length >= 3 && pattern.test(row.slug)) &&
      (!category || row.category === category) &&
      (!tagged || [row.school, row.body?.secondary_school].some(tag => tags.includes(tag?.toLowerCase()))),
    ).sort((a, b) => b.published_at.localeCompare(a.published_at) || b.id - a.id)
      .slice(0, 50).map(row => ({ ...row, secondary_school: row.body?.secondary_school ?? null })));
  }
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    modules.set(file, exports);
    new Function("exports", "require", "fetch", "process", outputText)(
      exports, name => name.startsWith("@/") ? load(name.slice(2) + ".ts") : require(name), fetchStub,
      { env: { NEXT_PUBLIC_SUPABASE_URL: "https://local.test", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key" } },
    );
    return exports;
  }
  const route = (file, params = {}) => load(`app/${file}/route.ts`).GET(new Request(site), { params: Promise.resolve(params) });
  return { route, requests };
}

test("main RSS publishes canonical, escaped full articles with creator and media metadata", async () => {
  const due = { ...article, id: 99, slug: "n", title: "Due legacy", status: "scheduled", cover_image_url: null, writer_profile_id: null,
    body: null, body_html: "<p>Fallback body</p>", author_name: null, excerpt: null, updated_at: null };
  const excluded = ["draft", "pending_review", "ready_for_review"].map(status => ({ ...article, slug: status.replaceAll("_", "-"), title: "Bad " + status, status }));
  for (const slug of ["c", "d", "i", "k", "s", "t", "ab", "bad_slug"]) excluded.push({ ...article, slug, title: "Bad slug" });
  excluded.push({ ...article, slug: "future-story", title: "Bad future", published_at: "2200-01-01T00:00:00.000Z" });
  excluded.push({ ...article, slug: "future-scheduled", title: "Bad scheduled", status: "scheduled", published_at: "2200-01-01T00:00:00.000Z" });
  excluded.push({ ...article, slug: "missing-date", title: "Bad date", published_at: null });
  const response = await harness([due, ...excluded, article]).route("feed.xml");
  assert.equal(response.headers.get("content-type"), "application/rss+xml; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "public, s-maxage=300, stale-while-revalidate=86400");
  const xml = await response.text();
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<rss version="2\.0" /);
  for (const [prefix, url] of Object.entries({
    content: "http://purl.org/rss/1.0/modules/content/",
    dc: "http://purl.org/dc/elements/1.1/",
    atom: "http://www.w3.org/2005/Atom",
    media: "http://search.yahoo.com/mrss/",
  })) assert.ok(xml.includes(`xmlns:${prefix}="${url}"`));
  for (const field of [
    "<title>Top Tier</title>", `<link>${site}</link>`, "<language>en-us</language>",
    "<description>Independent college football news, analysis and original reporting.</description>",
    "<lastBuildDate>Thu, 15 Jan 2026 12:00:00 +0000</lastBuildDate>",
    `<atom:link rel="self" type="application/rss+xml" href="${site}/feed.xml"/>`,
    `<image><url>${site}/top-tier-logo.png</url><title>Top Tier</title><link>${site}</link></image>`,
    "<title>Football &amp; &lt;More&gt;</title>", `<link>${site}/articles/first-story</link>`,
    `<guid isPermaLink="true">${site}/articles/first-story</guid>`,
    "<pubDate>Tue, 02 Dec 2025 18:30:00 +0000</pubDate>",
    "<atom:updated>2026-01-15T12:00:00Z</atom:updated>",
    "<atom:updated>2025-12-02T18:30:00Z</atom:updated>",
    "<dc:creator>Kary Heath</dc:creator>",
    "<description>More &amp; better</description>", "<description>Fallback body</description>",
    "<content:encoded><![CDATA[",
    `href="${site}/articles/related"`, `src="${site}/images/inline.png"`,
    "<category>College Football</category>",
    `<figure><img src="${site}/rss/image?url=${encodeURIComponent(article.cover_image_url)}" alt="Football &amp; &lt;More&gt;" width="1600" height="900"></figure>`,
    `<media:content url="${site}/rss/image?url=${encodeURIComponent(article.cover_image_url)}" medium="image" type="image/jpeg" width="1600" height="900"/>`,
    `<media:thumbnail url="${site}/rss/image?url=${encodeURIComponent(article.cover_image_url)}" width="1600" height="900"/>`,
    `<enclosure url="${site}/rss/image?url=${encodeURIComponent(article.cover_image_url)}" length="0" type="image/jpeg"/>`,
    "<h2>Section</h2>", "<blockquote><p><a href=\"https://x.com/TopTierStateX/status/123\">",
    "<p>A | B</p>",
    `${site}/articles/no-such-thing-as-a-morale-victory-unless`, "<dc:creator>Top Tier</dc:creator>",
  ]) assert.ok(xml.includes(field), field);
  assert.doesNotMatch(xml, /Bad |Follow us|<author>|style=|class=|<iframe|<span|gstatic|<category>Auburn<\/category>|<category>Florida St<\/category>/);
  assert.equal((xml.match(/<item>/g) ?? []).length, 2);
  assert.equal((xml.match(/<enclosure/g) ?? []).length, 1);
  assert.equal((xml.match(/<category>/g) ?? []).length, 2);
});

test("feed applies exact category and school filters and returns empty feeds and real 404s", async () => {
  const { route, requests } = harness([
    article,
    { ...article, slug: "basketball-story", title: "Basketball only", category: "College Basketball", body: "Raw HTML", school: "fsu",
      writer_profile_id: null, cover_image_url: "https://storage.test/article-images/cover.jpg" },
    { ...article, slug: "unrelated-story", title: "Unrelated", school: "Auburn", body: null, writer_profile_id: null },
  ]);
  const category = await (await route("feed/[filename]", { filename: "college-football.xml" })).text();
  assert.match(category, /College Football \| Top Tier/);
  assert.match(category, /href="https:\/\/www\.toptierstate\.net\/feed\/college-football\.xml"/);
  assert.match(category, /<category>College Football<\/category>\n<category>Auburn<\/category>\n<category>Florida St<\/category>/);
  assert.match(category, /style="color:#ffffff"/);
  assert.match(category, /type="image\/webp"/);
  assert.match(category, /<lastBuildDate>Tue, 02 Dec 2025 18:30:00 \+0000<\/lastBuildDate>/);
  assert.doesNotMatch(category, /Basketball only|<atom:updated>|\/rss\/image/);
  const coaching = await route("feed/[filename]", { filename: "coaching.xml" });
  assert.equal(coaching.status, 200);
  assert.doesNotMatch(await coaching.text(), /<item>/);
  const school = await (await route("schools/[slug]/feed.xml", { slug: "fsu" })).text();
  assert.match(school, /Florida State \| Top Tier/);
  assert.match(school, /Football &amp; &lt;More&gt;/);
  assert.match(school, /Basketball only/);
  assert.match(school, /type="image\/jpeg"/);
  assert.match(school, /type="image\/webp"/);
  assert.match(school, /<category>Auburn<\/category>/);
  assert.doesNotMatch(school, /Unrelated|<atom:updated>|\/rss\/image|<media:thumbnail/);
  assert.match(requests.at(-2).searchParams.getAll("or").at(-1), /body->>secondary_school\.ilike\."florida st"/);
  const requested = requests.length;
  assert.equal((await route("feed/[filename]", { filename: "not-a-category.xml" })).status, 404);
  for (const slug of ["recruiting", "florida-state", "not-a-school"]) {
    assert.equal((await route("schools/[slug]/feed.xml", { slug })).status, 404);
  }
  for (const alias of ["rss.xml", "feed"]) {
    const response = await route(alias);
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("location"), "/feed.xml");
  }
  assert.equal(requests.length, requested);
});

test("rss image route converts an allowed cover to JPEG and rejects other hosts", async () => {
  const sharp = require("sharp");
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).png().toBuffer();
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const transpiled = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const loaded = {};
    modules.set(file, loaded);
    new Function("exports", "require", "fetch", transpiled)(
      loaded, name => {
        if (name === "sharp") return { default: require("sharp") };
        return name.startsWith("@/") ? load(name.slice(2) + ".ts") : require(name);
      },
      async input => {
        assert.match(String(input), /^https:\/\/abcd\.supabase\.co\//);
        return new Response(png, { status: 200, headers: { "content-type": "image/png" } });
      },
    );
    return loaded;
  }
  const { GET } = load("app/rss/image/route.ts");
  const source = "https://abcd.supabase.co/storage/v1/object/public/article-images/cover.webp";
  const image = await GET(new Request(`${site}/rss/image?url=${encodeURIComponent(source)}`));
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
  assert.deepEqual(await sharp(bytes).metadata().then(meta => [meta.width, meta.height, meta.format]), [1600, 900, "jpeg"]);
  assert.equal((await GET(new Request(`${site}/rss/image?url=${encodeURIComponent("https://encrypted-tbn0.gstatic.com/images?q=1")}`))).status, 404);
  assert.equal((await GET(new Request(`${site}/rss/image?url=${encodeURIComponent("http://abcd.supabase.co/cover.webp")}`))).status, 404);
  assert.equal((await GET(new Request(`${site}/rss/image?url=${encodeURIComponent("https://169.254.169.254/latest/meta-data")}`))).status, 404);
});

test("feed limits the ordered, filtered query to 50 items", async () => {
  const articles = Array.from({ length: 55 }, (_, id) => ({
    ...article, id, slug: `story-${id}`, published_at: new Date(Date.parse(published) + id * 1000).toISOString(),
    body: null, writer_profile_id: null,
  }));
  const xml = await (await harness(articles).route("feed.xml")).text();
  assert.deepEqual([...xml.matchAll(/<guid isPermaLink="true">[^<]+\/story-(\d+)<\/guid>/g)].map(match => Number(match[1])),
    Array.from({ length: 50 }, (_, i) => 54 - i));
});
