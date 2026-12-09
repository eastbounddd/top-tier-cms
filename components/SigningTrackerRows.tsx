import Link from "next/link";
import { signingHubPath } from "@/lib/schoolHub";
import type { SigningEntry, SigningSchool } from "@/lib/signingTracker";

const on3Date = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
export const signingPageSize = 50;

export function SigningTrackerRows({ entries, schools }: {
  entries: SigningEntry[]; schools: ReadonlyMap<string, Pick<SigningSchool, "name">>;
}) {
  if (!entries.length) return null;
  return <ul className="signing-entries">
    {entries.map(entry => <li key={entry.id}>
      <div className="signing-player">
        <strong>{entry.player_name}</strong>
        {entry.position && <span>{entry.position}</span>}
        {entry.stars != null && <span className="signing-stars" aria-label={`${entry.stars} stars`}>{entry.stars} stars</span>}
      </div>
      <div className="signing-entry-meta">
        <Link href={signingHubPath(entry.school_slug)}>{schools.get(entry.school_slug)?.name}</Link>
        <span>{entry.status}</span>
        <time dateTime={entry.announced_on}>Announced {on3Date.format(new Date(entry.announced_on))}</time>
      </div>
      {entry.detail && <p>{entry.detail}</p>}
    </li>)}
  </ul>;
}
