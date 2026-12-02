import { schoolEspnId, schools } from "@/lib/schools";
import type { Game, Sport } from "@/lib/schoolHub";

export const espnPaths = {
  football: { path: "football/college-football", group: 80 },
  basketball: { path: "basketball/mens-college-basketball", group: 50 },
} as const;
export const hubTeams = schools.map(school => ({ ...school, espnId: schoolEspnId(school) }));
const teams = new Map(hubTeams.filter(school => school.espnId).map(school => [String(school.espnId), school]));

export type EspnSeason = { year?: number; displayName?: string };
type Team = { id?: string; location?: string; shortDisplayName?: string; displayName?: string };
type Competitor = { team?: Team; homeAway?: string; score?: string | { value?: number } | null };
type Broadcast = { media?: { shortName?: string }; names?: string[] };
type Competition = {
  date?: string; neutralSite?: boolean; conferenceCompetition?: boolean; venue?: { fullName?: string };
  broadcasts?: Broadcast[]; competitors?: Competitor[]; status?: { type?: { name?: string; completed?: boolean } };
};
type Event = { id?: string; date?: string; season?: EspnSeason; competitions?: Competition[]; status?: Competition["status"] };
export type ScheduleFeed = { events?: Event[]; season?: EspnSeason & { type?: number }; leagues?: { season?: EspnSeason }[] };
export type PollFeed = { rankings?: {
  type?: string; name?: string; season?: EspnSeason; lastUpdated?: string; ranks?: { current?: number; team?: Team }[];
}[]; latestSeason?: EspnSeason };
type Group = {
  shortName?: string; name?: string; isConference?: boolean; children?: Group[];
  standings?: { entries?: { team?: Team; stats?: { name?: string; type?: string; value?: number }[] }[] };
};
export type StandingsFeed = Group & { season?: EspnSeason };
export type SyncGame = Pick<Game, "season" | "starts_at" | "opponent" | "opponent_slug" | "site" | "venue" |
  "tv" | "school_score" | "opponent_score" | "status"> & { external_id: string; is_conference_game: boolean | null };

export function seasonStart(season: EspnSeason | undefined, sport: Sport) {
  const name = season?.displayName?.match(/^\d{4}/)?.[0];
  return name ? Number(name) : season?.year ? season.year - (sport === "basketball" ? 1 : 0) : undefined;
}

function score(value: Competitor["score"]) {
  const raw = typeof value === "object" ? value?.value : value;
  const parsed = typeof raw === "number" || typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function tvNames(competition: Competition) {
  return [...new Set(competition.broadcasts?.flatMap(item => item.names ?? (item.media?.shortName ? [item.media.shortName] : [])))]
    .join(", ") || null;
}

function readGames(feed: ScheduleFeed, sport: Sport, teamId?: number) {
  const feedSeason = feed.season ?? feed.leagues?.[0]?.season;
  return (feed.events ?? []).flatMap(event => {
    const competition = event.competitions?.[0];
    const eventId = event.id;
    if (!competition || !eventId) return [];
    const startsAt = competition.date || event.date;
    const eventSeason = event.season;
    const season = seasonStart(eventSeason?.year && feedSeason?.year && eventSeason.year !== feedSeason.year
      ? eventSeason : { ...feedSeason, ...eventSeason }, sport);
    if (!startsAt || !Number.isFinite(Date.parse(startsAt)) || !season) return [];
    const competitors = competition.competitors ?? [];
    return competitors.flatMap(own => {
      const id = own.team?.id;
      if (!id || (teamId === undefined ? !teams.has(id) : id !== String(teamId))) return [];
      const opponent = competitors.find(item => item.team?.id && item.team.id !== id);
      const opponentTeam = opponent?.team;
      const linked = opponentTeam?.id ? teams.get(opponentTeam.id) : undefined;
      const name = linked?.name || opponentTeam?.location || opponentTeam?.shortDisplayName || opponentTeam?.displayName;
      if (!name || (own.homeAway !== "home" && own.homeAway !== "away" && !competition.neutralSite)) return [];
      const competitionStatus = competition.status?.type;
      const eventStatus = event.status?.type;
      const status = !competitionStatus?.completed && eventStatus?.completed ? eventStatus : competitionStatus ?? eventStatus;
      const ownScore = status?.completed ? score(own.score) : null;
      const opponentScore = status?.completed ? score(opponent?.score) : null;
      return [[id, {
        external_id: eventId, season, starts_at: startsAt, opponent: name, opponent_slug: linked?.slug ?? null,
        site: competition.neutralSite ? "neutral" : own.homeAway === "away" ? "away" : "home",
        venue: competition.venue?.fullName ?? null, tv: tvNames(competition),
        status: status?.name ?? (status?.completed ? "STATUS_FINAL" : null),
        school_score: opponentScore === null ? null : ownScore, opponent_score: ownScore === null ? null : opponentScore,
        is_conference_game: competition.conferenceCompetition ?? null,
      } satisfies SyncGame] as const];
    });
  });
}

export function readSchedule(feed: ScheduleFeed, sport: Sport, teamId: number): SyncGame[] {
  return readGames(feed, sport, teamId).map(([, game]) => game);
}

export const readScoreboardGames = (feed: ScheduleFeed, sport: Sport) => readGames(feed, sport);

const easternDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
export const scoreboardDay = (date: string) => easternDay.format(new Date(date)).replaceAll("-", "");

export function readScoreboard(feed: ScheduleFeed) {
  return (feed.events ?? []).flatMap(event => {
    const game = event.competitions?.[0];
    return event.id && game ? [[event.id, { flag: game.conferenceCompetition, tv: tvNames(game) }] as const] : [];
  });
}

function positive(value?: number) {
  return value && Number.isInteger(value) && value > 0 ? value : null;
}

export function readPolls(feed: PollFeed, sport: Sport) {
  const polls = feed.rankings?.flatMap(item => {
    const poll = /\bap\b|associated press/i.test(`${item.type} ${item.name}`) ? "AP" :
      sport === "football" && /\bcfp\b|college football playoff/i.test(`${item.type} ${item.name}`) ? "CFP" : undefined;
    const season = seasonStart(item.season ?? feed.latestSeason, sport);
    if (!poll || !season || !item.ranks?.some(rank => rank.team?.id && positive(rank.current))) return [];
    return [{
      poll, season, updatedAt: item.lastUpdated ?? "",
      ranks: new Map(item.ranks.flatMap(rank => rank.team?.id ? [[rank.team.id, positive(rank.current)] as const] : [])),
    }];
  }) ?? [];
  polls.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...new Map(polls.reverse().map(item => [`${item.season}:${item.poll}`, item])).values()];
}

export function pollRows(teams: { slug: string; id: number }[], sport: Sport, entry: ReturnType<typeof readPolls>[number], updatedAt: string) {
  return teams.map(({ slug, id }) => ({
    school_slug: slug, sport, season: entry.season, poll: entry.poll,
    national_rank: entry.ranks.get(String(id)) ?? null, updated_at: updatedAt, is_public: true,
  }));
}

export function readStandings(feed: StandingsFeed) {
  const standings = new Map<string, { rank: number | null; name: string }>();
  const walk = (group: Group) => {
    const name = group.shortName || group.name;
    if (group.isConference && name) {
      for (const entry of group.standings?.entries ?? []) {
        if (!entry.team?.id) continue;
        const place = entry.stats?.find(stat => stat.type === "playoffseed" || stat.name === "playoffSeed");
        standings.set(entry.team.id, { rank: positive(place?.value), name });
      }
    }
    for (const child of group.children ?? []) walk(child);
  };
  walk(feed);
  return standings;
}
