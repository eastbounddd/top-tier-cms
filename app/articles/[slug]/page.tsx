import { StoryLabels } from "@/components/StoryLabels";
import { articleSponsorship, tagSponsoredLinks } from "@/lib/articleSponsorship";
import { articleCoverAlt } from "@/lib/articleCoverAlt";
import { recruitingSections } from "@/lib/articleCategories";
import { writerPath } from "@/lib/writerPaths";
import { KeyTakeaways } from "@/components/KeyTakeaways";
import { withFollowPromo } from "@/lib/articleBlocks";
import { publicArticles } from "@/lib/articleWorkflow";
import { breadcrumbSchema, schemaJson } from "@/lib/structuredData";
import Link from "next/link";
import Image from "next/image";
import { articleAuthor, writerXHandle, type Writer } from "@/lib/writers";
import { WriterCard } from "@/components/WriterCard";
import { ArticleMoreOn } from "@/components/ArticleMoreOn";
import { pickMoreOnSchool } from "@/lib/relatedStories";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { RenderedArticleContent } from "@/components/RenderedArticleContent";
import { ArticleByline } from "@/components/ArticleByline";
import { topTierLogo } from "@/lib/brand";
import { writerProfilePhoto } from "@/lib/writerPhoto";
import { ArticleRecirculation } from "@/components/ArticleRecirculation";
import { PreferredSource } from "@/components/PreferredSource";
import { PreferredSourceButton } from "@/components/PreferredSourceButton";
import { EditorialNewsletter, JsonLd, LiveBoards, MoreStories, QuickJump, SchoolBeatCard } from "@/components/Editorial";
import { articlePath, editorialClient, itemList, legacyArticleSlug, schoolByName, stories } from "@/lib/editorial";
import { articlePresentation, authoredTakeaways, takeawayLead } from "@/lib/articlePresentation";
import { schoolLabelStyle, schoolTheme, schoolXAvatar } from "@/lib/schoolColors";
import { getArticleImage, getXShareArticleUrl, siteUrl } from "@/lib/articleSocialImage";
import { rssAlternates, socialCardUrl } from "@/lib/pageMetadata";
import { coverWidth, coverHeight } from "@/lib/articleCover";
import { optimizeArticleBodyImages } from "@/lib/articleBodyImages";

export const revalidate = 60;
export const dynamic = "force-static";
export const generateStaticParams = () => [];

const getArticle = cache(async (slug: string) => {
  if (slug.trim().length < 3) return null;
  const supabase = editorialClient();
  const lookup = (value: string) => supabase.from("articles").select("*,writer:writer_profiles!writer_profile_id(*)").eq("slug", value).or(publicArticles()).maybeSingle();
  let { data, error } = await lookup(slug);
  if (!data && !error && slug === legacyArticleSlug) ({ data, error } = await lookup("n"));
  if (error) throw new Error(error.message);

  return data ? { ...data, writer: data.writer as Writer | null } : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getArticle(slug);

  if (!data) {
    return {
      title: "Story Not Found",
      robots: { index: false, follow: false },
    };
  }

  const canonical = siteUrl + articlePath(data.slug);
  const socialImage = socialCardUrl(articlePath(data.slug));
  const imageAlt = articleCoverAlt(data);
  const description =
    data.excerpt?.replace(/[#\p{Extended_Pictographic}]/gu, "").replace(/\s+/g, " ").trim().slice(0,160) ||
    "Read the latest college football news, analysis and original reporting from Top Tier.";

  return {
    title: data.title,
    description,
    alternates: { canonical, types: rssAlternates() },
    openGraph: {
      type: "article",
      siteName: "Top Tier",
      title: data.title,
      description,
      url: canonical,
      publishedTime: data.published_at || undefined,
      modifiedTime: data.content_updated_at || data.updated_at || data.published_at || undefined,
      authors: [articleAuthor(data)],
      section: data.category,
      images: [
        {
          url: socialImage,
          secureUrl: socialImage,
          alt: imageAlt,
          type: "image/jpeg",
          width: 1200,
          height: 630,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      site: "@TopTierStateX",
      title: data.title,
      description,
      images: [{ url: socialImage, secureUrl: socialImage, alt: imageAlt }],
    },
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await getArticle((await params).slug);
  if (!data) notFound();

  const rawBody = (typeof data.body === "object" ? data.body?.html : data.body) || data.body_html || "";
  const { body, ranks, methodology, criteria, takeaways } = articlePresentation(rawBody, data.excerpt, authoredTakeaways(data.body));
  const writer = data.writer;
  const author = articleAuthor(data);
  const school = schoolByName(data.school);
  const schoolSlug = school?.slug || data.school?.trim().toLowerCase().replace(/\s+/g, "-");
  const beat = school;
  const photo = writerProfilePhoto(writer?.profile_image);
  const staff = /^@?top\s*tier(?:[\s-]|$)/i.test(author);
  const staffSchool = staff ? schoolByName(author.replace(/^@?top\s*tier\s*[-\u2013\u2014]?\s*/i, "").split(/\s+[-\u2013\u2014]\s+/)[0]) || school : undefined;
  const staffAvatar = staffSchool && schoolXAvatar(staffSchool.slug);
  const brandLogo = staff && !photo && !staffAvatar;
  const bylineImage = photo || staffAvatar || (brandLogo ? topTierLogo.src : undefined);
  const taggedSchools = [...new Set([data.school, data.body?.secondary_school].filter((name): name is string =>
    typeof name === "string" && Boolean(name.trim())))];
  const handle = writer ? writerXHandle(writer) : null;
  const coverAlt = articleCoverAlt(data);
  const { sponsored, name: partnerName } = articleSponsorship(data);
  const articleHtml = optimizeArticleBodyImages(withFollowPromo(body, data.body?.auto_follow === true));
  const football = { name: "College Football", path: "/college-football" };
  const recruitingSection = Object.values(recruitingSections).find(section => section.label === data.category);
  const topic = school ? { name: school.name, path: `/schools/${school.slug}` } :
    recruitingSection ? { name: recruitingSection.label, path: recruitingSection.path } :
    data.school === "Recruiting" || data.category === "Recruiting" ? { name: "Recruiting", path: "/recruiting" } :
    data.category === "College Basketball" ? { name: data.category, path: "/basketball" } :
    data.category === "College Football" ? football : { name: data.school || data.category || "Latest", path: "/articles" };
  const crumbs = topic.path === football.path ? [football] : [football, topic];
  const path = articlePath(data.slug);
  const canonical = siteUrl + path;
  const image = getArticleImage(data);
  const socialImage = socialCardUrl(path);
  const published = data.published_at || undefined;
  const modified = data.content_updated_at || data.updated_at || published;
  const caption = typeof data.body?.cover_caption === "string" ? data.body.cover_caption : "";
  const credit = typeof data.body?.cover_credit === "string" ? data.body.cover_credit : "";

  const heisman = /\bheisman\b/i.test(data.title);
  const schools = [...new Set(taggedSchools.map(name => schoolByName(name)?.name).filter((name): name is string => Boolean(name)))];
  const basketball = data.category === recruitingSections.basketball.label || /basketball/i.test(data.category || "") || path === articlePath(legacyArticleSlug) ||
    (data.category === "Other News" && /basketball|\bCBB\b/i.test(data.title + " " + (data.excerpt || "")));
  const fallbackCategory = basketball ? "College Basketball" : "College Football";
  const categoryQuery = stories({ category: data.category, limit: 8 });
  const [schoolStories, topicStories, categoryStories, generalStories, optimizedHtml] = await Promise.all([
    schools.length ? stories({ taggedSchools: schools, limit: 9 }) : Promise.resolve([]),
    heisman ? stories({ titleContains: "Heisman", limit: 8 }) : categoryQuery,
    categoryQuery,
    stories({ limit: 14 }),
    articleHtml,
  ]);
  const otherStories = (items: typeof schoolStories) => {
    const seen = new Set([path]);
    return items.filter(story => {
      const storyPath = articlePath(story.slug);
      if (story.id === data.id || seen.has(storyPath)) return false;
      seen.add(storyPath);
      return true;
    });
  };
  const schoolLabels = new Map<string, string>();
  const schoolSidebar = otherStories(schoolStories).filter(story => {
    const secondary = typeof story.body === "object" ? story.body?.secondary_school : undefined;
    const match = [story.school, secondary].map(tag => schoolByName(tag)?.name)
      .find(name => name && schools.includes(name));
    if (match) schoolLabels.set(story.id, match);
    return Boolean(match);
  }).slice(0, 6);
  const sidebar = schoolSidebar.length ? schoolSidebar :
    otherStories(await stories({ category: fallbackCategory, limit: 9 })).slice(0, 6);
  const sidebarSchools = schools.filter(name => schoolSidebar.some(story => schoolLabels.get(story.id) === name));
  const sidebarTitle = `More ${sidebarSchools.join(" & ") || fallbackCategory}`;
  const moreOnSchool = school ?? schoolByName(data.body?.secondary_school);
  const moreOn = pickMoreOnSchool({ current: data, school: moreOnSchool, schoolStories, categoryStories, generalStories });
  const nextPath = moreOn.next && articlePath(moreOn.next.slug);
  const railStories = nextPath ? sidebar.filter(story => articlePath(story.slug) !== nextPath) : sidebar;
  const usedPaths = new Set([...sidebar, ...moreOn.more].map(story => articlePath(story.slug)));
  if (nextPath) usedPaths.add(nextPath);
  const related = otherStories([...schoolStories, ...topicStories, ...generalStories])
    .filter(story => !usedPaths.has(articlePath(story.slug)));
  const organization = { "@id": `${siteUrl}/#organization` };
  const news = {
    "@context": "https://schema.org", "@type": "NewsArticle",
    headline: data.title, description: data.excerpt || (takeaways[0] ? Object.values(takeawayLead(takeaways[0])).join("") : data.title),
    image: [{ "@type": "ImageObject", url: socialImage, width: 1200, height: 630 }],
    datePublished: published, dateModified: modified,
    author: [{ "@type": /^@?tops*tier/i.test(author) ? "Organization" : "Person", name: author, ...(writer ? { url: siteUrl + writerPath(writer.slug) } : {}), ...(photo ? { image: new URL(photo, siteUrl).href } : {}) }],
    publisher: { "@type": "Organization", ...organization, name: "Top Tier Media" }, mainEntityOfPage: canonical,
    ...(taggedSchools.length ? { about: taggedSchools.map(name => ({ "@type": "Thing", name })), keywords: taggedSchools.join(", ") } : {}),
  };
  const rankLinks = ranks.map(({ anchor, number, name }) => <li key={anchor}><a href={`#${anchor}`}>#{number} <span>{name}</span></a></li>);

  return <>
    <Header />
    <main id="main-content" className="editorial editorial-article shell" style={schoolTheme(schoolSlug)}>
      <nav className="editorial-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link>{crumbs.map(crumb =>
        <span key={crumb.path}><span aria-hidden="true">/</span><Link href={crumb.path}>{crumb.name}</Link></span>)}</nav>
      <div className="editorial-article-grid">
        <article className="reading-column">
          <div className="story-flags">
            {school ? <Link className="editorial-pill school-label" href={topic.path} style={schoolLabelStyle(school.slug)}>{topic.name}</Link>
              : <Link className="editorial-pill" href={topic.path}>{topic.name}</Link>}
            <StoryLabels article={data} now={Date.now()} sponsored={sponsored} />
          </div>
          <h1>{data.title}</h1>
          {sponsored && <p className="sponsored-disclosure"><strong>Partner content.</strong>{" "}
            {partnerName ? `This article is sponsored by ${partnerName}.` : "This article is sponsored."} Top Tier may earn a commission.
          </p>}
          {data.excerpt && <p className="editorial-dek">{data.excerpt}</p>}
          <ArticleByline name={author} profile={writer ? writerPath(writer.slug) : undefined}
            image={bylineImage} brandLogo={brandLogo} published={published} modified={modified}
            title={data.title} url={canonical} xUrl={getXShareArticleUrl(data.slug, image)} />
          <PreferredSourceButton school={school} />
          {data.cover_image_url && <figure className="editorial-cover">
            <div className="article-cover-frame">
              <Image width={coverWidth} height={coverHeight} sizes="(max-width: 820px) 100vw, 700px"
                unoptimized={!/^https:\/\/(?:[^/]+\.)?supabase\.co\//i.test(data.cover_image_url) && !data.cover_image_url.startsWith("/")}
                className="cover" src={data.cover_image_url} alt={coverAlt} priority fetchPriority="high" />
            </div>
            {(caption || credit) && <figcaption>{[caption, credit].filter(Boolean).join(" · ")}</figcaption>}
          </figure>}
          <KeyTakeaways bullets={takeaways} schoolAccent={Boolean(school)} />
          {ranks.length > 0 ? <>
            {(criteria.length > 0 || methodology) && <section className="takeaways"><h2>Ranking Criteria</h2>
              {criteria.length > 0 ? <ul>{criteria.map(text => <li key={text}>{text}</li>)}</ul> : <p>{methodology}</p>}
            </section>}
            <nav className="rank-jumps" aria-label="Jump to rank"><ul>{rankLinks}</ul></nav>
          </> : null}
          <RenderedArticleContent html={sponsored ? tagSponsoredLinks(optimizedHtml, partnerName, true) : optimizedHtml} className="prose editorial-prose" sponsored={sponsored} />
          <ArticleMoreOn selection={moreOn} schoolName={moreOnSchool?.name} schoolLabels={schoolLabels} />
          {writer && <WriterCard writer={writer} />}
        </article>
        <aside className="editorial-rail">
          {ranks.length > 0 ? <QuickJump ranks={ranks} /> : beat && <SchoolBeatCard school={beat} hub={Boolean(school)} />}
          <LiveBoards />
          <MoreStories title={sidebarTitle} articles={railStories} schoolLabels={schoolLabels} className={nextPath ? "more-on-rail" : undefined} />
        </aside>
      </div>
      <EditorialNewsletter article />
      {data.body?.preferred_source !== false && <PreferredSource />}
      <ArticleRecirculation articles={related.slice(0, 5)} />
    </main>
    <Footer newsletter={false} />
    <JsonLd data={[news, breadcrumbSchema([...crumbs, { name: data.title, path }]),
      ...(ranks.length ? [itemList("Ranking", ranks.map(rank => ({ name: rank.name, path: `${path}#${rank.anchor}` })))] : [])]} />
  </>;
}
