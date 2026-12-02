import { currentHubRanking, ordinal, record, seasonGames, sports, type Game, type HubRanking, type Sport } from "@/lib/schoolHub";

export function SchoolRecordCard({ games, rankings, conference: schoolConference, now }: {
  games: Game[]; rankings: HubRanking[]; conference: string; now: number;
}) {
  const records = (Object.keys(sports) as Sport[]).flatMap(sport => {
    const current = seasonGames(games, sport, now);
    if (!current.length) return [];
    const { season } = current[0];
    const ranking = currentHubRanking(rankings, sport, season);
    const conferenceRanking = rankings.find(row => row.sport === sport && row.season === season && row.poll === "Standings");
    const conference = conferenceRanking?.conference_name?.trim() || schoolConference || "Conference";
    const conferenceRecord = record(current.filter(game => game.is_conference_game ?? game.conference_game));
    const standing = conferenceRecord && conferenceRanking?.conference_rank
      ? `${ordinal(conferenceRanking.conference_rank)} in ${conference}` : null;
    return [{
      sport, conference, ranking, standing,
      overall: record(current) ?? "0–0",
      conferenceRecord: conferenceRecord ?? "0–0",
    }];
  });
  if (!records.length) return null;

  return <section className="hub-card" aria-labelledby="hub-record-title">
    <h2 id="hub-record-title">Record</h2>
    <dl className="hub-records">
      {records.flatMap(({ sport, overall, conference, conferenceRecord, ranking, standing }) => [
        <div key={sport + "-overall"} className="hub-record-tile">
          <dt>{sports[sport]} overall</dt>
          <dd><span>{overall}</span>
            {ranking?.national_rank ? <>{" "}<span className="hub-rank-pill">{ranking.poll} #{ranking.national_rank}</span></> : null}
          </dd>
        </div>,
        <div key={sport + "-conference"} className="hub-record-tile">
          <dt>{sports[sport]} {conference}</dt>
          <dd><span>{conferenceRecord}</span>{standing && <>{" "}<small>{standing}</small></>}</dd>
        </div>,
      ])}
    </dl>
  </section>;
}
