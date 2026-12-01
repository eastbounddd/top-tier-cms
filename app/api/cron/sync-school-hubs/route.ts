import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { espnPaths, hubTeams, readPolls, readSchedule, readScoreboard, readStandings, scoreboardDay,
  seasonStart, type PollFeed, type ScheduleFeed, type StandingsFeed, type SyncGame } from "@/lib/schoolHubEspn";
import type { Sport } from "@/lib/schoolHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const espn = "https://site.api.espn.com/apis/";
const sports = Object.keys(espnPaths) as Sport[];
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function pool<T>(items: T[], run: (item: T) => Promise<void>) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, 8) }, async () => {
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
  const counts = { gamesInserted: 0, gamesUpdated: 0, rankingsUpdated: 0, standingsUpdated: 0 };
  const errors: string[] = [];
  const changed = new Set<string>();
  const fail = (operation: string, error: unknown) => {
    const message = error && typeof error === "object" && "message" in error ? String(error.message) : String(error);
    errors.push(`${operation}: ${message}`);
    console.error("School hub sync", operation, message);
  };
  const deadline = Date.now() + 260_000;
  let nextCall = 0;
  async function feed<T>(path: string, validate: (body: T) => boolean): Promise<T> {
    let failure: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const now = Date.now();
      const slot = Math.max(now, nextCall);
      if (slot + 6500 > deadline) throw new Error("ESPN time budget exhausted");
      nextCall = slot + 250;
      if (slot > now) await delay(slot - now);
      try {
        const response = await fetch(espn + path, { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error(`ESPN HTTP ${response.status}`);
        const body = await response.json() as T;
        if (!validate(body)) throw new Error("Unexpected ESPN response");
        return body;
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }

  const mapped = hubTeams.flatMap(school => {
    if (school.espnId) return [{ slug: school.slug, id: school.espnId }];
    fail(school.slug, "Missing ESPN team ID");
    return [];
  });
  const jobs = mapped.flatMap(team => sports.map(sport => ({ ...team, sport, games: [] as SyncGame[] })));
  const isSchedule = (body: ScheduleFeed) => Array.isArray(body?.events);
  const sitePath = (sport: Sport) => `site/v2/sports/${espnPaths[sport].path}`;
  const timestamp = new Date().toISOString();
  const rankingSync = Promise.all(sports.flatMap(sport => [syncPolls(sport), syncStandings(sport)]));

  await pool(jobs, async job => {
    const { id, slug, sport } = job;
    const path = `${sitePath(sport)}/teams/${id}/schedule`;
    try {
      const primary = await feed(path, isSchedule);
      const games = readSchedule(primary, sport, id);
      // ESPN returns the regular and postseason schedules separately.
      if (primary.season?.year) {
        const type = primary.season.type === 3 ? 2 : 3;
        try {
          const other = await feed(`${path}?season=${primary.season.year}&seasontype=${type}`, isSchedule);
          games.push(...readSchedule(other, sport, id));
        } catch (error) {
          fail(`${slug} ${sport} supplemental schedule`, error);
        }
      }
      job.games = [...new Map(games.map(game => [game.external_id, game])).values()];
    } catch (error) {
      fail(`${slug} ${sport} schedule`, error);
    }
  });

  // Team schedules often omit conferenceCompetition. One day's scoreboard
  // supplies that flag for all games on the date, keyed by ESPN event ID.
  const dates = sports.flatMap(sport => [...new Set(jobs.filter(job => job.sport === sport)
    .flatMap(job => job.games.filter(game => game.is_conference_game === null).map(game => scoreboardDay(game.starts_at))))]
    .map(day => ({ sport, day })));
  const eventDetails = new Map<string, ReturnType<typeof readScoreboard>[number][1]>();
  await pool(dates, async ({ sport, day }) => {
    try {
      const path = `${sitePath(sport)}/scoreboard?groups=${espnPaths[sport].group}&limit=1000&dates=${day}`;
      for (const [id, game] of readScoreboard(await feed(path, isSchedule))) eventDetails.set(`${sport}:${id}`, game);
    } catch (error) {
      fail(`${sport} scoreboard ${day}`, error);
    }
  });
  for (const sport of sports) {
    const unresolved = new Set(jobs.filter(job => job.sport === sport).flatMap(job => job.games
      .filter(game => game.is_conference_game === null && eventDetails.get(`${sport}:${game.external_id}`)?.flag == null)
      .map(game => game.external_id)));
    if (unresolved.size) fail(`${sport} conference flags`, `ESPN did not supply flags for ${unresolved.size} events`);
  }

  await pool(jobs, async ({ slug, sport, games }) => {
    if (!games.length) return;
    try {
      const batch = games.map(game => {
        const extra = eventDetails.get(`${sport}:${game.external_id}`);
        return { ...game, is_conference_game: game.is_conference_game ?? extra?.flag ?? null, tv: game.tv ?? extra?.tv ?? null };
      });
      const { data, error } = await db.rpc("sync_school_hub_games", { hub_slug: slug, hub_sport: sport, games: batch });
      if (error) throw error;
      counts.gamesInserted += data.inserted;
      counts.gamesUpdated += data.updated;
      if (data.inserted || data.updated) changed.add(slug);
      for (const id of data.conflicts) fail(`${slug} ${sport} event ${id}`, "Multiple legacy games matched");
    } catch (error) {
      fail(`${slug} ${sport} save games`, error);
    }
  });

  await rankingSync;
  async function syncPolls(sport: Sport) {
    try {
      const payload = await feed<PollFeed>(`${sitePath(sport)}/rankings`, body => Array.isArray(body?.rankings));
      for (const { poll, season, ranks } of readPolls(payload, sport)) {
        const rows = mapped.map(team => ({
          school_slug: team.slug, sport, season, poll, national_rank: ranks.get(String(team.id)) ?? null, updated_at: timestamp,
        }));
        if (!rows.length) continue;
        const { error } = await db.from("school_hub_rankings").upsert(rows,
          { onConflict: "school_slug,sport,season,poll", defaultToNull: false });
        if (error) { fail(`${sport} ${poll} save rankings`, error); continue; }
        counts.rankingsUpdated += rows.length;
        for (const row of rows) changed.add(row.school_slug);
      }
    } catch (error) {
      fail(`${sport} rankings`, error);
    }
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
          conference_rank: standing.rank, conference_name: standing.name, updated_at: timestamp,
        }] : [];
      });
      if (!rows.length) return;
      const { error } = await db.from("school_hub_rankings").upsert(rows,
        { onConflict: "school_slug,sport,season,poll", defaultToNull: false });
      if (error) throw error;
      counts.standingsUpdated += rows.length;
      for (const row of rows) changed.add(row.school_slug);
    } catch (error) {
      fail(`${sport} standings`, error);
    }
  }
  for (const slug of changed) {
    try { revalidatePath(`/schools/${slug}`); }
    catch (error) { fail(`${slug} revalidate`, error); }
  }
  return Response.json({ ...counts, errors }, { headers: { "Cache-Control": "no-store" } });
}
