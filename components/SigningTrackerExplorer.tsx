"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { On3Credit } from "@/components/On3Credit";
import { SigningTrackerRows, signingPageSize } from "@/components/SigningTrackerRows";
import { signingHubPath } from "@/lib/schoolHub";
import type { SigningEntry, SigningSchool } from "@/lib/signingTracker";

const statuses = ["Signed", "Verbal", "All"] as const;
type Status = typeof statuses[number];

export function SigningTrackerExplorer({ entries, bySchool, conferences, schoolsWithoutEntries, initialSignees, initialCount }: {
  entries: SigningEntry[];
  bySchool: SigningSchool[];
  conferences: string[];
  schoolsWithoutEntries: number;
  initialSignees: ReactNode;
  initialCount: number;
}) {
  const [status, setStatus] = useState<Status>("Signed");
  const [conference, setConference] = useState("");
  const [school, setSchool] = useState("");
  const [limit, setLimit] = useState(signingPageSize);
  const summaries = new Map(bySchool.map(summary => [summary.slug, summary]));
  const conferenceSchools = bySchool.filter(summary => !conference || summary.conference === conference);
  const schoolOptions = [...conferenceSchools].sort((a, b) => a.name.localeCompare(b.name));
  const filtered = entries.filter(entry => (status === "All" || entry.status === status) &&
    (!conference || summaries.get(entry.school_slug)?.conference === conference) &&
    (!school || entry.school_slug === school));
  const selected = summaries.get(school);
  const countKey = status === "Signed" ? "signed" : status === "Verbal" ? "verbal" : "total";
  const matchingTotal = selected?.[countKey] ?? conferenceSchools.reduce((sum, summary) => sum + summary[countKey], 0);
  const useInitial = !conference && !school && status === "Signed" && limit === signingPageSize;
  const displayed = useInitial ? initialCount : Math.min(limit, filtered.length);
  const missingSignees = selected && selected.signed > entries.filter(entry =>
    entry.school_slug === selected.slug && entry.status === "Signed").length;
  const extraOnHub = selected && (matchingTotal > filtered.length || missingSignees);
  return <>
    <section className="recruiting-section" aria-labelledby="latest-signees">
      <h2 id="latest-signees">Latest signees</h2>
      <div className="signing-filters">
        <div className="filter-pills" role="group" aria-label="Recruiting status">
          {statuses.map(label => <button type="button" key={label} aria-pressed={status === label}
            onClick={() => { setStatus(label); setLimit(signingPageSize); }}>{label}</button>)}
        </div>
        <label>Conference
          <select value={conference} onChange={event => {
            const value = event.target.value;
            setConference(value);
            if (school && value && selected?.conference !== value) setSchool("");
            setLimit(signingPageSize);
          }}>
            <option value="">All conferences</option>
            {conferences.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>School
          <select value={school} onChange={event => { setSchool(event.target.value); setLimit(signingPageSize); }}>
            <option value="">All schools</option>
            {schoolOptions.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </select>
        </label>
      </div>
      <p className="signing-list-note" aria-live="polite">{displayed
        ? `Showing ${displayed} of ${matchingTotal} ${status === "Signed" ? "signees" : "entries"}`
        : matchingTotal ? "No matching entries in the recent window." : status === "Signed" ? "No signees yet." : "No matching entries yet."}</p>
      {useInitial ? initialSignees : <SigningTrackerRows entries={filtered.slice(0, limit)} schools={summaries} />}
      {filtered.length > limit && <button type="button" className="newsroom-more" onClick={() => setLimit(limit + signingPageSize)}>Show more</button>}
      {extraOnHub && <p className="signing-list-note"><Link href={signingHubPath(selected.slug)}>
        See all {matchingTotal > filtered.length ? matchingTotal : selected.signed} on the {selected.name} hub
      </Link></p>}
      <p className="signing-list-note">Dates are as reported by On3.</p>
      <On3Credit />
    </section>
    <section className="recruiting-section" aria-labelledby="signees-by-school">
      <h2 id="signees-by-school">Signees by school</h2>
      {conferenceSchools.length > 0 && <table className="signing-school-table" role="table" aria-labelledby="signees-by-school">
        <thead role="rowgroup"><tr role="row">
          {["School", "Conference", "Signed", "Verbal", "Total"].map(label =>
            <th key={label} scope="col" role="columnheader">{label}</th>)}
        </tr></thead>
        <tbody role="rowgroup">{conferenceSchools.map(summary => <tr key={summary.slug} role="row">
          <th scope="row" role="rowheader"><Link href={signingHubPath(summary.slug)}>{summary.name}</Link></th>
          <td role="cell" className="signing-school-conference">{summary.conference}</td>
          {(["signed", "verbal", "total"] as const).map(key => <td key={key} role="cell">
            <span className="signing-mobile-label" aria-hidden="true">{key}</span>{summary[key]}
          </td>)}
        </tr>)}</tbody>
      </table>}
      {schoolsWithoutEntries > 0 && <p className="signing-list-note">
        {schoolsWithoutEntries} hub {schoolsWithoutEntries === 1 ? "school has" : "schools have"} no On3 recruiting entries yet.
      </p>}
      <On3Credit />
    </section>
  </>;
}
