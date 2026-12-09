import { editorialClient } from "@/lib/editorial";
import { SIGNING_CLASS_YEAR } from "@/lib/schoolHub";
import type { SupabaseClient } from "@supabase/supabase-js";

const statuses = ["Signed", "Verbal"] as const;
const pageSize = 1000;

export type SigningEntry = {
  id: string; school_slug: string; announced_on: string; player_name: string;
  position: string | null; status: typeof statuses[number]; stars: number | null; detail: string | null;
};
type SigningRow = SigningEntry & { last_seen_at: string | null; board?: string; class_year?: number };
type SchoolIdentity = { slug: string; name: string; conference: string };
export type SigningSchool = SchoolIdentity & { signed: number; verbal: number; total: number; latestOn: string };

function signingRows<Columns extends string>(db: SupabaseClient, columns: Columns) {
  return db.from("school_hub_board_entries").select(columns)
    .eq("board", "recruiting").eq("class_year", SIGNING_CLASS_YEAR)
    .in("status", statuses).eq("is_public", true);
}

export async function loadSigningClass(db = editorialClient(300)): Promise<SigningRow[]> {
  const query = signingRows(db, "id,school_slug,announced_on,player_name,position,status,stars,detail,last_seen_at")
    .order("announced_on", { ascending: false }).order("id", { ascending: false });
  const entries: SigningRow[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as SigningRow[];
    entries.push(...page);
    if (page.length < pageSize) return entries;
  }
}

export async function signingLastModified(db: SupabaseClient, schoolList: readonly SchoolIdentity[]) {
  try {
    const { data, error } = await signingRows(db, "last_seen_at")
      .in("school_slug", schoolList.map(({ slug }) => slug))
      .order("last_seen_at", { ascending: false, nullsFirst: false }).limit(1);
    const lastSeen = data?.[0]?.last_seen_at;
    if (!error && typeof lastSeen === "string") return lastSeen;
  } catch {
    // Tracker availability should not affect the sitemap.
  }
}

export function buildSigningTracker(entries: readonly SigningRow[], schoolList: readonly SchoolIdentity[]) {
  const schools = new Map(schoolList.map(({ slug, name, conference }) => [slug, { slug, name, conference }]));
  const summaries = new Map<string, SigningSchool>();
  const totals = { signed: 0, verbal: 0, schoolsWithSignees: 0 };
  let lastSyncedAt: string | null = null;
  const recent = entries.flatMap(row => {
    const school = schools.get(row.school_slug);
    if (!school || (row.board !== undefined && row.board !== "recruiting") ||
        (row.class_year !== undefined && row.class_year !== SIGNING_CLASS_YEAR) ||
        !statuses.includes(row.status)) return [];
    const summary = summaries.get(school.slug) ?? { ...school, signed: 0, verbal: 0, total: 0, latestOn: row.announced_on };
    const count = row.status === "Signed" ? "signed" : "verbal";
    totals[count]++;
    summary[count]++;
    summary.total++;
    if (row.announced_on > summary.latestOn) summary.latestOn = row.announced_on;
    summaries.set(school.slug, summary);
    if (row.last_seen_at && (!lastSyncedAt || Date.parse(row.last_seen_at) > Date.parse(lastSyncedAt))) lastSyncedAt = row.last_seen_at;
    const { id, school_slug, player_name, position, status, stars, detail, announced_on } = row;
    return [{ id, school_slug, player_name, position, status, stars, detail, announced_on, ...school }];
  }).sort((a, b) => b.announced_on.localeCompare(a.announced_on) || b.id.localeCompare(a.id));
  const bySchool = [...summaries.values()].sort((a, b) => b.signed - a.signed || b.total - a.total || a.name.localeCompare(b.name));
  totals.schoolsWithSignees = bySchool.filter(school => school.signed > 0).length;
  const conferences = [...new Set(bySchool.map(school => school.conference))].sort((a, b) => a.localeCompare(b));
  return { totals, recent, bySchool, conferences, lastSyncedAt };
}
