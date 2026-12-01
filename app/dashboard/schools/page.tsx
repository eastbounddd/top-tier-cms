import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canManageSchoolHubs } from "@/lib/schoolHub";
import { schoolsAlphabetical } from "@/lib/schools";

export default async function SchoolHubsDashboard() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!canManageSchoolHubs(profile?.role)) redirect("/dashboard");
  return <main id="main-content" className="manager-page shell">
    <Link href="/dashboard">Back to dashboard</Link><h1>School hubs</h1>
    <ul>{schoolsAlphabetical.map(school => <li key={school.slug}><Link href={`/dashboard/schools/${school.slug}`}>{school.name}</Link></li>)}</ul>
  </main>;
}
