import Link from "next/link";
import { EditorialNewsletter, Story } from "@/components/Editorial";
import { SchoolSchedule, GameSite, type ScheduleGame } from "@/components/SchoolSchedule";
import { StoryImage } from "@/components/StoryImage";
import { WriterAvatar } from "@/components/WriterAvatar";
import type { Article } from "@/components/ArticleCard";
import { articlePath } from "@/lib/articlePaths";
import { articleCoverAlt } from "@/lib/articleCoverAlt";
import { writerPath } from "@/lib/writerPaths";
import { getSchoolBySlug, type School } from "@/lib/schools";
import { schoolLogo } from "@/lib/schoolColors";
import { schoolByName } from "@/lib/editorial";
import { boardsForSchool, chicagoZone, coachRoles, countdown, currentHubRanking, formatGameDate, formatGameTime, isUpcoming,
  ordinal, record, seasonGames, sports, type BoardEntry, type Sport } from "@/lib/schoolHub";
import type { schoolHubData } from "@/lib/schoolHubData";

type HubData = Awaited<ReturnType<typeof schoolHubData>>;
const displayDate = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, month: "short", day: "numeric", year: "numeric" });

function ArticleRow({ article }: { article: Article }) {
  const author = article.writer?.name || (typeof article.body === "object" && article.body?.author_name);
  return <article className="hub-article-row">
    {article.cover_image_url && <div className="hub-article-thumb">
      <StoryImage src={article.cover_image_url} alt={articleCoverAlt(article)} fill sizes="128px" />
    </div>}
    <div><h3><Link href={articlePath(article.slug)}>{article.title}</Link></h3>
      <div className="hub-meta">{article.writer ? <Link href={writerPath(article.writer.slug)}>{author}</Link> : author}
        {author && article.published_at && " · "}
        {article.published_at && <time dateTime={article.published_at}>{displayDate.format(new Date(article.published_at))}</time>}
      </div>
    </div>
  </article>;
}

function CoachingStaff({ coaches, mobile = false }: { coaches: HubData["coaches"]; mobile?: boolean }) {
  const staff = Object.entries(coachRoles).flatMap(([role, label]) => {
    const coach = coaches.find(entry => entry.role === role && entry.name.trim());
    return coach ? [{ ...coach, label }] : [];
  });
  if (!staff.length) return null;
  return <section className={`hub-card hub-coaching-${mobile ? "mobile" : "desktop"}`}><h2>Coaching staff</h2>
    <ul className="hub-coaches">{staff.map(coach => <li key={coach.role}>
      <WriterAvatar name={coach.name} source={coach.photo_url} size={42} />
      <div><div className="hub-meta">{coach.label}</div><strong>{coach.name}</strong>
        {coach.x_handle ? <a href={`https://x.com/${coach.x_handle}`} target="_blank" rel="noopener">@{coach.x_handle}</a> : <i>No public X account</i>}
      </div>
    </li>)}</ul>
  </section>;
}

function HubRail({ school, data, games, now }: { school: School; data: HubData; games: ScheduleGame[]; now: number }) {
  const records = (Object.keys(sports) as Sport[]).flatMap(sport => {
    const games = seasonGames(data.games, sport, now);
    if (!games.length) return [];
    const ranking = currentHubRanking(data.rankings, sport, games[0].season);
    const overall = record(games);
    const conference = school.conference && school.conference !== "Independent" ? school.conference : ranking?.conference_name;
    const conferenceRecord = conference ? record(games.filter(game => game.conference_game)) : undefined;
    const standingName = ranking?.conference_name?.trim() || conference;
    const standing = ranking?.conference_rank && standingName ? `${ordinal(ranking.conference_rank)} in ${standingName}` : undefined;
    return overall || conferenceRecord || ranking?.national_rank || standing
      ? [{ sport, overall, conference, conferenceRecord, ranking, standing }] : [];
  });
  const next = data.games.find(game => isUpcoming(game, now));
  const scheduleOnly = !records.length && !next && !games.length;
  return <aside className={`hub-rail${scheduleOnly ? " hub-rail-schedule-only" : ""}`} aria-label={`${school.name} team information`}>
    {records.length > 0 && <section className="hub-card"><h2>Record</h2>
      {records.map(({ sport, overall, conference, conferenceRecord, ranking, standing }) => <dl className="hub-records" key={sport}>
        {(overall || ranking?.national_rank) && <div><dt>{sports[sport]} overall</dt>
          <dd>{overall}{ranking?.national_rank && <span className="hub-rank-pill">{ranking.poll} #{ranking.national_rank}</span>}</dd>
        </div>}
        {conference && (conferenceRecord || standing) && <div><dt>{sports[sport]} {conference}</dt>
          <dd>{conferenceRecord}{standing && <small>{standing}</small>}</dd>
        </div>}
      </dl>)}
    </section>}
    {next && <section className="hub-card"><h2>Next game</h2>
      <p className="hub-kicker">{countdown(next.starts_at, now)}</p>
      <h3>{next.site === "away" ? "@ " : "vs "}{next.opponent}</h3>
      <p className="hub-meta">{[sports[next.sport], formatGameDate(next.starts_at), formatGameTime(next.starts_at), next.tv].filter(Boolean).join(" · ")}</p>
      <p className="hub-meta">{next.venue && <>{next.venue} · </>}<GameSite site={next.site} /></p>
    </section>}
    <SchoolSchedule games={games} now={now} />
    <SchoolSchedule games={games} now={now} mobile />
    <CoachingStaff coaches={data.coaches} />
  </aside>;
}

function Player({ entry }: { entry: BoardEntry }) {
  return <article className="hub-player">
    <p className="hub-kicker">{[entry.position, entry.status].filter(Boolean).join(" · ")}</p>
    <h3>{entry.player_name}</h3>
    {entry.stars && <p className="hub-meta">{entry.stars}-star</p>}
    {entry.detail && <p className="hub-meta">{entry.detail}</p>}
  </article>;
}

export function SchoolHubContent({ school, articles, data, now }: { school: School; articles: Article[]; data: HubData; now: number }) {
  const [lead, ...rest] = articles;
  const recruiting = data.entries.filter(entry => entry.board === "recruiting");
  const latestClass = recruiting[0]?.class_year;
  const commits = recruiting.filter(entry => entry.class_year === latestClass).slice(0, 4);
  const games = data.games.map(game => {
    const opponent = (game.opponent_slug && getSchoolBySlug(game.opponent_slug)) || schoolByName(game.opponent);
    return { ...game, opponent_slug: opponent ? opponent.slug : null, opponentLogo: opponent ? schoolLogo(opponent.slug) : undefined };
  });
  return <div className="hub-content">
    <div className="hub-top">
      {lead && <section aria-labelledby="hub-stories"><h2 id="hub-stories">Top Stories</h2>
        <Story article={lead} lead schoolLead />
        {rest.length > 0 && <div className="hub-secondary">{rest.slice(0, 2).map(article => <Story key={article.id} article={article} />)}</div>}
      </section>}
      <HubRail school={school} data={data} games={games} now={now} />
    </div>
    {(lead || data.links.length > 0) && <section className="hub-section"><h2>This Week</h2>
      <div className="hub-week">
        {lead && <div className="hub-card"><p className="hub-kicker">Top Tier</p><ArticleRow article={lead} /></div>}
        {data.links.length > 0 && <div className="hub-external">{data.links.map(item => <article className="hub-card" key={item.slot}>
          <p className="hub-kicker">{item.source}</p><h3><a href={item.url} target="_blank" rel="noopener">{item.headline}</a></h3>
          {item.writer_take && <p className="hub-meta"><strong>Writer take</strong> · {item.writer_take}</p>}
        </article>)}</div>}
      </div>
    </section>}
    <section className="hub-section"><div className="hub-section-title"><h2>{latestClass ? `${latestClass} class — recent commits` : "Recent commits"}</h2>
      <a href="#hub-boards">View full recruiting board →</a></div>
      {commits.length ? <div className="hub-commits">{commits.map(entry => <div className="hub-card" key={entry.id}><Player entry={entry} /></div>)}</div> :
        <p className="hub-card hub-empty">No commits posted yet</p>}
    </section>
    <section className="hub-section" id="hub-boards"><h2>Boards</h2><div className="hub-boards">
      {Object.entries(boardsForSchool).map(([key, board]) => {
        const entries = data.entries.filter(entry => entry.board === key);
        return <section className="hub-card" key={key}><h3>{board.title}</h3>
          {entries.length ? <ul>{entries.map(entry => <li key={entry.id}><Player entry={entry} /><small>{entry.class_year} class</small></li>)}</ul> :
            <p className="hub-meta">{board.empty}</p>}
        </section>;
      })}
    </div></section>
    <CoachingStaff coaches={data.coaches} mobile />
    {articles.length > 0 && <section className="hub-section"><h2>Latest {school.name} articles</h2>
      <div className="hub-card hub-article-list">{articles.map(article => <ArticleRow key={article.id} article={article} />)}</div>
    </section>}
    <EditorialNewsletter />
  </div>;
}
