import { redirect } from "next/navigation";
import { ArticleEditor } from "@/components/ArticleEditor";
import { canPublish, canPublishOwnArticle } from "@/lib/articleWorkflow";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export default async function NewArticlePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await db.from("profiles").select("role,display_name").eq("id", user.id).maybeSingle();
  const editorRole = canPublish(profile?.role);
  const { data: assignment, error } = editorRole ? { data: null, error: null } :
    await db.from("writer_account_profiles").select("writer_profile_id").eq("account_id", user.id).maybeSingle();
  if (error) console.error("[article-editor] Could not load writer assignment", error);
  const { id } = await searchParams;
  return <main id="main-content" className="editor-page"><ArticleEditor initialId={id || null}
    userId={user.id} editorRole={editorRole} publishOwn={canPublishOwnArticle(profile?.role)}
    ownWriterId={assignment?.writer_profile_id ?? null}
    displayName={profile?.display_name || ""} /></main>;
}
