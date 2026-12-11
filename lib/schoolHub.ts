export const sports = { football: "Football", basketball: "Basketball" } as const;
export const TRANSFERS_CLASS_YEAR = 2027;
export const SIGNING_CLASS_YEAR = 2027;
export const SIGNING_TRACKER_PATH = `/recruiting/early-signing-period-${SIGNING_CLASS_YEAR}`;
export const signingHubPath = (slug: string) => `/schools/${slug}#hub-boards`;
export const coachRoles = { head: "Head Coach", offense: "Offensive Coordinator", defense: "Defensive Coordinator" } as const;
export const boardsForSchool = {
  recruiting: { title: "Recruiting class board", empty: "No recruiting entries yet", statuses: ["Verbal", "Signed"] },
  portal: { title: "Portal tracker", empty: "No portal entries yet", statuses: ["Expected", "Entered", "Committed", "Withdrawn"] },
  transfers: { title: "Transfers in & out", empty: `No ${TRANSFERS_CLASS_YEAR} portal moves yet`, statuses: ["In", "Out"] },
} as const;
export const externalSources = ["Rivals", "247Sports", "On3"] as const;
export const gameSites = ["home", "away", "neutral"] as const;
export const canManageSchoolHubs = (role?: string | null) => role === "owner" || role === "admin";
export type ManagedHubEntry<T> = T & { is_public: boolean };
export type Sport = keyof typeof sports;
export type Game = {
  id: string; sport: Sport; season: number; starts_at: string; opponent: string; opponent_slug: string | null;
  opponent_rank: number | null; opponent_record: string | null; site: typeof gameSites[number]; venue: string | null; tv: string | null;
  conference_game: boolean; is_conference_game?: boolean; status?: string | null; school_score: number | null; opponent_score: number | null;
};
export type Coach = { role: keyof typeof coachRoles; name: string; photo_url: string | null; x_handle: string | null };
export type HubRanking = {
  sport: Sport; season: number; poll: string; national_rank: number | null;
  conference_rank: number | null; conference_name: string | null;
};
export type ExternalStory = { slot: number; source: string; headline: string; url: string; writer_take: string | null };
export type BoardEntry = {
  id: string; board: keyof typeof boardsForSchool; class_year: number; announced_on: string;
  player_name: string; position: string | null; status: string; stars: number | null; detail: string | null;
  headshot_url?: string | null;
  portal_status?: string | null;
  last_seen_at?: string | null;
};
export const chicagoZone = "America/Chicago";
const day = new Intl.DateTimeFormat("en-CA", { timeZone: chicagoZone, year: "numeric", month: "2-digit", day: "2-digit" });
export const gameDay = (date: string | number) => day.format(new Date(date));
const fullDate = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, weekday: "long", month: "long", day: "numeric" });
const startTime = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, hour: "numeric", minute: "2-digit" });
export const formatGameTime = (date: string) => startTime.format(new Date(date)) + " CT";
export const formatGameDate = (date: string) => fullDate.format(new Date(date));
const checkedDate = new Intl.DateTimeFormat("en-US", { timeZone: chicagoZone, month: "short", day: "numeric" });
export function formatCheckedAt(iso?: string | null) {
  const date = Date.parse(iso ?? "");
  return Number.isFinite(date) ? `Checked ${checkedDate.format(date)}, ${startTime.format(date)} CT` : "";
}
export const isFinal = (game: Game) => game.school_score !== null && game.opponent_score !== null;
export const isUpcoming = (game: Game, now: number) =>
  !isFinal(game) && !/CANCEL|POSTPON/i.test(game.status ?? "") && Date.parse(game.starts_at) >= now;
export function compactSchedule<T extends Game>(games: T[], now: number) {
  const upcoming = games.filter(game => isUpcoming(game, now)).slice(0, 14);
  const remaining = 14 - upcoming.length;
  const recent = remaining ? games.filter(game => !isUpcoming(game, now)).slice(-remaining) : [];
  return [...recent, ...upcoming];
}
export function countdown(date: string, now: number) {
  const days = Math.round((Date.parse(gameDay(date)) - Date.parse(gameDay(now))) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}
export function result(game: Game) {
  if (game.school_score === null || game.opponent_score === null) return undefined;
  return game.school_score > game.opponent_score ? "W" : game.school_score < game.opponent_score ? "L" : "T";
}
export function seasonGames(games: Game[], sport: Sport, now: number) {
  const sorted = games.filter(game => game.sport === sport).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const current = sorted.find(game => isUpcoming(game, now)) ?? sorted.at(-1);
  return sorted.filter(game => game.season === current?.season);
}
export function currentHubRanking(rankings: HubRanking[], sport: Sport, season: number | undefined) {
  // The database supplies rows newest first.
  const current = rankings.filter(row => row.season === season && row.sport === sport && row.poll !== "Standings");
  const latest = current[0];
  const ap = current.find(row => row.poll.trim().toUpperCase() === "AP");
  const cfp = current.find(row => row.poll.trim().toUpperCase() === "CFP");
  if (sport === "football" && cfp?.national_rank) return cfp;
  if (sport === "football" && cfp && !cfp.national_rank && ap) return ap;
  return latest;
}

export function ordinal(rank: number) {
  const suffix = rank % 100 >= 11 && rank % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[rank % 10] ?? "th";
  return `${rank}${suffix}`;
}
export function record(games: Game[]) {
  const outcomes = games.map(result);
  const [wins, losses, ties] = ["W", "L", "T"].map(outcome => outcomes.filter(value => value === outcome).length);
  return wins + losses + ties ? `${wins}–${losses}${ties ? `–${ties}` : ""}` : undefined;
}
