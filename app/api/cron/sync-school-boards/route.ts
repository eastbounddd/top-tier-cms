import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { fetchOn3Html, On3HttpError } from "@/lib/on3Fetch";
import { on3BoardSources, on3ClassYear, parseOn3Commits, parseOn3Transfers } from "@/lib/on3SchoolBoards";
import { schools } from "@/lib/schools";
import { SIGNING_TRACKER_PATH, TRANSFERS_CLASS_YEAR } from "@/lib/schoolHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const boardKeys = ["recruiting", "portal", "transfers"] as const;
const metrics = ["inserted", "updated", "hidden"] as const;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || header.length !== expected.length || !timingSafeEqual(header, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const batchParam = params.get("batch") ?? "1";
  if (!/^[1-4]$/.test(batchParam)) return Response.json({ error: "Batch must be 1–4" }, { status: 400 });
  const batch = Number(batchParam);
  const dryRun = params.get("dryRun") === "1";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dryRun && (!url || !key)) return Response.json({ error: "Supabase sync credentials are missing" }, { status: 500 });
  const db = !dryRun && url && key ? createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
  }) : null;

  const started = new Date();
  const deadline = started.getTime() + 260_000;
  const cycle = on3ClassYear(started);
  const jobs = schools.filter((_, index) => index % 4 === batch - 1);
  const errors: string[] = [];
  const warnings: string[] = [];
  const syncTransfers = cycle === TRANSFERS_CLASS_YEAR;
  if (!syncTransfers) errors.push(`Sync cycle ${cycle} differs from TRANSFERS_CLASS_YEAR ${TRANSFERS_CLASS_YEAR}`);
  const emptyCounts = () => ({ inserted: 0, updated: 0, hidden: 0 });
  const counts = { recruiting: emptyCounts(), portal: emptyCounts(), transfers: emptyCounts() };
  const seen = { recruiting: 0, portal: 0, transfers: 0 };
  let completed = 0;
  let index = 0;
  let nextRequest = 0;

  async function readPage<T>(source: string, parse: (html: string) => T) {
    let failure: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const now = Date.now();
      const slot = Math.max(now, nextRequest);
      if (slot + 6500 > deadline) throw new Error("On3 time budget exhausted");
      nextRequest = slot + 1000;
      if (slot > now) await new Promise(resolve => setTimeout(resolve, slot - now));
      try {
        return parse(await fetchOn3Html(source));
      } catch (error) {
        failure = error;
        if (error instanceof On3HttpError && error.status !== 429 && (error.status < 500 || error.status >= 600)) break;
      }
    }
    const message = failure instanceof Error ? failure.message : String(failure);
    throw new Error(`${new URL(source).pathname} ${message}`);
  }

  await Promise.all(Array.from({ length: 4 }, async () => {
    while (index < jobs.length) {
      const { slug } = jobs[index++];
      try {
        const sources = on3BoardSources(slug, cycle);
        if (!sources) throw new Error("Missing On3 team mapping");
        const recruiting = await readPage(sources.commits, html => parseOn3Commits(html, sources.commits, sources.team, warnings));
        const movement = await readPage(sources.transfers, html => parseOn3Transfers(html, sources.transfers, sources.team, warnings));
        const snapshot = { recruiting, portal: movement.portal, transfers: syncTransfers ? movement.transfers : [] };
        for (const board of boardKeys) seen[board] += snapshot[board].length;
        if (db) {
          const result = await db.rpc("sync_school_hub_boards", {
            hub_slug: slug, cycle, snapshot_at: started.toISOString(), snapshot,
          });
          if (result.error) throw new Error(`${result.error.code} ${result.error.message}`);
          const written = result.data as typeof counts;
          let changed = false;
          for (const board of boardKeys) {
            for (const metric of metrics) {
              counts[board][metric] += written[board][metric];
              changed ||= written[board][metric] > 0;
            }
          }
          if (changed) revalidatePath(`/schools/${slug}`);
        }
        completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${slug}: ${message}`);
        console.error("School boards sync", slug, message);
      }
    }
  }));

  if (!dryRun && completed > 0) revalidatePath(SIGNING_TRACKER_PATH);

  console.log("School boards sync summary", JSON.stringify({ batch, cycle, attempted: jobs.length, completed, seen, counts, errors: errors.length, warnings: warnings.length }));
  return Response.json(
    { batch, cycle, transfersClassYear: TRANSFERS_CLASS_YEAR, dryRun, schoolsAttempted: jobs.length, schoolsCompleted: completed, counts, seen, errors, warnings },
    { status: completed ? 200 : 502 },
  );
}
