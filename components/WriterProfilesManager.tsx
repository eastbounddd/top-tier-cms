"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isWriterSlug, writerSlugForForm } from "@/lib/writerPaths";
import type { Writer } from "@/lib/writers";

const blank = { id: "", slug: "", name: "", profile_image: "", coverage: "", x_handle: "", bio: "", title: "", joined_date: "" };
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxImageSize = 10 * 1024 * 1024;

export function WriterProfilesManager({ writers }: { writers: Writer[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const slugLocked = useRef(false);
  const [items, setItems] = useState(writers);
  const [form, setForm] = useState(blank);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (key: keyof typeof blank, value: string) => setForm(f => ({ ...f, [key]: value }));
  const changeName = (value: string) => setForm(current => ({
    ...current,
    name: value,
    slug: writerSlugForForm({ id: current.id, slug: current.slug, name: value, slugLocked: slugLocked.current }),
  }));
  const changeSlug = (value: string) => {
    slugLocked.current = true;
    change("slug", value);
  };
  const resetForm = () => {
    slugLocked.current = false;
    setForm(blank);
    setPhoto(null);
  };

  useEffect(() => {
    if (!photo) { setPreview(""); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const slug = form.slug.trim();
    if (!isWriterSlug(slug)) {
      setMessage("Use a URL slug of lowercase letters, numbers, and hyphens, like dylan-kite.");
      setBusy(false);
      return;
    }
    if (items.some(writer => writer.slug === slug && writer.id !== form.id)) {
      setMessage("That URL slug is already used by another writer profile. Choose a different slug.");
      setBusy(false);
      return;
    }
    const db = createClient();
    let imageUrl = form.profile_image.trim();
    try {
      if (photo) {
        const { data: { user }, error: authError } = await db.auth.getUser();
        if (authError || !user) throw new Error("Your session expired. Please sign in again.");
        const extension = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
        const path = `${user.id}/writer-profiles/${crypto.randomUUID()}.${extension}`;
        const { error } = await db.storage.from("article-images").upload(path, photo, { contentType: photo.type, cacheControl: "3600", upsert: false });
        if (error) throw new Error(`Photo upload failed: ${error.message}`);
        imageUrl = db.storage.from("article-images").getPublicUrl(path).data.publicUrl;
        // Keep the uploaded URL if saving the profile fails, so retrying does not upload another copy.
        change("profile_image", imageUrl);
        setPhoto(null);
      }
      const payload = { slug, name: form.name.trim(), profile_image: imageUrl || null, coverage: form.coverage.split(",").map(s => s.trim()).filter(Boolean), x_handle: form.x_handle.trim().replace(/^@/, "") || null, bio: form.bio.trim(), title: form.title.trim() || null, joined_date: form.joined_date || null };
      const result = form.id ? await db.from("writer_profiles").update(payload).eq("id", form.id).select().single() : await db.from("writer_profiles").insert(payload).select().single();
      if (result.error?.code === "23505") throw new Error("That URL slug is already used by another writer profile. Choose a different slug.");
      if (result.error) throw new Error(result.error.message);
      setItems(old => [...old.filter(w => w.id !== result.data.id), result.data].sort((a, b) => a.name.localeCompare(b.name)));
      resetForm();
      setMessage("Writer profile saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the writer profile. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function selectPhoto(file?: File) {
    setMessage("");
    if (!file) return;
    if (!imageTypes.includes(file.type) || file.size > maxImageSize) {
      setPhoto(null);
      setMessage("Choose a JPG, PNG, or WebP image no larger than 10 MB.");
      return;
    }
    setPhoto(file);
  }

  async function deleteProfile(writer: Writer) {
    if (!window.confirm(`Delete ${writer.name}'s public profile? Their articles will remain, but their profile links will be removed. This cannot be undone.`)) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createClient().from("writer_profiles").delete().eq("id", writer.id).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("The profile could not be deleted. Check your permissions and try again.");
      setItems(current => current.filter(item => item.id !== writer.id));
      if (form.id === writer.id) resetForm();
      setMessage(`${writer.name}'s public profile was deleted.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the profile. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <><form ref={formRef} className="panel writer-form" onSubmit={save}><h2>{form.id ? "Edit public writer profile" : "Create public writer profile"}</h2>
    <label>Name<input required disabled={busy} value={form.name} onChange={e => changeName(e.target.value)} /></label>
    <label>URL slug<input required disabled={busy} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={e => changeSlug(e.target.value)} placeholder="jane-smith" /><span>Filled in from the name until you edit it. An existing profile keeps its URL until you change this field.</span></label>
    <label>Profile photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { selectPhoto(e.target.files?.[0]); e.currentTarget.value = ""; }} /><span>JPG, PNG, or WebP; up to 10 MB. Save the profile to apply the photo.</span></label>
    {(preview || form.profile_image) && <div><img className="writer-photo-preview" src={preview || form.profile_image} alt={`${form.name || "Writer"} profile preview`} /><button type="button" disabled={busy} onClick={() => { setPhoto(null); change("profile_image", ""); }}>Remove photo</button></div>}
    <label>Title<input disabled={busy} value={form.title} onChange={e => change("title", e.target.value)} /></label>
    <label>Coverage (comma separated)<input disabled={busy} value={form.coverage} onChange={e => change("coverage", e.target.value)} /></label>
    <label>X handle<input disabled={busy} pattern="@?[A-Za-z0-9_]{1,15}" value={form.x_handle} onChange={e => change("x_handle", e.target.value)} /></label>
    <label>Joined date<input disabled={busy} type="date" value={form.joined_date} onChange={e => change("joined_date", e.target.value)} /></label>
    <label>Bio (separate paragraphs with a blank line)<textarea disabled={busy} rows={6} value={form.bio} onChange={e => change("bio", e.target.value)} /></label>
    <button className="red-button" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
    {form.id && <button type="button" disabled={busy} onClick={() => { resetForm(); setMessage(""); }}>Cancel editing</button>}
    {message && <p role="status">{message}</p>}</form>
    <div className="panel"><h2>Public profiles</h2>{message && <p>{message}</p>}{items.map(w => <div className="writer-row" key={w.id}><div><b>{w.name}</b><span>/writers/{w.slug}</span></div><div className="writer-row-actions"><button type="button" disabled={busy} onClick={() => { slugLocked.current = true; setPhoto(null); setMessage(""); setForm({ id: w.id, slug: w.slug, name: w.name, profile_image: w.profile_image || "", coverage: (w.coverage || []).join(", "), x_handle: w.x_handle || "", bio: w.bio || "", title: w.title || "", joined_date: w.joined_date || "" }); formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>Edit</button><button type="button" className="delete-button" disabled={busy} aria-label={`Delete ${w.name}'s profile`} onClick={() => void deleteProfile(w)}>Delete</button></div></div>)}</div></>;
}
