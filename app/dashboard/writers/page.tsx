import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { WriterAccountLinkForm } from "@/components/WriterAccountLinkForm";
import { WriterManager } from "@/components/WriterManager";
import { WriterProfilesManager } from "@/components/WriterProfilesManager";

async function getAccount() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { db, user, role: null };
  const { data } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return { db, user, role: data?.role };
}

async function linkWriterAccount(_state: { message: string }, form: FormData) {
  "use server";
  const { role } = await getAccount();
  if (role !== "owner") return { error: true, message: "Owner access required." };

  const accountId = form.get("account_id");
  const writerId = form.get("writer_profile_id");
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (typeof accountId !== "string" || typeof writerId !== "string" || !uuid.test(accountId) || !uuid.test(writerId)) {
    return { error: true, message: "Choose a login and a writer profile." };
  }

  try {
    const { error } = await createAdminClient().from("writer_account_profiles")
      .upsert({ account_id: accountId, writer_profile_id: writerId }, { onConflict: "account_id" });
    if (error?.code === "23505") return { error: true, message: "That writer profile is already linked to another login." };
    if (error) throw error;
  } catch (error) {
    console.error("[manage-writers] Could not link login to writer profile", error);
    const message = error && typeof error === "object" && "message" in error ? String(error.message) : String(error);
    return { error: true, message: `Couldn't save the writer link: ${message}` };
  }

  revalidatePath("/dashboard/writers");
  return { message: "Login linked to the writer profile." };
}

async function getOwnerTeam() {
  try {
    const db = createAdminClient();
    const [accounts, links] = await Promise.all([
      db.from("profiles").select("id,display_name,role,is_active").order("created_at"),
      db.from("writer_account_profiles").select("account_id,writer_profile_id"),
    ]);
    if (accounts.error || links.error) throw accounts.error ?? links.error;
    return { accounts: accounts.data ?? [], links: links.data ?? [] };
  } catch (error) {
    console.error("[manage-writers] Could not load writer links", error);
    const message = error && typeof error === "object" && "message" in error ? String(error.message) : String(error);
    return { accounts: [], links: [], error: message };
  }
}

export default async function WritersPage() {
  const { db, user, role } = await getAccount();
  if (!user) redirect("/login");
  if (role !== "owner" && role !== "editor") redirect("/dashboard");
  const [{ data: writers, error }, team] = await Promise.all([
    db.from("writer_profiles").select("*").order("name"),
    role === "owner" ? getOwnerTeam() : null,
  ]);
  const writerNames = new Map(writers?.map(writer => [writer.id, writer.name]));
  const accountLinks = new Map(team?.links.map(link => [link.account_id, link.writer_profile_id]));

  return <main id="main-content" className="manager-page shell">
    <Link href="/dashboard">← Dashboard</Link>
    <h1>Manage Writers</h1>
    {error ? <p>Writer profiles are unavailable. {error.message}</p> : <WriterProfilesManager writers={writers ?? []} />}
    {team && <>
      <WriterManager />
      {team.error ? <p className="error" role="alert">Couldn&apos;t load login links: {team.error}</p>
        : !error && <WriterAccountLinkForm accounts={team.accounts} writers={writers ?? []} link={linkWriterAccount} />}
      <div className="panel">
        <h2>Current Team</h2>
        {team.accounts.map(account => {
          const writerName = writerNames.get(accountLinks.get(account.id));
          return <div className="writer-row" key={account.id}>
            <div><b>{account.display_name}</b><span>{account.role}{writerName && ` · ${writerName}`}</span></div>
            <em>{account.is_active ? "Active" : "Disabled"}</em>
          </div>;
        })}
      </div>
    </>}
  </main>;
}
