import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { boardsForSchool, canManageSchoolHubs, chicagoZone, coachRoles, externalSources, gameSites, sports,
  type BoardEntry, type Game, type ManagedHubEntry } from "@/lib/schoolHub";
import { managedSchoolHubData } from "@/lib/schoolHubData";
import { getSchoolBySlug, schoolsAlphabetical } from "@/lib/schools";
import { createClient } from "@/lib/supabase/server";
import { saveSchoolHubEntry } from "./actions";

const chicagoInput = new Intl.DateTimeFormat("sv-SE", { timeZone: chicagoZone, dateStyle: "short", timeStyle: "short" });
type FormAction = (form: FormData) => Promise<void>;
type Field = { name: string; label: string; value?: string | number | null; required?: boolean; type?: string; min?: number; max?: number };

function Input({ name, label, value, required, type = "text", min, max }: Field) {
  return <label>{label}<input name={name} type={type} defaultValue={value ?? ""} required={required} min={min} max={max} /></label>;
}

function Select({ name, label, value, options }: Field & { options: readonly (readonly [string, string])[] }) {
  return <label>{label}<select name={name} defaultValue={value ?? options[0][0]}>
    {options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
  </select></label>;
}

function EntryForm({ action, children, existing, published }: { action: FormAction; children: ReactNode; existing?: boolean; published?: boolean }) {
  return <form action={action} className="writer-form">
    {children}
    <label className="check"><input type="checkbox" name="is_public" defaultChecked={published} /> Show on public hub</label>
    <div><button type="submit" className="red-button">Save</button>
      {existing && <button type="submit" name="intent" value="remove" formNoValidate className="outline-button">Remove entry</button>}
    </div>
  </form>;
}

function GameForm({ action, slug, game }: { action: FormAction; slug: string; game?: ManagedHubEntry<Game> }) {
  return <EntryForm action={action} existing={Boolean(game)} published={game?.is_public}>
    {game && <input type="hidden" name="id" value={game.id} />}
    <Select name="sport" label="Sport" value={game?.sport} options={[["football", "Football"], ["basketball", "Men’s basketball"]]} />
    <Input name="season" label="Season year" value={game?.season} type="number" min={1900} max={2200} required />
    <Input name="starts_at" label="Date and time (Central)" value={game && chicagoInput.format(new Date(game.starts_at)).replace(" ", "T")} type="datetime-local" required />
    <Input name="opponent" label="Opponent name" value={game?.opponent} required />
    <Select name="opponent_slug" label="Opponent hub" value={game?.opponent_slug}
      options={[["", "No Top Tier hub"], ...schoolsAlphabetical.filter(school => school.slug !== slug).map(school => [school.slug, school.name] as const)]} />
    <Input name="opponent_rank" label="Opponent rank" value={game?.opponent_rank} type="number" min={1} max={999} />
    <Input name="opponent_record" label="Opponent record" value={game?.opponent_record} />
    <Select name="site" label="Site" value={game?.site} options={gameSites.map(site => [site, site])} />
    <Input name="venue" label="Stadium or venue" value={game?.venue} />
    <Input name="tv" label="TV network" value={game?.tv} />
    <label className="check"><input type="checkbox" name="conference_game" defaultChecked={game?.conference_game} /> Conference game</label>
    <p>Leave both scores blank until the result is final.</p>
    <Input name="school_score" label="School score" value={game?.school_score} type="number" min={0} max={999} />
    <Input name="opponent_score" label="Opponent score" value={game?.opponent_score} type="number" min={0} max={999} />
  </EntryForm>;
}

function BoardForm({ action, board, entry }: { action: FormAction; board: keyof typeof boardsForSchool; entry?: ManagedHubEntry<BoardEntry> }) {
  return <EntryForm action={action} existing={Boolean(entry)} published={entry?.is_public}>
    <input type="hidden" name="board" value={board} />
    {entry && <input type="hidden" name="id" value={entry.id} />}
    <Input name="player_name" label="Player name" value={entry?.player_name} required />
    <Input name="headshot_url" label="Headshot URL" value={entry?.headshot_url} type="url" />
    <Input name="class_year" label="Class year" value={entry?.class_year} type="number" min={1900} max={2200} required />
    <Input name="announced_on" label="Announcement date" value={entry?.announced_on} type="date" required />
    <Select name="status" label="Status" value={entry?.status} options={boardsForSchool[board].statuses.map(value => [value, value])} />
    <Input name="position" label="Position" value={entry?.position} />
    <Input name="stars" label="Stars" value={entry?.stars} type="number" min={1} max={5} />
    <Input name="detail" label={board === "recruiting" ? "Hometown" : "School or transfer details"} value={entry?.detail} />
  </EntryForm>;
}

export default async function SchoolHubEditor({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ slug }, status] = await Promise.all([params, searchParams]);
  const school = getSchoolBySlug(slug);
  if (!school) notFound();
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!canManageSchoolHubs(profile?.role)) redirect("/dashboard");
  const data = await managedSchoolHubData(slug, db);
  const gameAction = saveSchoolHubEntry.bind(null, slug, "game");
  const boardAction = saveSchoolHubEntry.bind(null, slug, "board");
  return <main id="main-content" className="manager-page shell">
    <Link href="/dashboard/schools">All school hubs</Link><h1>{school.name} hub</h1>
    <Link href={`/schools/${slug}`}>View public hub</Link>
    {status.saved && <p role="status">School hub saved.</p>}
    {status.error && <p role="alert">{status.error}</p>}
    {data.error ? <p role="alert">School hub data could not be loaded. Verify that the school hubs migration is applied.</p> : <>
      <section className="panel"><h2>Coaching staff</h2>{Object.entries(coachRoles).map(([role, label]) => {
        const coach = data.coaches.find(entry => entry.role === role);
        return <details key={role}><summary>{label}{coach && ` · ${coach.name}`}</summary>
          <EntryForm action={saveSchoolHubEntry.bind(null, slug, "coach")} existing={Boolean(coach)} published={coach?.is_public}>
            <input type="hidden" name="role" value={role} />
            <Input name="name" label="Coach name" value={coach?.name} required />
            <Input name="photo_url" label="Photo URL" value={coach?.photo_url} type="url" />
            <Input name="x_handle" label="X handle" value={coach?.x_handle} />
          </EntryForm>
        </details>;
      })}</section>
      <section className="panel"><h2>This Week links</h2>{[1, 2, 3].map(slot => {
        const link = data.links.find(entry => entry.slot === slot);
        return <details key={slot}><summary>{link?.headline || `External link ${slot}`}</summary>
          <EntryForm action={saveSchoolHubEntry.bind(null, slug, "link")} existing={Boolean(link)} published={link?.is_public}>
            <input type="hidden" name="slot" value={slot} />
            <Select name="source" label="Source" value={link?.source} options={externalSources.map(source => [source, source])} />
            <Input name="headline" label="Headline" value={link?.headline} required />
            <Input name="url" label="Article URL" value={link?.url} type="url" required />
            <Input name="writer_take" label="Writer take" value={link?.writer_take} />
          </EntryForm>
        </details>;
      })}</section>
      <section className="panel"><h2>Schedule</h2>
        <details><summary>Add game</summary><GameForm action={gameAction} slug={slug} /></details>
        {data.games.map(game => <details key={game.id}><summary>{sports[game.sport]} · {game.season} · {game.opponent} · {chicagoInput.format(new Date(game.starts_at))}</summary>
          <GameForm action={gameAction} slug={slug} game={game} />
        </details>)}
      </section>
      {Object.entries(boardsForSchool).map(([key, board]) => {
        const boardKey = key as keyof typeof boardsForSchool;
        return <section className="panel" key={key}><h2>{board.title}</h2>
          <details><summary>Add entry</summary><BoardForm action={boardAction} board={boardKey} /></details>
          {data.entries.filter(entry => entry.board === boardKey).map(entry => <details key={entry.id}>
            <summary>{entry.player_name} · {entry.status}</summary><BoardForm action={boardAction} board={boardKey} entry={entry} />
          </details>)}
        </section>;
      })}
    </>}
  </main>;
}
