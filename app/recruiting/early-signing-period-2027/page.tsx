import Link from "next/link";
import { JsonLd } from "@/components/Editorial";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SigningTrackerExplorer } from "@/components/SigningTrackerExplorer";
import { SigningTrackerRows, signingPageSize } from "@/components/SigningTrackerRows";
import { editorialDate, itemList } from "@/lib/editorial";
import { pageMetadata } from "@/lib/pageMetadata";
import { SIGNING_CLASS_YEAR, SIGNING_TRACKER_PATH, signingHubPath } from "@/lib/schoolHub";
import { schools } from "@/lib/schools";
import { buildSigningTracker, loadSigningClass } from "@/lib/signingTracker";
import { breadcrumbSchema } from "@/lib/structuredData";

const title = `${SIGNING_CLASS_YEAR} Early Signing Period Tracker`;
export const metadata = pageMetadata(title,
  `Track the ${SIGNING_CLASS_YEAR} football signees and commits reported by On3 across Top Tier school hubs, updated daily.`,
  SIGNING_TRACKER_PATH);
export const dynamic = "force-static";
export const revalidate = 300;

export default async function SigningTrackerPage() {
  const { totals, recent, bySchool, conferences, lastSyncedAt } = buildSigningTracker(await loadSigningClass(), schools);
  const initial = recent.filter(entry => entry.status === "Signed").slice(0, signingPageSize);
  const filterEntries = recent.slice(0, 600).map(({ school_slug, player_name, position, status, stars, detail, announced_on, id }) => ({
    school_slug, player_name, position, status, stars, detail, announced_on, id,
  }));
  return <><Header tickerRevalidate={revalidate} /><main id="main-content" className="editorial shell newsroom-index signing-tracker">
    <div className="newsroom-heading">
      <nav className="signing-tracker-links" aria-label="Related pages"><Link href="/recruiting">Recruiting</Link><Link href="/schools">School Hubs</Link></nav>
      <h1>{title}</h1>
      <p>Track {recent.length.toLocaleString("en-US")} football players across {bySchool.length} of {schools.length} Top Tier school hubs.</p>
      {lastSyncedAt && <p>Last synced <time dateTime={lastSyncedAt}>{editorialDate(lastSyncedAt, true).replace(/\s(?:CST|CDT)$/, " CT")}</time>.</p>}
    </div>
    <dl className="signing-stats" aria-label="Signing totals">
      {([
        ["Signed", totals.signed], ["Verbal", totals.verbal], ["Schools with signees", totals.schoolsWithSignees],
      ] as const).map(([label, count]) => <div className="rail-card" key={label}>
        <dt>{label}</dt><dd>{count.toLocaleString("en-US")}</dd>
      </div>)}
    </dl>
    <SigningTrackerExplorer entries={filterEntries} bySchool={bySchool} conferences={conferences}
      schoolsWithoutEntries={schools.length - bySchool.length} initialCount={initial.length}
      initialSignees={<SigningTrackerRows entries={initial} schools={new Map(bySchool.map(school => [school.slug, school]))} />} />
    <JsonLd data={[
      breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Recruiting", path: "/recruiting" }, { name: title, path: SIGNING_TRACKER_PATH }]),
      ...(bySchool.length ? [itemList("Signees by school", bySchool.slice(0, 10).map(school => ({
        name: school.name, path: signingHubPath(school.slug),
      })))] : []),
    ]} />
  </main><Footer /></>;
}
