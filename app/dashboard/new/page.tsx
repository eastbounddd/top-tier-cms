import { redirect } from "next/navigation";
import { ArticleEditor } from "@/components/ArticleEditor";
import { canPublish, canPublishOwnArticle } from "@/lib/articleWorkflow";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export default async function NewArticlePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { id } = await searchParams;
  const [{ data: profile, error: profileError }, assignment] = await Promise.all([
    db.from("profiles").select("role,display_name").eq("id", user.id).maybeSingle(),
    id ? null : db.from("writer_account_profiles").select("writer_profiles(id,name)")
      .eq("account_id", user.id).maybeSingle<{ writer_profiles: { id: string; name: string } | null }>(),
  ]);
  if (profileError) console.error("[article-editor] Could not load account role", profileError);
  if (assignment?.error) console.error("[article-editor] Could not load writer assignment", assignment.error);
  return <main id="main-content" className="editor-page"><ArticleEditor initialId={id || null}
    userId={user.id} editorRole={canPublish(profile?.role)} publishOwn={canPublishOwnArticle(profile?.role)}
    defaultWriter={assignment?.data?.writer_profiles ?? null}
    displayName={profile?.display_name || ""} /></main>;
}
