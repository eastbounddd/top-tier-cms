const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { parseFragment } = require("parse5");
const ts = require("typescript");

function load(file, imports = {}, fetch = () => { throw new Error("Unexpected network request"); }) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  new Function("exports", "require", "fetch", outputText)(
    exports, name => Object.hasOwn(imports, name) ? imports[name] : require(name), fetch,
  );
  return exports;
}

const optimizerUrl = (src, width) => `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
const supabase = "https://example.supabase.co/storage/v1/object/public/article-images/photo.webp";
function optimizer(fetch) {
  return load("lib/articleBodyImages.ts", {
    "next/image": {
      getImageProps({ src }) {
        return { props: { src: optimizerUrl(src, 640), srcSet: optimizerUrl(src, 390) + " 390w" } };
      },
    },
    sharp: () => ({ metadata: async () => ({ autoOrient: { width: 450, height: 300 } }) }),
  }, fetch).optimizeArticleBodyImages;
}

function images(html) {
  function walk(node) {
    return node.tagName === "img" ? [Object.fromEntries(node.attrs.map(attr => [attr.name, attr.value]))]
      : (node.childNodes ?? []).flatMap(walk);
  }
  return walk(parseFragment(html));
}

test("optimizes Supabase images with dimensions, responsive sources and preserved authored attributes", async () => {
  const requested = [];
  const optimize = optimizer(async (src, options) => {
    requested.push(src);
    assert.equal(options.headers.Range, "bytes=0-131071");
    assert.equal(options.next.revalidate, 86400);
    return new Response("fixture header", { status: 206 });
  });
  const src = supabase + "?one=1&two=2";
  const escaped = src.replace("&", "&amp;");
  const [first, second] = images(await optimize(
    `<img src="${escaped}" fetchpriority="high" alt="A &amp; B" class="align" data-credit="Author" style="display:block">
     <img src="${escaped}">`,
  ));
  assert.deepEqual(requested, [src]);
  assert.deepEqual([first.loading, second.loading], ["eager", "lazy"]);
  for (const image of [first, second]) {
    assert.equal(image.width, "450");
    assert.equal(image.height, "300");
    assert.equal(image.decoding, "async");
    assert.equal(image.src, optimizerUrl(src, 640));
    assert.equal(image.srcset, optimizerUrl(src, 390) + " 390w");
    assert.equal(image.sizes, "(max-width: 820px) calc(100vw - 32px), 700px");
    assert.equal(image.fetchpriority, undefined);
  }
  assert.deepEqual([first.alt, first.class, first["data-credit"], first.style], ["A & B", "align", "Author", "display:block"]);
});

test("keeps off-allowlist and embedded sources lazy, adds sizes only to embedded images", async () => {
  const external = "https://pbs.twimg.com/media/sample.jpg";
  const embedded = "data:image/jpeg;base64,YWJj";
  const [first, second, inline] = images(await optimizer()(
    `<img src="${external}" loading="eager"><img src="${external}" width="90" height="60"><img src="${embedded}">`,
  ));
  assert.deepEqual(first, { src: external, loading: "lazy", decoding: "async" });
  assert.deepEqual(second, { src: external, loading: "lazy", decoding: "async", width: "90", height: "60" });
  assert.deepEqual(inline, { src: embedded, loading: "lazy", decoding: "async", width: "450", height: "300" });
  assert.equal(images(await optimizer()(`<img src="${embedded}">`))[0].loading, "lazy");
});

test("leaves protected HTML, X embeds and the follow promo byte-for-byte unchanged", async () => {
  const { withFollowPromo } = load("lib/articleBlocks.ts");
  const { renderStandaloneXLinks } = load("lib/renderXLinks.ts");
  const fakeImage = '<img src="/logo.png">';
  const fragments = [
    `<!-- ${fakeImage} -->`, `<script>const html = '${fakeImage}';</script>`,
    `<style>p::before{content:'${fakeImage}'}</style>`, `<textarea>${fakeImage}</textarea>`,
    renderStandaloneXLinks("<p>https://x.com/TopTierStateX/status/12345</p>"),
    withFollowPromo("<p>One</p><p>Two</p><p>Three</p>", true),
  ];
  assert.match(fragments.at(-2), /x-post-embed/);
  assert.match(fragments.at(-1), /data-promo-block/);
  const html = fragments.join("\n");
  assert.equal(await optimizer()(html), html);
});

test("falls back to 1600 by 900 for an unmeasurable remote image", async () => {
  const [img] = images(await optimizer(async () => { throw new Error("Stubbed timeout"); })(`<img src="${supabase}">`));
  assert.deepEqual([img.width, img.height], ["1600", "900"]);
  assert.equal(img.src, optimizerUrl(supabase, 640));
});
