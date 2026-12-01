"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { chicagoDate } from "@/lib/articleWorkflow";
import { boardsForSchool, canManageSchoolHubs, coachRoles, externalSources, gameSites, sports } from "@/lib/schoolHub";
import { getSchoolBySlug } from "@/lib/schools";
import { createClient } from "@/lib/supabase/server";

const tables = { game: "school_hub_games", coach: "school_hub_coaches", link: "school_hub_links", board: "school_hub_board_entries" } as const;
type Kind = keyof typeof tables;

export async function saveSchoolHubEntry(slug: string, kind: Kind, form: FormData) {
  if (!getSchoolBySlug(slug) || !Object.hasOwn(tables, kind)) throw new Error("Unknown school hub or content type.");
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!canManageSchoolHubs(profile?.role)) redirect("/dashboard");
  const path = `/dashboard/schools/${slug}`;
  const fail = (message: string): never => redirect(`${path}?error=${encodeURIComponent(message)}`);
  const text = (name: string, max = 160) => {
    const value = String(form.get(name) ?? "").trim();
    if (value.length > max) fail(`${name.replaceAll("_", " ")} must be at most ${max} characters.`);
    return value;
  };
  const required = (name: string, max?: number) => text(name, max) || fail(`Enter ${name.replaceAll("_", " ")}.`);
  const number = (name: string, min: number, max: number) => {
    const value = text(name);
    if (!value) return null;
    const parsed = Number(value);
    if (!/^\d+$/.test(value) || !Number.isInteger(parsed) || parsed < min || parsed > max) fail(`Enter a valid ${name.replaceAll("_", " ")}.`);
    return parsed;
  };
  const choice = (name: string, options: readonly string[]) => {
    const value = required(name);
    return options.includes(value) ? value : fail(`Choose a valid ${name.replaceAll("_", " ")}.`);
  };
  const url = (name: string) => {
    const value = text(name, 2048);
    if (!value) return null;
    const parsed = URL.canParse(value) ? new URL(value) : null;
    if (!parsed || !["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) fail(`Enter a valid web URL for ${name.replaceAll("_", " ")}.`);
    return value;
  };
  const id = text("id");
  if (id && !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) fail("Invalid entry ID.");
  const role = kind === "coach" ? choice("role", Object.keys(coachRoles)) : null;
  const slot = kind === "link" ? number("slot", 1, 3) ?? fail("Choose a link slot.") : null;
  const table = db.from(tables[kind]);
  const is_public = form.has("is_public");
  let response;

  if (form.get("intent") === "remove") {
    if (role) response = await table.delete().eq("school_slug", slug).eq("role", role);
    else if (slot) response = await table.delete().eq("school_slug", slug).eq("slot", slot);
    else if (id) response = await table.delete().eq("school_slug", slug).eq("id", id);
    else fail("Choose an entry to remove.");
  } else if (kind === "coach") {
    const handle = text("x_handle").replace(/^@/, "");
    if (handle && !/^[A-Za-z0-9_]{1,15}$/.test(handle)) fail("Enter a valid X handle.");
    response = await table.upsert({ school_slug: slug, role, name: required("name"), photo_url: url("photo_url"), x_handle: handle || null, is_public },
      { onConflict: "school_slug,role" });
  } else if (kind === "link") {
    response = await table.upsert({ school_slug: slug, slot, source: choice("source", externalSources), headline: required("headline", 240),
      url: url("url") || fail("Enter a link URL."), writer_take: text("writer_take", 240) || null, is_public }, { onConflict: "school_slug,slot" });
  } else {
    let values;
    if (kind === "game") {
      const opponentSlug = text("opponent_slug");
      if (opponentSlug && (!getSchoolBySlug(opponentSlug) || opponentSlug === slug)) fail("Choose a valid opponent hub.");
      const schoolScore = number("school_score", 0, 999);
      const opponentScore = number("opponent_score", 0, 999);
      if ((schoolScore === null) !== (opponentScore === null)) fail("Enter both scores, or leave both blank.");
      const date = required("starts_at");
      const startsAt = chicagoDate(date) || fail("Choose a valid Central Time date and time.");
      values = { sport: choice("sport", Object.keys(sports)), season: number("season", 1900, 2200) ?? fail("Enter a season."),
        starts_at: startsAt, site: choice("site", gameSites), opponent: required("opponent"), opponent_slug: opponentSlug || null,
        opponent_rank: number("opponent_rank", 1, 999), opponent_record: text("opponent_record") || null,
        conference_game: form.has("conference_game"), venue: text("venue") || null, tv: text("tv") || null,
        school_score: schoolScore, opponent_score: opponentScore };
    } else {
      const board = choice("board", Object.keys(boardsForSchool)) as keyof typeof boardsForSchool;
      const announced = required("announced_on");
      if (!/^\d{4}-\d\d-\d\d$/.test(announced) || !Number.isFinite(Date.parse(announced)) ||
          new Date(announced).toISOString().slice(0, 10) !== announced) fail("Enter a valid announcement date.");
      values = { board, status: choice("status", boardsForSchool[board].statuses),
        class_year: number("class_year", 1900, 2200) ?? fail("Enter a class year."),
        announced_on: announced, player_name: required("player_name"), position: text("position") || null,
        headshot_url: url("headshot_url"),
        stars: number("stars", 1, 5), detail: text("detail", 240) || null };
    }
    response = id ? await table.update({ ...values, is_public }).eq("id", id).eq("school_slug", slug).select("id").maybeSingle() :
      await table.insert({ ...values, is_public, school_slug: slug });
    if (id && !response.error && !response.data) fail("That entry could not be found on this hub.");
  }
  if (response?.error) {
    console.error("Save school hub content", { slug, kind, error: response.error });
    fail(response.error.message);
  }
  revalidatePath(`/schools/${slug}`);
  revalidatePath(path);
  redirect(`${path}?saved=1`);
}
