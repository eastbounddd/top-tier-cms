import { schools } from "@/lib/schools";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Writer = { id: string; slug: string; name: string; profile_image: string | null; coverage: string[]; x_handle: string | null; bio: string; title: string | null; joined_date: string | null };
export function articleAuthor(article: {
  writer?: Pick<Writer, "name"> | null;
  body?: string | { author_name?: string | null } | null;
  author_name?: string | null;
}) {
  const name = article.writer?.name || (typeof article.body === "object" && article.body?.author_name) || article.author_name || "Top Tier";
  return typeof name === "string" && name.trim().toLowerCase() === "kary haeth" ? "Kary Heath" : name;
}

export function publicWriterBio(value?: string | null) {
  const bio = value?.trim();
  return bio && !/profile details are awaiting editorial review|^TODO/i.test(bio) ? bio : undefined;
}

export const writerImage = (writer: Writer) => writer.profile_image || "/top-tier-logo.png";
export function writerXHandle(writer: Writer) {
  const handle = writer.x_handle?.trim().replace(/^@/, "");
  if (!handle || !/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  return schools.find(school => school.xHandle?.toLowerCase() === handle.toLowerCase())?.xHandle || handle;
}
export function writerXDisplayHandle(handle: string) {
  return schools.find(school => school.xHandle === handle)?.xDisplayHandle || handle;
}

export async function attachWriters<T extends { writer_profile_id?: string | null }>(client: SupabaseClient, articles: T[]): Promise<(T & { writer?: Writer })[]> {
  const ids = [...new Set(articles.map(a => a.writer_profile_id).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return articles;
  const { data } = await client.from("writer_profiles").select("*").in("id", ids);
  const writers = new Map((data || []).map((writer: Writer) => [writer.id, writer]));
  return articles.map(article => ({ ...article, writer: article.writer_profile_id ? writers.get(article.writer_profile_id) : undefined }));
}
