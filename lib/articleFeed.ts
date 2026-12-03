import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { escapeHtml } from "@/lib/articleBlocks";
import { articleCategories, recruitingSections } from "@/lib/articleCategories";
import { articlePath, articleSlugPattern, isArticleSlug } from "@/lib/articlePaths";
import { publicArticles } from "@/lib/articleWorkflow";
import { topTierRssLogo } from "@/lib/brand";
import { editorialClient, taggedSchoolFilter } from "@/lib/editorial";
import { canonicalSite, mainFeedPath } from "@/lib/pageMetadata";
import { articleAuthor, attachWriters, type Writer } from "@/lib/writers";

type Category = typeof articleCategories[number];
type Channel = { title: string; description: string; path: string; feedPath: string };
type FeedArticle = {
  title: string; slug: string; excerpt: string | null;
  body: string | { html?: string; author_name?: string | null } | null;
  body_html: string | null; cover_image_url: string | null; category: string | null;
  school: string | null; secondary_school: string | null; published_at: string;
  author_name: string | null; writer_profile_id: string | null; writer?: Writer;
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
    .select("title,slug,excerpt,body,body_html,cover_image_url,category,school,published_at,author_name,writer_profile_id,secondary_school:body->>secondary_school")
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

const xmlChars = (value: string) => value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "");
const xml = (value: string) => escapeHtml(xmlChars(value));
const cdata = (value: string) => "<![CDATA[" + xmlChars(value).replaceAll("]]>", "]]]]><![CDATA[>") + "]]>";
const date = (value: string | Date) => new Date(value).toUTCString().replace(/ GMT$/, " +0000");

function absoluteUrl(value: string) {
  try { return new URL(value, canonicalSite + "/"); }
  catch { return undefined; }
}

function articleHtml(body: string) {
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

function coverElements(value: string | null) {
  const url = value ? absoluteUrl(value) : undefined;
  if (!url || url.protocol !== "https:" || /(?:^\/_next\/image\/?$|\/opengraph-image\/?$)/.test(url.pathname)) return "";
  const mime = /\.jpe?g$/i.test(url.pathname) ? "image/jpeg" : /\.png$/i.test(url.pathname) ? "image/png" : "image/webp";
  return `<media:content url="${xml(url.href)}" medium="image" type="${mime}"/>
<enclosure url="${xml(url.href)}" length="0" type="${mime}"/>`;
}

function item(article: FeedArticle) {
  const url = xml(canonicalSite + articlePath(article.slug));
  const body = (typeof article.body === "object" ? article.body?.html : article.body) || article.body_html || "";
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
<content:encoded>${cdata(articleHtml(body))}</content:encoded>
${categories}
${coverElements(article.cover_image_url)}
</item>`;
}

export function rssResponse(channel: Channel, articles: FeedArticle[]) {
  const document = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>${xml(channel.title)}</title>
<link>${xml(canonicalSite + channel.path)}</link>
<description>${xml(channel.description)}</description>
<language>en-us</language>
<lastBuildDate>${date(articles[0]?.published_at ?? new Date())}</lastBuildDate>
<atom:link rel="self" type="application/rss+xml" href="${xml(canonicalSite + channel.feedPath)}"/>
<image><url>${xml(canonicalSite + topTierRssLogo)}</url><title>Top Tier</title><link>${xml(canonicalSite)}</link></image>
${articles.map(item).join("\n")}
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
