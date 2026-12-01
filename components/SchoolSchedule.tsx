"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import { chicagoZone, compactSchedule, formatGameDate, formatGameTime, gameDay, isFinal, isUpcoming, result, sports, type Game, type Sport } from "@/lib/schoolHub";

export type ScheduleGame = Game & { opponentLogo?: string };
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, month: "short", day: "numeric" });

export function GameSite({ site }: { site: Game["site"] }) {
  return <span className={`hub-game-site hub-game-${site}`}>{site}</span>;
}

function Matchup({ game, compact = false }: { game: ScheduleGame; compact?: boolean }) {
  const size = compact ? 22 : 32;
  const label = <>{game.site === "away" ? "@ " : "vs "}{game.opponent_rank != null && `#${game.opponent_rank} `}{game.opponent}
    {compact && game.site === "neutral" && " (N)"}
    {game.opponent_slug && <span aria-hidden="true"> →</span>}</>;
  return <div className="hub-matchup">
    {game.opponentLogo && <Image src={game.opponentLogo} alt={`${game.opponent} logo`} width={size} height={size} />}
    <div>{game.opponent_slug ? <Link href={`/schools/${game.opponent_slug}`}>{label}</Link> : <strong>{label}</strong>}
      {!compact && game.opponent_record && <small>{game.opponent_record}</small>}
      {!compact && <small className="hub-game-mobile-date">{shortDate.format(new Date(game.starts_at))}{game.tv && ` · ${game.tv}`}</small>}
    </div>
  </div>;
}

export function SchoolSchedule({ games, now, compact = false }: { games: ScheduleGame[]; now: number; compact?: boolean }) {
  const id = useId();
  const [sport, setSport] = useState<Sport>("football");
  const [expanded, setExpanded] = useState(false);
  const schedule = games.filter(game => game.sport === sport);
  const titleId = id + "-title";
  const resultsId = id + "-results";
  const toggle = <div className="hub-sport-toggle" role="group" aria-label="Schedule sport">
    {(Object.keys(sports) as Sport[]).map(value => <button key={value} type="button" aria-pressed={value === sport}
      aria-controls={resultsId} onClick={() => { if (value !== sport) { setSport(value); setExpanded(false); } }}>{sports[value]}</button>)}
  </div>;
  const empty = `No ${sports[sport].toLowerCase()} games posted yet.`;
  if (compact) {
    const visible = expanded ? schedule : compactSchedule(schedule, now);
    return <section className="hub-card hub-schedule-compact" aria-labelledby={titleId}>
      <h2 id={titleId}>Schedule</h2>
      {toggle}
      <div id={resultsId} aria-live="polite">
        {schedule.length ? <ul className="hub-schedule-rows">{visible.map(game => {
          const outcome = result(game);
          return <li key={game.id}>
            <time dateTime={game.starts_at}>{shortDate.format(new Date(game.starts_at))}</time>
            <Matchup game={game} compact />
            <span className={outcome ? `hub-outcome-${outcome}` : undefined}>
              {outcome ? `${outcome} ${game.school_score}–${game.opponent_score}` : formatGameTime(game.starts_at)}
            </span>
          </li>;
        })}</ul> : <p className="hub-empty">{empty}</p>}
      </div>
      {schedule.length > 14 && <button type="button" className="hub-schedule-expand" aria-expanded={expanded}
        aria-controls={resultsId} onClick={() => setExpanded(value => !value)}>{expanded ? "Show less" : "Full schedule"}</button>}
    </section>;
  }
  const next = schedule.find(game => isUpcoming(game, now))?.id;
  const latest = schedule.findLast(isFinal)?.id;
  const days = new Map<string, ScheduleGame[]>();
  for (const game of schedule) {
    const date = gameDay(game.starts_at);
    const group = days.get(date) ?? [];
    group.push(game);
    days.set(date, group);
  }
  return <section className="hub-section hub-schedule-full" aria-labelledby={titleId}>
    <div className="hub-section-title"><h2 id={titleId}>Schedule</h2>
      {toggle}
    </div>
    <div id={resultsId} aria-live="polite">
      {schedule.length ? <div className="hub-card hub-schedule">
        <table aria-label={`${sports[sport]} schedule`}>
          <thead><tr><th scope="col">Matchup</th><th scope="col">Date</th><th scope="col">Score / Time</th>
            <th scope="col">TV</th><th scope="col">Stadium</th><th scope="col">Site</th></tr></thead>
          {[...days].map(([date, dayGames]) => <tbody key={date}>
            <tr className="hub-game-day"><th scope="rowgroup" colSpan={6}>{formatGameDate(dayGames[0].starts_at)}</th></tr>
            {dayGames.map(game => {
              const outcome = result(game);
              return <tr key={game.id} className={`hub-game-row${game.id === next || game.id === latest ? " hub-game-highlight" : ""}`}>
                <td><Matchup game={game} /></td><td className="hub-game-detail">{shortDate.format(new Date(game.starts_at))}</td>
                <td className={outcome ? `hub-outcome-${outcome}` : undefined}>
                  {outcome ? `${outcome} ${game.school_score}–${game.opponent_score}` : formatGameTime(game.starts_at)}</td>
                <td className="hub-game-detail">{game.tv || "—"}</td><td className="hub-game-detail">{game.venue || "—"}</td>
                <td><GameSite site={game.site} /></td>
              </tr>;
            })}
          </tbody>)}
        </table>
      </div> : <p className="hub-card hub-empty">{empty}</p>}
    </div>
  </section>;
}
