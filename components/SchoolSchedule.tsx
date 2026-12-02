"use client";

import { SchoolLogoImage } from "@/components/SchoolLogoImage";
import Link from "next/link";
import { useId, useState } from "react";
import { chicagoZone, compactSchedule, formatGameTime, result, sports, type Game, type Sport } from "@/lib/schoolHub";

export type ScheduleGame = Game & { opponentLogo?: string; opponentDarkLogo?: string };
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, month: "short", day: "numeric" });

export function GameSite({ site }: { site: Game["site"] }) {
  return <span className={`hub-game-site hub-game-${site}`}>{site}</span>;
}

function Matchup({ game }: { game: ScheduleGame }) {
  const label = <>{game.site === "away" ? "@ " : "vs "}{game.opponent_rank != null && `#${game.opponent_rank} `}{game.opponent}
    {game.site === "neutral" && " (N)"}
    {game.opponent_slug && <span aria-hidden="true"> →</span>}</>;
  return <div className="hub-matchup">
    {game.opponentLogo && <SchoolLogoImage src={game.opponentLogo} darkSrc={game.opponentDarkLogo} alt={`${game.opponent} logo`} width={22} height={22} />}
    <div>{game.opponent_slug ? <Link href={`/schools/${game.opponent_slug}`}>{label}</Link> : <strong>{label}</strong>}
    </div>
  </div>;
}

export function SchoolSchedule({ games, now, mobile = false }: { games: ScheduleGame[]; now: number; mobile?: boolean }) {
  const id = useId();
  const available = (Object.keys(sports) as Sport[]).filter(sport => games.some(game => game.sport === sport));
  const [sport, setSport] = useState<Sport>("football");
  const selected = mobile && !available.includes(sport) ? available[0] : sport;
  const [expanded, setExpanded] = useState(false);
  const schedule = games.filter(game => game.sport === selected);
  const titleId = id + "-title";
  const resultsId = id + "-results";
  const toggle = <div className="hub-sport-toggle" role="group" aria-label="Schedule sport">
    {(mobile ? available : Object.keys(sports) as Sport[]).map(value => <button key={value} type="button" aria-pressed={value === selected}
      aria-controls={resultsId} onClick={() => { if (value !== selected) { setSport(value); setExpanded(false); } }}>{sports[value]}</button>)}
  </div>;
  const empty = `No ${sports[selected ?? "football"].toLowerCase()} games posted yet.`;
  if (mobile && !available.length) return null;
  const visible = expanded ? schedule : compactSchedule(schedule, now);
  return <section className={`hub-card hub-schedule-compact${mobile ? " hub-schedule-mobile" : " hub-schedule-desktop"}`} aria-labelledby={titleId}>
      <h2 id={titleId}>Schedule</h2>
      {toggle}
      <div id={resultsId} aria-live="polite">
        {schedule.length ? <ul className="hub-schedule-rows">{visible.map(game => {
          const outcome = result(game);
          return <li key={game.id}>
            <time dateTime={game.starts_at}>{shortDate.format(new Date(game.starts_at))}</time>
            <Matchup game={game} />
            <span title={!outcome && mobile && game.tv ? game.tv : undefined} className={outcome ? `hub-outcome-${outcome}` : undefined}>
              {outcome ? `${outcome} ${game.school_score}–${game.opponent_score}` : formatGameTime(game.starts_at)}
              {!outcome && mobile && game.tv && <small className="hub-mobile-tv">{" \u00b7 "}{game.tv}</small>}
            </span>
          </li>;
        })}</ul> : <p className="hub-empty">{empty}</p>}
      </div>
      {schedule.length > 14 && <button type="button" className="hub-schedule-expand" aria-expanded={expanded}
        aria-controls={resultsId} onClick={() => setExpanded(value => !value)}>{expanded ? "Show less" : "Full schedule"}</button>}
  </section>;
}
