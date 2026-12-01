"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { chicagoZone, formatGameDate, formatGameTime, gameDay, isFinal, isUpcoming, result, sports, type Game, type Sport } from "@/lib/schoolHub";

export type ScheduleGame = Game & { opponentLogo?: string };
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, month: "short", day: "numeric" });

export function GameSite({ site }: { site: Game["site"] }) {
  return <span className={`hub-game-site hub-game-${site}`}>{site}</span>;
}

function Matchup({ game }: { game: ScheduleGame }) {
  const label = <>{game.site === "away" ? "@ " : "vs "}{game.opponent_rank != null && `#${game.opponent_rank} `}{game.opponent}
    {game.opponent_slug && <span aria-hidden="true"> →</span>}</>;
  return <div className="hub-matchup">
    {game.opponentLogo && <Image src={game.opponentLogo} alt={`${game.opponent} logo`} width={32} height={32} />}
    <div>{game.opponent_slug ? <Link href={`/schools/${game.opponent_slug}`}>{label}</Link> : <strong>{label}</strong>}
      {game.opponent_record && <small>{game.opponent_record}</small>}
      <small className="hub-game-mobile-date">{shortDate.format(new Date(game.starts_at))}{game.tv && ` · ${game.tv}`}</small>
    </div>
  </div>;
}

export function SchoolSchedule({ games, now }: { games: ScheduleGame[]; now: number }) {
  const [sport, setSport] = useState<Sport>("football");
  const schedule = games.filter(game => game.sport === sport);
  const next = schedule.find(game => isUpcoming(game, now))?.id;
  const latest = schedule.findLast(isFinal)?.id;
  const days = new Map<string, ScheduleGame[]>();
  for (const game of schedule) {
    const date = gameDay(game.starts_at);
    const group = days.get(date) ?? [];
    group.push(game);
    days.set(date, group);
  }
  return <section className="hub-section" aria-labelledby="hub-schedule-title">
    <div className="hub-section-title"><h2 id="hub-schedule-title">Schedule</h2>
      <div className="hub-sport-toggle" role="group" aria-label="Schedule sport">
        {(Object.keys(sports) as Sport[]).map(value => <button key={value} type="button" aria-pressed={value === sport}
          aria-controls="hub-schedule-results" onClick={() => setSport(value)}>{sports[value]}</button>)}
      </div>
    </div>
    <div id="hub-schedule-results" aria-live="polite">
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
      </div> : <p className="hub-card hub-empty">No {sports[sport].toLowerCase()} games posted yet.</p>}
    </div>
  </section>;
}
