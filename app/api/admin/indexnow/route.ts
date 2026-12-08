import { timingSafeEqual } from "node:crypto";
import sitemap from "@/app/sitemap";
import { canPublish } from "@/lib/articleWorkflow";
import { articleUrlsFromSitemap, submitIndexNow } from "@/lib/indexnow";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return header.length === expected.length && timingSafeEqual(header, expected);
}

async function editorAuthorized() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return canPublish(profile?.role);
  } catch (error) {
    console.error("[indexnow] authorization check failed", error instanceof Error ? error.message : error);
    return false;
  }
}

// One-off resubmit of every article URL currently in the sitemap.
// POST with `Authorization: Bearer $CRON_SECRET`, or while signed in as an editor.
export async function POST(request: Request) {
  if (!cronAuthorized(request) && !await editorAuthorized()) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const urls = articleUrlsFromSitemap((await sitemap()).map(entry => entry.url));
    const result = await submitIndexNow(urls);
    const status = result.ok ? 200 : result.skipped ? 500 : 502;
    return Response.json({ discovered: urls.length, ...result }, { status });
  } catch (error) {
    console.error("[indexnow] bulk submission failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "IndexNow submission failed" }, { status: 502 });
  }
}
