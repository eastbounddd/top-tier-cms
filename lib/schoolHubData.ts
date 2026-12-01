import { editorialClient } from "@/lib/editorial";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BoardEntry, Coach, ExternalStory, Game, ManagedHubEntry } from "@/lib/schoolHub";

export async function schoolHubData(slug: string, db: SupabaseClient = editorialClient()) {
  const { data, error } = await db.rpc("school_hub_content", { hub_slug: slug }, { get: true });
  if (error && !["PGRST202", "42883"].includes(error.code)) console.error("School hub content", slug, error.message);
  return {
    games: (data?.games ?? []) as Game[], coaches: (data?.coaches ?? []) as Coach[],
    links: (data?.links ?? []) as ExternalStory[], entries: (data?.entries ?? []) as BoardEntry[],
    error: error?.message,
  };
}

export async function managedSchoolHubData(slug: string, db: SupabaseClient) {
  const [games, coaches, links, entries] = await Promise.all([
    db.from("school_hub_games").select("*").eq("school_slug", slug).order("starts_at"),
    db.from("school_hub_coaches").select("*").eq("school_slug", slug),
    db.from("school_hub_links").select("*").eq("school_slug", slug).order("slot"),
    db.from("school_hub_board_entries").select("*").eq("school_slug", slug).order("announced_on", { ascending: false }),
  ]);
  return {
    games: (games.data ?? []) as ManagedHubEntry<Game>[],
    coaches: (coaches.data ?? []) as ManagedHubEntry<Coach>[],
    links: (links.data ?? []) as ManagedHubEntry<ExternalStory>[],
    entries: (entries.data ?? []) as ManagedHubEntry<BoardEntry>[],
    error: [games, coaches, links, entries].find(query => query.error)?.error?.message,
  };
}
