const { test, beforeEach, afterEach } = require("node:test");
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

const headingHtml = load("lib/articleHeadingHtml.ts");
const articlePaths = load("lib/articlePaths.ts");
const pageMetadata = load("lib/pageMetadata.ts", { "@/lib/articleCategories": load("lib/articleCategories.ts") });
const indexnowKey = load("lib/indexnowKey.ts");
const jobs = [];
const indexnow = load("lib/indexnow.ts", {
  "next/server": { after(work) { jobs.push(work()); } },
  "@/lib/articlePaths": articlePaths,
  "@/lib/pageMetadata": pageMetadata,
  "@/lib/indexnowKey": indexnowKey,
});
const {
  articleIndexNowUrl, articleUrlsFromSitemap, indexNowUrlsForChange, isPublicArticle,
  scheduleArticleIndexNow, scheduleIndexNow, submitIndexNow,
} = indexnow;
const site = pageMetadata.canonicalSite;
const key = indexnowKey.defaultIndexNowKey;
const story = `${site}/articles/the-marcus-freeman-effect`;

const originalFetch = global.fetch;
let calls = [];

beforeEach(() => {
  calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), body: init?.body, headers: init?.headers });
    return new Response("", { status: 200 });
  };
});

afterEach(async () => {
  await Promise.all(jobs.splice(0));
  global.fetch = originalFetch;
  delete process.env.INDEXNOW_KEY;
  delete process.env.CRON_SECRET;
});

function postedUrls() {
  return calls.map(call => JSON.parse(call.body).urlList);
}

test("serves the IndexNow key with no extra bytes and allows an env override", () => {
  assert.equal(indexnowKey.indexNowKey(), key);
  assert.deepEqual(indexnowKey.indexNowKeyRewrite(), { source: `/${key}.txt`, destination: "/api/indexnow-key" });
  const root = load("app/48a31184c6ef7014890affefcca8a0ad.txt/route.ts", { "@/lib/indexnowKey": indexnowKey });
  const api = load("app/api/indexnow-key/route.ts", { "@/lib/indexnowKey": indexnowKey });
  const file = root.GET();
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "text/plain; charset=utf-8");
  return file.text().then(body => {
    assert.equal(body, key);
    assert.equal(body.length, key.length);
  }).then(() => {
    process.env.INDEXNOW_KEY = "override-key";
    assert.equal(indexnowKey.indexNowKey(), "override-key");
    assert.equal(indexnowKey.indexNowKeyRewrite().source, "/override-key.txt");
    assert.equal(root.GET().status, 404);
    return api.GET().text();
  }).then(body => {
    assert.equal(body, "override-key");
    process.env.INDEXNOW_KEY = "short";
    assert.equal(indexnowKey.indexNowKey(), null);
    assert.equal(indexnowKey.indexNowKeyRewrite(), null);
    assert.equal(api.GET().status, 404);
  });
});

test("chooses article URLs for publish, update, unpublish, and sitemap backfill", () => {
  const published = { status: "published", slug: "the-marcus-freeman-effect", published_at: "2026-12-01T12:00:00Z" };
  const renamed = { ...published, slug: "marcus-freeman-effect-returns" };
  assert.equal(isPublicArticle({ status: "draft", slug: "the-marcus-freeman-effect" }), false);
  assert.equal(isPublicArticle({ status: "scheduled", slug: "the-marcus-freeman-effect", published_at: "2030-01-01T00:00:00Z" }), false);
  assert.equal(isPublicArticle({ status: "scheduled", slug: "the-marcus-freeman-effect", published_at: "2020-01-01T00:00:00Z" }), true);
  assert.deepEqual(indexNowUrlsForChange({ status: "draft", slug: "draft-story" }, published), [story]);
  assert.deepEqual(indexNowUrlsForChange(published, published), [story]);
  assert.deepEqual(indexNowUrlsForChange(published, renamed), [story, `${site}/articles/marcus-freeman-effect-returns`]);
  assert.deepEqual(indexNowUrlsForChange(published, { status: "draft", slug: published.slug }), [story]);
  assert.deepEqual(indexNowUrlsForChange(
    { status: "scheduled", slug: "future-story-slug", published_at: "2030-01-01T00:00:00Z" },
    { status: "scheduled", slug: "future-story-slug", published_at: "2030-02-01T00:00:00Z" },
  ), []);
  assert.equal(articleIndexNowUrl("n"), `${site}/articles/no-such-thing-as-a-morale-victory-unless`);
  assert.equal(articleIndexNowUrl("Bad Slug"), null);
  assert.deepEqual(articleUrlsFromSitemap([
    story,
    story,
    `${site}/schools/alabama`,
    "https://example.com/articles/not-ours",
  ]), [story]);
});

test("posts the IndexNow payload and keeps rejections from throwing", async () => {
  const result = await submitIndexNow([story, `${site}/schools/alabama`]);
  assert.equal(result.ok, true);
  assert.equal(result.submitted, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.indexnow.org/indexnow");
  assert.equal(calls[0].headers["Content-Type"], "application/json; charset=utf-8");
  const body = JSON.parse(calls[0].body);
  assert.equal(body.host, "www.toptierstate.net");
  assert.equal(body.key, key);
  assert.equal(body.keyLocation, `${site}/${key}.txt`);
  assert.deepEqual(body.urlList, [story]);

  calls.length = 0;
  process.env.INDEXNOW_KEY = "short";
  const skipped = await submitIndexNow([story]);
  assert.equal(skipped.skipped, true);
  assert.equal(calls.length, 0);

  delete process.env.INDEXNOW_KEY;
  global.fetch = async () => new Response("invalid key", { status: 403 });
  const rejected = await submitIndexNow([story]);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.status, 403);

  global.fetch = async () => { throw new Error("offline"); };
  await assert.doesNotReject(() => {
    scheduleIndexNow([story]);
    return Promise.all(jobs.splice(0));
  });
});

test("falls back to an immediate submission when deferred work is unavailable", async () => {
  let saw = false;
  global.fetch = async () => {
    saw = true;
    return new Response("", { status: 202 });
  };
  const deferred = load("lib/indexnow.ts", {
    "next/server": { after() { throw new Error("`after` was called outside a request scope"); } },
    "@/lib/articlePaths": articlePaths,
    "@/lib/pageMetadata": pageMetadata,
    "@/lib/indexnowKey": indexnowKey,
  });
  deferred.scheduleIndexNow([story]);
  await Promise.resolve();
  assert.equal(saw, true);
});

function clientFor(role, existing) {
  return {
    auth: { getUser: async () => ({ data: { user: role ? { id: existing?.author_id || "editor-id" } : null } }) },
    from(table) {
      let written;
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        is: () => query,
        insert(payload) { written = payload; return query; },
        update(payload) { written = payload; return query; },
        async maybeSingle() {
          if (table === "profiles") return { data: { role } };
          return { data: written ? { id: existing.id, updated_at: existing.updated_at } : existing };
        },
        single: async () => query.maybeSingle(),
      };
      return query;
    },
  };
}

function editorActions(role, existing) {
  return load("app/dashboard/new/actions.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/articlePresentation": load("lib/articlePresentation.ts", { "./articleHeadingHtml": headingHtml }),
    "@/lib/articleHeadingHtml": headingHtml,
    "@/lib/storyLabels": load("lib/storyLabels.ts"),
    "@/lib/articleWorkflow": load("lib/articleWorkflow.ts"),
    "@/lib/articlePaths": articlePaths,
    "@/lib/articleCategories": load("lib/articleCategories.ts"),
    "@/lib/indexnow": indexnow,
    "@/lib/supabase/server": { createClient: async () => clientFor(role, existing) },
  });
}

const fields = {
  title: "The Marcus Freeman Effect", slug: "the-marcus-freeman-effect", excerpt: "", category: "College Football",
  school: "", cover_image_url: "", is_top_story: false, labels: [], status: "draft", writer_profile_id: null,
  body: { html: "<p>Body</p>", author_name: "Staff" },
};

test("publishing and updating pings IndexNow without blocking the save", async () => {
  const draft = { id: "article-id", author_id: "writer-id", status: "draft", slug: "the-marcus-freeman-effect", updated_at: "2026-12-01T12:00:00Z", body: {} };
  const { saveArticle, notifyDeletedArticle } = editorActions("writer", draft);
  assert.equal((await saveArticle(draft.id, fields, draft.updated_at)).error, null);
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), []);

  assert.equal((await saveArticle(draft.id, { ...fields, status: "published" }, draft.updated_at)).error, null);
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), [[story]]);

  global.fetch = async () => { throw new Error("offline"); };
  const failedPing = await saveArticle(draft.id, { ...fields, status: "published" }, draft.updated_at);
  await Promise.all(jobs.splice(0));
  assert.equal(failedPing.error, null);

  global.fetch = async (url, init) => {
    calls.push({ url: String(url), body: init?.body, headers: init?.headers });
    return new Response("", { status: 200 });
  };
  calls.length = 0;
  const published = { ...draft, status: "published", slug: "old-story-slug" };
  const { saveArticle: edit } = editorActions("editor", published);
  assert.equal((await edit(published.id, { ...fields, status: "published", slug: "new-story-slug" }, published.updated_at)).error, null);
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), [[`${site}/articles/old-story-slug`, `${site}/articles/new-story-slug`]]);

  calls.length = 0;
  assert.equal((await edit(published.id, { ...fields, status: "draft", slug: "old-story-slug" }, published.updated_at)).error, null);
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), [[`${site}/articles/old-story-slug`]]);

  calls.length = 0;
  assert.equal((await edit(published.id, { ...fields, status: "scheduled", slug: "future-scheduled-story", schedule: "2030-07-16T09:00" }, published.updated_at)).error, null);
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), [[`${site}/articles/old-story-slug`]]);

  calls.length = 0;
  const future = { ...draft, status: "scheduled", slug: "future-scheduled-story", published_at: "2030-07-16T15:00:00.000Z" };
  const { saveArticle: reschedule } = editorActions("editor", future);
  assert.equal((await reschedule(future.id, { ...fields, status: "scheduled", slug: "future-scheduled-story", schedule: "2030-08-16T09:00" }, future.updated_at)).error, null);
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), []);

  const reviewed = { slug: "ready-for-review-story", title: "Headline", category: "College Football", updated_at: "2026-12-01T12:00:00Z" };
  const { publishReviewedArticle: publish } = editorActions("editor", reviewed);
  await publish("article-id");
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls().at(-1), [`${site}/articles/ready-for-review-story`]);

  calls.length = 0;
  await notifyDeletedArticle("the-marcus-freeman-effect");
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), [[story]]);

  calls.length = 0;
  const { notifyDeletedArticle: signedOut } = editorActions(null, draft);
  await signedOut("the-marcus-freeman-effect");
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), []);

  calls.length = 0;
  await notifyDeletedArticle("n");
  await Promise.all(jobs.splice(0));
  assert.deepEqual(postedUrls(), [[`${site}/articles/no-such-thing-as-a-morale-victory-unless`]]);
});

test("bulk submission accepts the cron secret or an editor and only sends article URLs", async () => {
  const discovered = [];
  const sitemapRows = [
    { url: story },
    { url: `${site}/schools/alabama` },
    { url: `${site}/articles/second-story-slug` },
  ];
  const routeFor = role => load("app/api/admin/indexnow/route.ts", {
    "node:crypto": require("node:crypto"),
    "@/lib/articleWorkflow": load("lib/articleWorkflow.ts"),
    "@/app/sitemap": { default: async () => sitemapRows },
    "@/lib/indexnow": {
      articleUrlsFromSitemap,
      submitIndexNow: async urls => {
        discovered.push(urls);
        return { ok: true, submitted: urls.length, status: 200 };
      },
    },
    "@/lib/supabase/server": {
      createClient: async () => ({
        auth: { getUser: async () => ({ data: { user: role ? { id: "user-id" } : null } }) },
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role } }) }) }) }),
      }),
    },
  });
  const endpoint = "https://www.toptierstate.net/api/admin/indexnow";
  const anonymous = routeFor(null);
  assert.equal((await anonymous.POST(new Request(endpoint, { method: "POST" }))).status, 401);
  assert.equal(discovered.length, 0);

  process.env.CRON_SECRET = "cron-secret";
  const wrong = await anonymous.POST(new Request(endpoint, { method: "POST", headers: { Authorization: "Bearer no" } }));
  assert.equal(wrong.status, 401);
  const accepted = await anonymous.POST(new Request(endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer cron-secret" },
  }));
  assert.equal(accepted.status, 200);
  assert.deepEqual(discovered[0], [story, `${site}/articles/second-story-slug`]);
  assert.deepEqual(await accepted.json(), { discovered: 2, ok: true, submitted: 2, status: 200 });

  delete process.env.CRON_SECRET;
  assert.equal((await routeFor("writer").POST(new Request(endpoint, { method: "POST" }))).status, 401);
  assert.equal((await routeFor("editor").POST(new Request(endpoint, { method: "POST" }))).status, 200);
  assert.equal(discovered.length, 2);
});

test("scheduleArticleIndexNow ignores an empty change", () => {
  scheduleArticleIndexNow({ status: "draft", slug: "draft-story" }, { status: "draft", slug: "draft-story" });
  assert.equal(jobs.length, 0);
});
