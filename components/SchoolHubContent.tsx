import Link from "next/link";
import { EditorialNewsletter, SchoolBeatCard, Story } from "@/components/Editorial";
import { SchoolSchedule, GameSite, type ScheduleGame } from "@/components/SchoolSchedule";
import { SchoolRecordCard } from "@/components/SchoolRecordCard";
import { On3Credit } from "@/components/On3Credit";
import { SchoolBoardHeadshot } from "@/components/SchoolBoardHeadshot";
import { SchoolBoardList } from "@/components/SchoolBoardList";
import { SchoolLogoImage } from "@/components/SchoolLogoImage";
import { StoryImage } from "@/components/StoryImage";
import { WriterAvatar } from "@/components/WriterAvatar";
import type { Article } from "@/components/ArticleCard";
import { articlePath } from "@/lib/articlePaths";
import { articleCoverAlt } from "@/lib/articleCoverAlt";
import { writerPath } from "@/lib/writerPaths";
import { getSchoolBySlug, type School } from "@/lib/schools";
import { schoolLogo } from "@/lib/schoolColors";
import { schoolByName } from "@/lib/editorial";
import { boardsForSchool, chicagoZone, coachRoles, countdown, formatCheckedAt, formatGameDate, formatGameTime, isUpcoming, TRANSFERS_CLASS_YEAR,
  sports, type BoardEntry } from "@/lib/schoolHub";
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
  const next = games.find(game => isUpcoming(game, now));
  const opponentHeading = next && <h3>{next.site === "away" ? "@ " : "vs "}{next.opponent}</h3>;
  const scheduleOnly = !games.length && !school.xHandle;
  return <aside className={`hub-rail${scheduleOnly ? " hub-rail-schedule-only" : ""}`} aria-label={`${school.name} team information`}>
    <SchoolRecordCard games={games} rankings={data.rankings} conference={school.conference} now={now} />
    {next && <section className="hub-card"><h2>Next game</h2>
      <p className="hub-kicker">{countdown(next.starts_at, now)}</p>
      {next.opponentLogo ? <div className="hub-next-matchup">
        <SchoolLogoImage src={next.opponentLogo} darkSrc={next.opponentDarkLogo} alt={`${next.opponent} logo`} width={48} height={48} />
        {opponentHeading}
      </div> : opponentHeading}
      <p className="hub-meta">{[sports[next.sport], formatGameDate(next.starts_at), formatGameTime(next.starts_at), next.tv].filter(Boolean).join(" · ")}</p>
      <p className="hub-meta">{next.venue && <>{next.venue} · </>}<GameSite site={next.site} /></p>
    </section>}
    <SchoolSchedule games={games} now={now} />
    <SchoolSchedule games={games} now={now} mobile />
    <CoachingStaff coaches={data.coaches} />
    <SchoolBeatCard school={school} />
  </aside>;
}

function Player({ entry, showClass = false }: { entry: BoardEntry; showClass?: boolean }) {
  const { stars } = entry;
  const kicker = entry.board === "transfers"
    ? [entry.position?.toUpperCase(), entry.status.toUpperCase(), entry.portal_status?.toUpperCase()]
    : [entry.position, entry.status];
  return <article className="hub-player">
    <SchoolBoardHeadshot name={entry.player_name} source={entry.headshot_url} />
    <div className="hub-player-copy">
      <p className="hub-kicker">{kicker.filter(Boolean).join(" · ")}</p>
      <h3>{entry.player_name}</h3>
      {stars != null && <div className="hub-player-stars" role="img" aria-label={`${stars} out of 5 stars`}>
        {Array.from({ length: 5 }, (_, index) => <svg key={index} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"
          fill={index < stars ? "#F5B700" : "#D1D5DB"}>
          <path d="m12 2 3.1 6.3 7 .9-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-4.9 7-.9L12 2z" />
        </svg>)}
      </div>}
      {entry.detail && <p className="hub-meta">{entry.detail}</p>}
      {showClass && <small>{entry.class_year} class</small>}
    </div>
  </article>;
}

export function SchoolHubContent({ school, articles, data, now }: { school: School; articles: Article[]; data: HubData; now: number }) {
  const [lead, ...rest] = articles;
  const recruiting = data.entries.filter(entry => entry.board === "recruiting");
  const latestClass = recruiting[0]?.class_year;
  const commits = recruiting.filter(entry => entry.class_year === latestClass).slice(0, 4);
  const games = data.games.map(game => {
    const opponent = (game.opponent_slug && getSchoolBySlug(game.opponent_slug)) || schoolByName(game.opponent);
    return {
      ...game,
      opponent_slug: opponent ? opponent.slug : null,
      opponentLogo: opponent && schoolLogo(opponent.slug),
      opponentDarkLogo: opponent?.darkLogo,
    };
  });
  return <div className="hub-content">
    <div className="hub-top">
      {lead && <section aria-labelledby="hub-stories"><h2 id="hub-stories">Top Stories</h2>
        <Story article={lead} lead schoolLead />
        {rest.length > 0 && <div className="hub-secondary">
          {rest.slice(0, 6).map((article, index) => <div className={index >= 2 ? "hub-secondary-desktop" : undefined} key={article.id}>
            <Story article={article} />
          </div>)}
        </div>}
        <Link className="hub-more-stories" href="#latest-school-articles">More {school.name} stories →</Link>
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
      {commits.length ? <>
        <div className="hub-commits">{commits.map(entry => <div className="hub-card" key={entry.id}><Player entry={entry} /></div>)}</div>
        <On3Credit />
      </> :
        <p className="hub-card hub-empty">No commits posted yet</p>}
    </section>
    <section className="hub-section" id="hub-boards"><h2>Boards</h2><div className="hub-boards">
      {(["recruiting", "transfers"] as const).map(key => {
        const board = boardsForSchool[key];
        const transfers = key === "transfers";
        const entries = data.entries.filter(entry => entry.board === key &&
          (!transfers || entry.class_year === TRANSFERS_CLASS_YEAR));
        const count = `${entries.length} ${entries.length === 1 ? "player" : "players"}`;
        let newestCheck = -Infinity;
        if (transfers) {
          for (const entry of entries) {
            const checked = Date.parse(entry.last_seen_at ?? "");
            if (checked > newestCheck) newestCheck = checked;
          }
        }
        const checkedAt = Number.isFinite(newestCheck) ? formatCheckedAt(new Date(newestCheck).toISOString()) : "";
        const subline = transfers
          ? [`${TRANSFERS_CLASS_YEAR} class`, entries.length ? count : null, checkedAt].filter(Boolean).join(" · ")
          : count;
        return <section className="hub-card" key={key}><h3>{board.title}</h3>
          <p className="hub-meta hub-board-count">{subline}</p>
          {entries.length ? <>
            <SchoolBoardList label={`${board.title}, ${count}`} count={entries.length}>
              {entries.map(entry => <li key={entry.id}><Player entry={entry} showClass={!transfers} /></li>)}
            </SchoolBoardList>
            <On3Credit />
          </> :
            <p className="hub-meta">{board.empty}</p>}
        </section>;
      })}
    </div></section>
    <CoachingStaff coaches={data.coaches} mobile />
    {articles.length > 0 && <section className="hub-section" id="latest-school-articles"><h2>Latest {school.name} articles</h2>
      <div className="hub-card hub-article-list">{articles.map(article => <ArticleRow key={article.id} article={article} />)}</div>
    </section>}
    <EditorialNewsletter />
  </div>;
}
