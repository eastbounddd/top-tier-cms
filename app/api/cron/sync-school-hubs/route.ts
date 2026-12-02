import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { espnPaths, hubTeams, pollRows, readPolls, readSchedule, readScoreboard, readScoreboardGames, readStandings,
  scoreboardDay, seasonStart, type PollFeed, type ScheduleFeed, type StandingsFeed, type SyncGame } from "@/lib/schoolHubEspn";
import { gameDay, type Sport } from "@/lib/schoolHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const espn = "https://site.api.espn.com/apis/";
const sports = Object.keys(espnPaths) as Sport[];
const hour = 3_600_000;
const sitePath = (sport: Sport) => `site/v2/sports/${espnPaths[sport].path}`;
const isSchedule = (body: ScheduleFeed) => Array.isArray(body?.events);
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const scored = (game: SyncGame) => game.school_score !== null && game.opponent_score !== null;

type Job = { slug: string; id: number; sport: Sport };
type Pending = {
  school_slug: string; sport: Sport; season: number; external_id: string | null;
  starts_at: string; opponent: string; opponent_slug: string | null;
};
type ScoreboardWork = { sport: Sport; day: string; entries: { job: Job; game: SyncGame }[] };
const jobKey = ({ slug, sport }: Job) => `${sport}:${slug}`;
const eventKey = (sport: Sport, id: string) => `${sport}:${id}`;
const schedulePath = ({ sport, id }: Job) => `${sitePath(sport)}/teams/${id}/schedule`;

function matches(row: Pending, game: SyncGame) {
  if (row.external_id) return row.external_id === game.external_id;
  return row.season === game.season && gameDay(row.starts_at) === gameDay(game.starts_at) &&
    (Boolean(row.opponent_slug && row.opponent_slug === game.opponent_slug) ||
      row.opponent.trim().toLowerCase() === game.opponent.trim().toLowerCase());
}

async function pool<T>(items: T[], run: (item: T) => Promise<void>, concurrency = 8) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, async () => {
    while (index < items.length) await run(items[index++]);
  }));
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || header.length !== expected.length || !timingSafeEqual(header, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "Supabase sync credentials are missing" }, { status: 500 });
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
  });
  const recentOnly = new URL(request.url).searchParams.get("mode") === "recent";
  const counts = { gamesInserted: 0, gamesUpdated: 0, rankingsUpdated: 0, standingsUpdated: 0 };
  const sportCounts = () => ({ finalsWritten: 0, pollRowsUpserted: 0, standingsRowsUpserted: 0 });
  const bySport = { football: sportCounts(), basketball: sportCounts() };
  const errors: string[] = [];
  const changed = new Set<string>();
  const fail = (operation: string, error: unknown) => {
    const message = error && typeof error === "object" && "message" in error ? String(error.message) : String(error);
    errors.push(`${operation}: ${message}`);
    console.error("School hub sync", operation, message);
  };
  const now = Date.now();
  const from = now - 36 * hour;
  const to = now + 12 * hour;
  const timestamp = new Date(now).toISOString();
  const deadline = now + (recentOnly ? 90_000 : 260_000);
  // Reserve time for the fetch, any database write it triggers, and revalidation.
  const canStart = (time = Date.now()) => time + 16_000 < deadline;
  let recentWorkSkipped = 0;
  let fullWorkSkipped = 0;
  let nextCall = 0;
  async function feed<T>(path: string, validate: (body: T) => boolean): Promise<T> {
    let failure: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const time = Date.now();
      const slot = Math.max(time, nextCall);
      if (!canStart(slot)) throw new Error("ESPN time budget exhausted");
      nextCall = slot + 250;
      if (slot > time) await delay(slot - time);
      try {
        const response = await fetch(espn + path, { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error(`ESPN HTTP ${response.status}`);
        const body = await response.json() as T;
        if (!validate(body)) throw new Error("Unexpected ESPN response");
        return body;
      } catch (error) { failure = error; }
    }
    throw failure;
  }

  const mapped = hubTeams.flatMap(school => {
    if (school.espnId) return [{ slug: school.slug, id: school.espnId }];
    fail(school.slug, "Missing ESPN team ID");
    return [];
  });
  const jobs = mapped.flatMap(team => sports.map(sport => ({ ...team, sport })));
  const byTeam = new Map(jobs.map(job => [eventKey(job.sport, String(job.id)), job]));
  const scoreboards = new Map<string, Promise<ScheduleFeed>>();
  const details = new Map<string, ReturnType<typeof readScoreboard>[number][1]>();
  const recentFinals = new Map<Job, Map<string, SyncGame>>();
  function scoreboard(sport: Sport, day: string) {
    const key = eventKey(sport, day);
    let pending = scoreboards.get(key);
    if (!pending) {
      pending = feed(`${sitePath(sport)}/scoreboard?groups=${espnPaths[sport].group}&limit=1000&dates=${day}`, isSchedule);
      scoreboards.set(key, pending);
    }
    return pending;
  }

  function enrich(game: SyncGame, sport: Sport): SyncGame {
    const extra = details.get(eventKey(sport, game.external_id));
    return { ...game, is_conference_game: game.is_conference_game ?? extra?.flag ?? null, tv: game.tv ?? extra?.tv ?? null };
  }

  function scheduleGame(job: Job, game: SyncGame): SyncGame {
    const final = recentFinals.get(job)?.get(game.external_id);
    return enrich(final ? {
      ...game, ...final, tv: final.tv ?? game.tv, venue: final.venue ?? game.venue,
      is_conference_game: final.is_conference_game ?? game.is_conference_game,
    } : game, job.sport);
  }

  async function saveGames({ slug, sport }: Job, games: SyncGame[]) {
    if (!games.length) return true;
    try {
      const batch = [...new Map(games.map(game => [game.external_id, game])).values()];
      const { data, error } = await db.rpc("sync_school_hub_games", { hub_slug: slug, hub_sport: sport, games: batch });
      if (error) throw error;
      counts.gamesInserted += data.inserted;
      counts.gamesUpdated += data.updated;
      bySport[sport].finalsWritten += data.finals ?? 0;
      if (data.inserted || data.updated) changed.add(slug);
      for (const id of data.conflicts) fail(`${slug} ${sport} event ${id}`, "Multiple legacy games matched");
      return true;
    } catch (error) {
      fail(`${slug} ${sport} save games`, error);
      return false;
    }
  }

  async function readPending() {
    try {
      const { data, error } = await db.from("school_hub_games")
        .select("school_slug,sport,season,external_id,starts_at,opponent,opponent_slug")
        .gte("starts_at", new Date(from).toISOString()).lte("starts_at", timestamp)
        .or("school_score.is.null,opponent_score.is.null");
      if (error) throw error;
      const pending = new Map<string, Pending[]>();
      for (const row of data as Pending[]) {
        const key = `${row.sport}:${row.school_slug}`;
        const rows = pending.get(key) ?? [];
        rows.push(row);
        pending.set(key, rows);
      }
      return pending;
    } catch (error) {
      fail("recent unscored games", error);
      return new Map<string, Pending[]>();
    }
  }

  const rankings = Promise.all(sports.flatMap(sport => [syncPolls(sport), syncStandings(sport)]));
  const pendingRead = readPending();
  const recent = new Map<Job, SyncGame[]>();
  const days = new Set([scoreboardDay(new Date(to).toISOString())]);
  for (let time = from; time <= to; time += 12 * hour) days.add(scoreboardDay(new Date(time).toISOString()));
  await pool(sports.flatMap(sport => [...days].map(day => ({ sport, day }))), async ({ sport, day }) => {
    try {
      const payload = await scoreboard(sport, day);
      for (const [id, extra] of readScoreboard(payload)) details.set(eventKey(sport, id), extra);
      for (const [id, game] of readScoreboardGames(payload, sport)) {
        const job = byTeam.get(eventKey(sport, id));
        if (!job) continue;
        const batch = recent.get(job) ?? [];
        batch.push(game);
        recent.set(job, batch);
        if (scored(game)) {
          const finals = recentFinals.get(job) ?? new Map<string, SyncGame>();
          finals.set(game.external_id, game);
          recentFinals.set(job, finals);
        }
      }
    } catch (error) { fail(`${sport} scoreboard ${day}`, error); }
  });

  const pending = await pendingRead;
  const unresolved = new Map<Job, Pending[]>();
  // Save scoreboard finals for existing unscored rows before any general work.
  await pool(jobs.filter(job => pending.has(jobKey(job))), async job => {
    if (!canStart()) { recentWorkSkipped++; return; }
    const rows = pending.get(jobKey(job))!;
    const games = recent.get(job) ?? [];
    const finals = games.filter(game => scored(game) && rows.some(row => matches(row, game)));
    if (await saveGames(job, finals)) {
      const resolved = new Set(finals.map(game => game.external_id));
      recent.set(job, games.filter(game => !resolved.has(game.external_id)));
    }
    const missing = rows.filter(row => !finals.some(game => matches(row, game)));
    if (missing.length) unresolved.set(job, missing);
  });
  const fetchedSchedules = new Map<Job, ScheduleFeed>();
  await pool([...unresolved], async ([job, rows]) => {
    if (!canStart()) { recentWorkSkipped++; return; }
    try {
      const payload = await feed(schedulePath(job), isSchedule);
      fetchedSchedules.set(job, payload);
      await saveGames(job, readSchedule(payload, job.sport, job.id)
        .filter(game => scored(game) && rows.some(row => matches(row, game)))
        .map(game => scheduleGame(job, game)));
    } catch (error) { fail(`${job.slug} ${job.sport} recent schedule`, error); }
  });
  await pool([...recent], async ([job, games]) => {
    if (!canStart()) { recentWorkSkipped++; return; }
    await saveGames(job, games.filter(game => {
      const start = Date.parse(game.starts_at);
      return start >= from && start <= to;
    }));
  });

  if (!recentOnly) {
    const supplemental: { job: Job; path: string }[] = [];
    const needsDetails = new Map<string, ScoreboardWork>();
    async function syncSchedule(job: Job, path: string, primary: boolean) {
      if (!canStart()) { fullWorkSkipped++; return; }
      try {
        const { sport, id } = job;
        const cached = primary ? fetchedSchedules.get(job) : undefined;
        const payload = cached ?? await feed(path, isSchedule);
        const games = readSchedule(payload, sport, id).map(game => scheduleGame(job, game));
        // Commit each team's primary games before requesting history or metadata.
        await saveGames(job, games);
        for (const game of games) {
          if (game.is_conference_game !== null && scored(game)) continue;
          const day = scoreboardDay(game.starts_at);
          if (Date.parse(game.starts_at) > now && game.is_conference_game !== null) continue;
          const key = eventKey(sport, day);
          const group = needsDetails.get(key) ?? { sport, day, entries: [] };
          group.entries.push({ job, game });
          needsDetails.set(key, group);
        }
        if (primary && payload.season?.year) {
          const type = payload.season.type === 3 ? 2 : 3;
          supplemental.push({ job, path: `${path}?season=${payload.season.year}&seasontype=${type}` });
        }
      } catch (error) { fail(`${job.slug} ${job.sport} ${primary ? "schedule" : "supplemental schedule"}`, error); }
    }
    await pool(jobs, job => syncSchedule(job, schedulePath(job), true));
    async function syncDetails() {
      const groups = [...needsDetails.values()].sort((a, b) => b.day.localeCompare(a.day));
      needsDetails.clear();
      await pool(groups, syncDay, 3);
    }
    async function syncDay({ sport, day, entries }: ScoreboardWork) {
      if (!canStart()) { fullWorkSkipped++; return; }
      try {
        const payload = await scoreboard(sport, day);
        const extra = new Map(readScoreboard(payload));
        const games = new Map(readScoreboardGames(payload, sport).map(([id, game]) => [`${id}:${game.external_id}`, game]));
        const batches = new Map<Job, SyncGame[]>();
        for (const { job, game } of entries) {
          const metadata = extra.get(game.external_id);
          const boardGame = games.get(`${job.id}:${game.external_id}`);
          const final = boardGame && scored(boardGame) ? boardGame : game;
          if (metadata?.flag == null && !metadata?.tv && final === game) continue;
          const batch = batches.get(job) ?? [];
          batch.push({ ...final, is_conference_game: metadata?.flag ?? final.is_conference_game, tv: final.tv ?? metadata?.tv ?? null });
          batches.set(job, batch);
        }
        await pool([...batches], async ([job, batch]) => {
          if (Date.now() + 9_000 >= deadline) { fullWorkSkipped++; return; }
          await saveGames(job, batch);
        });
      } catch (error) { fail(`${sport} scoreboard ${day}`, error); }
    }
    await syncDetails();
    await pool(supplemental, ({ job, path }) => syncSchedule(job, path, false));
    await syncDetails();
  }

  await rankings;
  async function syncPolls(sport: Sport) {
    try {
      const payload = await feed<PollFeed>(`${sitePath(sport)}/rankings`, body => Array.isArray(body?.rankings));
      const polls = readPolls(payload, sport);
      if (!polls.length) throw new Error("ESPN did not supply a usable poll");
      for (const entry of polls) {
        const rows = pollRows(mapped, sport, entry, timestamp);
        if (!rows.length) continue;
        const { error } = await db.from("school_hub_rankings").upsert(rows,
          { onConflict: "school_slug,sport,season,poll", defaultToNull: false });
        if (error) { fail(`${sport} ${entry.poll} save rankings`, error); continue; }
        counts.rankingsUpdated += rows.length;
        bySport[sport].pollRowsUpserted += rows.length;
        for (const row of rows) changed.add(row.school_slug);
      }
    } catch (error) { fail(`${sport} rankings`, error); }
  }
  async function syncStandings(sport: Sport) {
    try {
      const payload = await feed<StandingsFeed>(`v2/sports/${espnPaths[sport].path}/standings`, body =>
        Array.isArray(body?.children) && Boolean(seasonStart(body.season, sport)));
      const standings = readStandings(payload);
      const season = seasonStart(payload.season, sport);
      const rows = mapped.flatMap(team => {
        const standing = standings.get(String(team.id));
        return standing ? [{
          school_slug: team.slug, sport, season, poll: "Standings",
          conference_rank: standing.rank, conference_name: standing.name, updated_at: timestamp, is_public: true,
        }] : [];
      });
      if (!rows.length) throw new Error("ESPN did not supply usable conference standings");
      const { error } = await db.from("school_hub_rankings").upsert(rows,
        { onConflict: "school_slug,sport,season,poll", defaultToNull: false });
      if (error) throw error;
      counts.standingsUpdated += rows.length;
      bySport[sport].standingsRowsUpserted += rows.length;
      for (const row of rows) changed.add(row.school_slug);
    } catch (error) { fail(`${sport} standings`, error); }
  }
  for (const slug of changed) {
    try { revalidatePath(`/schools/${slug}`); }
    catch (error) { fail(`${slug} revalidate`, error); }
  }
  return Response.json({ ...counts, bySport, mode: recentOnly ? "recent" : "full", recentWorkSkipped, fullWorkSkipped, errors },
    { headers: { "Cache-Control": "no-store" } });
}
