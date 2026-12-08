import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { escapeHtml } from "@/lib/articleBlocks";
import { articleCategories, recruitingSections } from "@/lib/articleCategories";
import { articleCoverAlt } from "@/lib/articleCoverAlt";
import { articlePath, articleSlugPattern, isArticleSlug } from "@/lib/articlePaths";
import { publicArticles } from "@/lib/articleWorkflow";
import { topTierRssLogo } from "@/lib/brand";
import { editorialClient, taggedSchoolFilter } from "@/lib/editorial";
import { feedImage } from "@/lib/feedImage";
import { canonicalSite, mainFeedPath } from "@/lib/pageMetadata";
import { articleAuthor, attachWriters, type Writer } from "@/lib/writers";

type Category = typeof articleCategories[number];
type Channel = { title: string; description: string; path: string; feedPath: string };
type FeedArticle = {
  title: string; slug: string; excerpt: string | null;
  body: string | { html?: string; author_name?: string | null; cover_alt?: string | null; cover_caption?: string | null } | null;
  body_html: string | null; cover_image_url: string | null; category: string | null;
  school: string | null; secondary_school: string | null; published_at: string;
  updated_at?: string | null; author_name: string | null; writer_profile_id: string | null; writer?: Writer;
};

const categoryFeeds = {
  "college-football": { category: "College Football", path: "/college-football" },
  basketball: { category: "College Basketball", path: "/basketball" },
  "breaking-news": { category: "Breaking News", path: "/articles" },
  recruiting: { category: "Recruiting", path: "/recruiting" },
  "fb-recruiting": { category: recruitingSections.football.label, path: recruitingSections.football.path },
  "cbb-recruiting": { category: recruitingSections.basketball.label, path: recruitingSections.basketball.path },
  "transfer-portal": { category: "Transfer Portal", path: "/articles" },
  coaching: { category: "Coaching", path: "/articles" },
  "other-news": { category: "Other News", path: "/articles" },
} as const satisfies Record<string, { category: Category; path: string }>;

export const mainFeed: Channel = {
  title: "Top Tier",
  description: "Independent college football news, analysis and original reporting.",
  path: "",
  feedPath: mainFeedPath,
};

export function categoryFeed(filename: string) {
  const slug = filename.slice(0, -4);
  if (!filename.endsWith(".xml") || !Object.hasOwn(categoryFeeds, slug)) return;
  const { category, path } = categoryFeeds[slug as keyof typeof categoryFeeds];
  return {
    category, path, title: `${category} | Top Tier`, description: `The latest ${category} articles from Top Tier.`,
    feedPath: `/feed/${filename}`,
  };
}

export async function loadFeedArticles({ category, school }: { category?: Category; school?: string } = {}) {
  const db = editorialClient(300);
  let query = db.from("articles")
    .select("title,slug,excerpt,body,body_html,cover_image_url,category,school,published_at,updated_at,author_name,writer_profile_id,secondary_school:body->>secondary_school")
    .or(publicArticles())
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .or(`slug.eq.n,and(slug.like.___*,slug.match.${JSON.stringify(articleSlugPattern.source)})`);
  if (category) query = query.eq("category", category);
  if (school) query = query.or(taggedSchoolFilter([school]));
  const { data, error } = await query.order("published_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as FeedArticle[];
  return attachWriters(db, rows.filter(row => row.slug === "n" || isArticleSlug(row.slug)));
}

type Node = DefaultTreeAdapterTypes.ChildNode;
type ElementNode = DefaultTreeAdapterTypes.Element;
type TextNode = DefaultTreeAdapterTypes.TextNode;

function isText(node: Node): node is TextNode {
  return node.nodeName === "#text";
}

const xmlChars = (value: string) => value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "");
const xml = (value: string) => escapeHtml(xmlChars(value));
const cdata = (value: string) => "<![CDATA[" + xmlChars(value).replaceAll("]]>", "]]]]><![CDATA[>") + "]]>";
const date = (value: string | Date) => new Date(value).toUTCString().replace(/ GMT$/, " +0000");
const atomDate = (value: string | Date) => new Date(value).toISOString().replace(/\.\d{3}Z$/, "Z");
const dropTags = new Set(["script", "style", "iframe", "object", "embed", "noscript", "svg", "canvas", "form", "button", "input", "textarea", "select", "nav", "header", "footer", "link", "meta", "template"]);
const renameTags: Record<string, string> = { h1: "h2", h5: "h4", h6: "h4", b: "strong", i: "em" };
const allowedTags = new Set(["p", "h2", "h3", "h4", "a", "strong", "em", "ul", "ol", "li", "blockquote", "figure", "img", "figcaption", "br"]);
const bareSocialUrl = /^https?:\/\/(?:x\.com|twitter\.com|www\.instagram\.com|www\.tiktok\.com|www\.youtube\.com|youtu\.be)\/\S+$/i;

function absoluteUrl(value: string) {
  try { return new URL(value, canonicalSite + "/"); }
  catch { return undefined; }
}

function textOf(node: Node): string {
  if (isText(node)) return node.value;
  if (!("childNodes" in node)) return "";
  return node.childNodes.map(textOf).join("");
}

function hasContent(node: ElementNode): boolean {
  return node.childNodes.some(child => {
    if (isText(child)) return child.value.replace(/\u00a0/g, " ").trim().length > 0;
    if (!("tagName" in child) || child.tagName === "br") return false;
    if (child.tagName === "img") return true;
    return hasContent(child);
  });
}

function isPromo(element: ElementNode) {
  const classes = element.attrs.find(attr => attr.name === "class")?.value.split(/\s+/) ?? [];
  return classes.some(name => name === "adsbygoogle" || name === "cms-promo" || name.startsWith("cms-promo-")) ||
    element.attrs.some(attr => attr.name === "data-promo-block");
}

function safeLink(value: string | undefined) {
  if (!value?.trim()) return;
  const url = absoluteUrl(value.trim());
  if (!url || !["https:", "http:"].includes(url.protocol)) return;
  if (url.protocol === "http:") url.protocol = "https:";
  return url.href;
}

function tableParagraphs(table: ElementNode) {
  const lines: string[] = [];
  const scan = (node: Node) => {
    if (!("tagName" in node)) return;
    if (node.tagName === "tr") {
      const cells = node.childNodes.filter((child): child is ElementNode => "tagName" in child && (child.tagName === "td" || child.tagName === "th"))
        .map(cell => textOf(cell).replace(/\s+/g, " ").trim()).filter(Boolean);
      if (cells.length) lines.push(cells.join(" | "));
      return;
    }
    node.childNodes.forEach(scan);
  };
  scan(table);
  return parseFragment(lines.map(line => `<p>${escapeHtml(line)}</p>`).join("")).childNodes;
}

function socialEmbed(url: string) {
  const safe = escapeHtml(url);
  return parseFragment(`<blockquote><p><a href="${safe}">${safe}</a></p></blockquote>`).childNodes;
}

function transform(node: Node): Node[] {
  if (node.nodeName === "#text") return [node];
  if (!("tagName" in node)) return [];
  const tag = node.tagName;
  if (dropTags.has(tag) || isPromo(node)) return [];
  if (tag === "table") return tableParagraphs(node);
  node.childNodes = node.childNodes.flatMap(transform);
  if (tag === "img") {
    const raw = node.attrs.find(attr => attr.name === "src")?.value;
    const image = raw ? feedImage(raw) : undefined;
    if (!image) return [];
    const alt = node.attrs.find(attr => attr.name === "alt")?.value ?? "";
    const width = Number(node.attrs.find(attr => attr.name === "width")?.value);
    const height = Number(node.attrs.find(attr => attr.name === "height")?.value);
    const sized = image.href.includes("/rss/image?") ? image : width > 0 && height > 0 ? { width, height } : undefined;
    node.attrs = [
      { name: "src", value: image.href }, { name: "alt", value: alt },
      ...(sized ? [{ name: "width", value: String(sized.width) }, { name: "height", value: String(sized.height) }] : []),
    ];
    return [node];
  }
  const mapped = renameTags[tag] ?? tag;
  if (!allowedTags.has(mapped)) return node.childNodes;
  node.tagName = mapped;
  if (mapped === "a") {
    const href = safeLink(node.attrs.find(attr => attr.name === "href")?.value);
    if (!href) return node.childNodes;
    node.attrs = [{ name: "href", value: href }];
    return [node];
  }
  if (mapped === "br") {
    node.attrs = [];
    node.childNodes = [];
    return [node];
  }
  const plain = textOf(node).replace(/\u00a0/g, " ").trim();
  if (mapped === "p" && bareSocialUrl.test(plain) && node.childNodes.every(child => child.nodeName === "#text" || ("tagName" in child && child.tagName === "br"))) {
    return socialEmbed(plain);
  }
  if (["p", "h2", "h3", "h4", "figcaption", "figure"].includes(mapped) && !hasContent(node) && !(mapped === "figure" && node.childNodes.some(child => "tagName" in child && child.tagName === "img"))) return [];
  node.attrs = [];
  return [node];
}

function sourceHtml(article: FeedArticle) {
  return (typeof article.body === "object" ? article.body?.html : article.body) || article.body_html || "";
}

function legacyArticleHtml(body: string) {
  const fragment = parseFragment(body);
  function rewrite(parent: DefaultTreeAdapterTypes.ParentNode) {
    parent.childNodes = parent.childNodes.filter(node => {
      if (!("attrs" in node)) return true;
      const classes = node.attrs.find(attr => attr.name === "class")?.value.split(/\s+/) ?? [];
      if (["script", "nav", "header", "footer"].includes(node.tagName) ||
          classes.some(name => name === "adsbygoogle" || name === "cms-promo") ||
          node.attrs.some(attr => attr.name === "data-promo-block")) return false;
      for (const attr of node.attrs) {
        if ((attr.name === "href" || attr.name === "src") && attr.value.trim()) {
          const url = absoluteUrl(attr.value);
          if (url) attr.value = url.href;
        }
      }
      rewrite(node);
      return true;
    });
  }
  rewrite(fragment);
  return serialize(fragment);
}

function legacyCoverElements(value: string | null) {
  const url = value ? absoluteUrl(value) : undefined;
  if (!url || url.protocol !== "https:" || /(?:^\/_next\/image\/?$|\/opengraph-image\/?$)/.test(url.pathname)) return "";
  const mime = /\.jpe?g$/i.test(url.pathname) ? "image/jpeg" : /\.png$/i.test(url.pathname) ? "image/png" : "image/webp";
  return `<media:content url="${xml(url.href)}" medium="image" type="${mime}"/>
<enclosure url="${xml(url.href)}" length="0" type="${mime}"/>`;
}

function articleHtml(article: FeedArticle) {
  const fragment = parseFragment(sourceHtml(article));
  fragment.childNodes = fragment.childNodes.flatMap(transform);
  const body = serialize(fragment);
  const image = feedImage(article.cover_image_url);
  if (!image) return body;
  return `<figure><img src="${escapeHtml(image.href)}" alt="${escapeHtml(articleCoverAlt(article))}" width="${image.width}" height="${image.height}"></figure>${body}`;
}

function plainText(html: string) {
  return textOf(parseFragment(html) as unknown as Node).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function description(article: FeedArticle, html: string) {
  const excerpt = article.excerpt?.replace(/\s+/g, " ").trim();
  if (excerpt) return excerpt;
  const text = plainText(html);
  if (!text) return article.title.trim();
  if (text.length <= 200) return text;
  const cut = text.slice(0, 200);
  const space = cut.lastIndexOf(" ");
  return (space > 140 ? cut.slice(0, space) : cut).trim();
}

function modifiedAt(article: FeedArticle) {
  for (const value of [article.updated_at, article.published_at]) {
    if (value && Number.isFinite(Date.parse(value))) return value;
  }
  return new Date().toISOString();
}

function coverElements(value: string | null) {
  const image = feedImage(value);
  if (!image) return "";
  const url = xml(image.href);
  return `<media:content url="${url}" medium="image" type="${image.type}" width="${image.width}" height="${image.height}"/>
<media:thumbnail url="${url}" width="${image.width}" height="${image.height}"/>
<enclosure url="${url}" length="0" type="${image.type}"/>`;
}

function legacyItem(article: FeedArticle) {
  const url = xml(canonicalSite + articlePath(article.slug));
  const categories = [article.category, article.school, article.secondary_school]
    .filter((category): category is string => Boolean(category))
    .map(category => `<category>${xml(category)}</category>`).join("\n");
  return `<item>
<title>${xml(article.title)}</title>
<link>${url}</link>
<guid isPermaLink="true">${url}</guid>
<pubDate>${date(article.published_at)}</pubDate>
<dc:creator>${xml(articleAuthor(article))}</dc:creator>
${article.excerpt ? `<description>${xml(article.excerpt)}</description>` : ""}
<content:encoded>${cdata(legacyArticleHtml(sourceHtml(article)))}</content:encoded>
${categories}
${legacyCoverElements(article.cover_image_url)}
</item>`;
}

function item(article: FeedArticle) {
  const url = xml(canonicalSite + articlePath(article.slug));
  const source = sourceHtml(article);
  const modified = modifiedAt(article);
  return `<item>
<title>${xml(article.title)}</title>
<link>${url}</link>
<guid isPermaLink="true">${url}</guid>
<pubDate>${date(article.published_at)}</pubDate>
<atom:updated>${atomDate(modified)}</atom:updated>
<dc:creator>${xml(articleAuthor(article))}</dc:creator>
<description>${xml(description(article, source))}</description>
<content:encoded>${cdata(articleHtml(article))}</content:encoded>
${article.category ? `<category>${xml(article.category)}</category>` : ""}
${coverElements(article.cover_image_url)}
</item>`;
}

export function rssResponse(channel: Channel, articles: FeedArticle[], partner = false) {
  const built = articles.map(article => Date.parse(modifiedAt(article))).filter(Number.isFinite);
  const document = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>${xml(channel.title)}</title>
<link>${xml(canonicalSite + channel.path)}</link>
<description>${xml(channel.description)}</description>
<language>en-us</language>
<lastBuildDate>${date(partner ? new Date(built.length ? Math.max(...built) : Date.now()) : articles[0]?.published_at ?? new Date())}</lastBuildDate>
<atom:link rel="self" type="application/rss+xml" href="${xml(canonicalSite + channel.feedPath)}"/>
<image><url>${xml(canonicalSite + topTierRssLogo)}</url><title>Top Tier</title><link>${xml(canonicalSite)}</link></image>
${articles.map(article => partner ? item(article) : legacyItem(article)).join("\n")}
</channel>
</rss>`;
  return new Response(document, { headers: {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
  } });
}

export function redirectToMainFeed() {
  return new Response(null, { status: 308, headers: {
    Location: mainFeedPath,
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
  } });
}
