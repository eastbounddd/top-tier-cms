import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, SchoolBadge } from "@/components/Editorial";
import { SchoolHubContent } from "@/components/SchoolHubContent";
import { schoolHubData } from "@/lib/schoolHubData";
import "./school-hub.css";
import { XAccountLink } from "@/components/XAccountLink";
import { stories, storyList } from "@/lib/editorial";
import { canonicalSite, pageMetadata } from "@/lib/pageMetadata";
import { schoolColors, schoolPrimaryPill, schoolTheme } from "@/lib/schoolColors";
import { getSchoolBySlug, schools } from "@/lib/schools";
import { breadcrumbSchema } from "@/lib/structuredData";

export const revalidate = 60;
export const dynamic = "force-static";
export const generateStaticParams = () => schools.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const school = getSchoolBySlug((await params).slug);
  if (!school) return {};
  if (school.slug === "lsu") return pageMetadata(
    "LSU Football & Sports News, Analysis, and Recruiting",
    "Follow the latest LSU Tigers football and sports news, recruiting updates, analysis, and original reporting from Top Tier.",
    "/schools/lsu",
  );
  return pageMetadata(`${school.name} Football News, Analysis & Reporting`, `Follow the latest ${school.name} football news, analysis and original reporting from Top Tier, with updates from across college sports.`, `/schools/${school.slug}`);
}

export default async function SchoolPage({ params }: { params: Promise<{ slug: string }> }) {
  const school = getSchoolBySlug((await params).slug);
  if (!school) notFound();
  const [articles, data] = await Promise.all([
    stories({ taggedSchools: [school.name], limit: 40 }), schoolHubData(school.slug),
  ]);
  const displayHandle = school.xDisplayHandle || school.xHandle;
  const path = `/schools/${school.slug}`;
  return <>
    <Header ticker={false} />
    <main id="main-content" className="editorial school-hub shell" style={schoolTheme(school.slug)}>
      <div className="school-banner">
        <div className="school-banner-identity"><SchoolBadge school={school} size={44} banner /><div><h1>{school.name}</h1><p>School Hub · Football · Recruiting · Basketball</p><span className="free-note">✓ 100% Free · No Paywalls</span></div></div>
        {school.xHandle && <div className="school-banner-social">
          <XAccountLink handle={school.xHandle} className="school-follow-pill" label={`Follow @${displayHandle}`}
            compactLabel={(displayHandle?.length ?? 0) > 12 ? `@${displayHandle}` : undefined} />
          <span>{schoolColors(school.slug).abbr} beat</span>
        </div>}
      </div>
      <nav className="editorial-breadcrumb school-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><Link href="/schools">Schools</Link><span aria-hidden="true">›</span><span aria-current="page">{school.name}</span></nav>
      <div style={{
        "--hub-primary-ink": schoolPrimaryPill(school.slug).color,
        "--hub-accent-ink": schoolPrimaryPill(school.slug).color === "#FFFFFF" ? schoolColors(school.slug).primary :
          `color-mix(in srgb, ${schoolColors(school.slug).primary} 45%, #111)`,
        "--hub-tint": `color-mix(in srgb, ${schoolColors(school.slug).primary} 8%, white)`,
      } as React.CSSProperties}><SchoolHubContent school={school} articles={articles} data={data} now={Date.now()} /></div>
    </main>
    <Footer />
    <JsonLd data={[breadcrumbSchema([{ name: "Schools", path: "/schools" }, { name: school.name, path }]), storyList(`${school.name} stories`, articles),
      ...(school.xHandle ? [{ "@context": "https://schema.org", "@type": "WebPage", url: canonicalSite + path,
        about: { "@type": "SportsTeam", name: school.name }, sameAs: `https://x.com/${school.xHandle}` }] : []),
    ]} />
  </>;
}
