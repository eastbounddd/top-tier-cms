"use server";

import { revalidatePath } from "next/cache";
import { authoredTakeaways, takeawayMax, takeawayMin } from "@/lib/articlePresentation";
import { normalizeArticleHeadings } from "@/lib/articleHeadingHtml";
import { isStoryLabel, type StoryLabel } from "@/lib/storyLabels";
import { canPublish, canPublishOwnArticle, chicagoDate } from "@/lib/articleWorkflow";
import { isArticleSlug } from "@/lib/articlePaths";
import { isRecruitingCategory, recruitingSections } from "@/lib/articleCategories";
import { scheduleArticleIndexNow } from "@/lib/indexnow";
import { createClient } from "@/lib/supabase/server";

type ArticleFields = {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  school: string;
  cover_image_url: string;
  is_top_story: boolean;
  labels: StoryLabel[];
  status: string;
  writer_profile_id: string | null;
  body: { html: string; author_name: string; keyTakeaways?: string[]; [key: string]: unknown };
  schedule?: string;
};

function revalidatePublication(...categories: (string | undefined)[]) {
  revalidatePath("/", "layout");
  revalidatePath("/sitemap.xml");
  if (categories.some(isRecruitingCategory)) {
    revalidatePath("/recruiting");
    for (const section of Object.values(recruitingSections)) revalidatePath(section.path);
  }
}

function saveFailure(id: string | null, operation: string, error: unknown) {
  console.error("[article-save]", { articleId: id, operation, error });
  const details = error as { message?: unknown; code?: unknown } | null;
  return {
    error: typeof details?.message === "string" && details.message ? details.message : "Could not complete the article save.",
    code: typeof details?.code === "string" ? details.code : undefined,
  };
}

export async function saveArticle(id: string | null, fields: ArticleFields, updatedAt: string | null) {
  try {
    return await persistArticle(id, fields, updatedAt);
  } catch (error) {
    return saveFailure(id, "save", error);
  }
}

async function persistArticle(id: string | null, fields: ArticleFields, updatedAt: string | null) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) return saveFailure(id, "authenticate", authError);
  if (!user) return { error: "Your login session expired. Please sign in again." };

  const articles = supabase.from("articles");
  const [{ data: profile, error: profileError }, existing] = await Promise.all([
    supabase.from("profiles").select("role,display_name").eq("id", user.id).maybeSingle(),
    id ? articles.select("id,author_id,status,category,slug,published_at,body,updated_at").eq("id", id).maybeSingle() : null,
  ]);
  if (profileError) return saveFailure(id, "load account profile", profileError);
  if (existing?.error) return saveFailure(id, "load article", existing.error);
  if (id && (!existing?.data || (!canPublish(profile?.role) && existing.data.author_id !== user.id))) {
    return { error: "Article not found or you don't have permission to save it." };
  }
  if (id && existing?.data?.updated_at !== updatedAt) return { error: "This article changed since you opened it. Copy any unsaved edits before reloading." };
  if (!["draft", "ready_for_review", "scheduled", "published"].includes(fields.status)) return { error: "Invalid article status." };
  if (!canPublish(profile?.role) && [fields.status, existing?.data?.status].includes("scheduled")) {
    return { error: "Only editors can schedule or change scheduled articles." };
  }
  if ((fields.status === "published" && !canPublishOwnArticle(profile?.role)) ||
      (existing?.data?.status === "published" && fields.status !== "published" && !canPublish(profile?.role))) {
    return { error: "You don't have permission to make this publishing change." };
  }
  const scheduledAt = fields.status === "scheduled" ? chicagoDate(fields.schedule || "") : null;
  if (fields.status === "scheduled" && (!scheduledAt || Date.parse(scheduledAt) <= Date.now())) {
    return { error: "Choose a future Central Time that exists on the calendar." };
  }
  if (typeof fields.title !== "string" || !fields.title.trim() || typeof fields.slug !== "string" || !fields.slug.trim() ||
      typeof fields.body?.html !== "string" || !fields.body.author_name?.trim()) return { error: "Add a headline, URL slug and byline." };
  if (!isArticleSlug(fields.slug)) return { error: "Use a URL slug of at least 3 characters with lowercase letters, numbers or hyphens." };
  const previous = existing?.data;
  const newTakeaways = fields.body.keyTakeaways;
  if (newTakeaways !== undefined) {
    if (!Array.isArray(newTakeaways) || newTakeaways.some(value => typeof value !== "string" || !value.trim()) ||
        newTakeaways.length > takeawayMax) return { error: "Add up to five takeaways." };
    const unchanged = JSON.stringify(newTakeaways) === JSON.stringify(authoredTakeaways(previous?.body).map(text => text.trim()));
    const legacyUnchanged = unchanged && (previous?.status === "published" ||
      (previous?.body?.keyTakeaways === undefined && Array.isArray(previous?.body?.takeaways)));
    if (fields.status !== "draft" && !legacyUnchanged && newTakeaways.length > 0 && newTakeaways.length < takeawayMin) {
      return { error: "Add at least three takeaways or leave the list empty." };
    }
  }
  if (["scheduled", "published"].includes(fields.status) && previous?.status !== "published" &&
      (fields.slug.length < 8 || !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(fields.slug))) {
    return { error: "Use a descriptive URL slug of at least 8 characters with hyphen-separated words." };
  }
  const publishedAt = scheduledAt || (fields.status === "published"
    ? previous?.status === "published" || (previous?.status === "scheduled" && Date.parse(previous.published_at) <= Date.now())
      ? previous.published_at || new Date().toISOString()
      : new Date().toISOString()
    : null);

  if (!Array.isArray(fields.labels) || fields.labels.length > 2 || new Set(fields.labels).size !== fields.labels.length ||
      !fields.labels.every(isStoryLabel)) return { error: "Choose up to two valid story labels." };

  const payload = {
    labels: fields.labels,
    is_sponsored: fields.labels.includes("PARTNER"),
    title: fields.title,
    slug: fields.slug,
    excerpt: fields.excerpt,
    category: fields.category,
    school: fields.school,
    cover_image_url: fields.cover_image_url,
    is_top_story: fields.is_top_story,
    status: fields.status,
    writer_profile_id: fields.writer_profile_id,
    body: {
      ...(typeof previous?.body === "object" ? previous.body : {}),
      ...fields.body,
      html: normalizeArticleHeadings(fields.body.html),
    },
    ...(publishedAt ? { published_at: publishedAt } : {}),
  };

  const { data, error } = id
    ? await (updatedAt ? articles.update(payload).eq("id", id).eq("updated_at", updatedAt) : articles.update(payload).eq("id", id).is("updated_at", null)).select("id,updated_at").maybeSingle()
    : await articles.insert({ ...payload, author_id: user.id }).select("id,updated_at").single();
  if (error) return saveFailure(id, id ? "update" : "insert", error);
  if (!data) return { error: "The article changed or you no longer have permission to save it." };
  let warning: string | undefined;
  if (previous?.status === "published" || previous?.status === "scheduled" || ["published", "scheduled"].includes(fields.status)) {
    try {
      revalidatePublication(previous?.category, fields.category);
    } catch (error) {
      console.error("[article-save]", { articleId: data.id, operation: "revalidate", error });
      warning = "Article saved. The public pages may take a moment to refresh.";
    }
  }
  scheduleArticleIndexNow(
    previous ? { status: previous.status, slug: previous.slug, published_at: previous.published_at } : null,
    { status: fields.status, slug: fields.slug, published_at: publishedAt },
  );
  return { error: null, id: data.id, updatedAt: data.updated_at, warning };
}

export async function notifyDeletedArticle(slug: string) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    scheduleArticleIndexNow({ status: "published", slug, published_at: new Date().toISOString() }, null);
  } catch (error) {
    console.error("[indexnow] delete notification failed", error instanceof Error ? error.message : error);
  }
}

export async function publishReviewedArticle(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in to publish.");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!canPublish(profile?.role)) throw new Error("Only editors can publish.");
  const reviewed = supabase.from("articles");
  const { data: story, error: readError } = await reviewed.select("slug,title,category,updated_at").eq("id", id).maybeSingle();
  if (readError || !story) throw new Error(readError?.message || "Article not found.");
  if (!story.title?.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(story.slug || "") || story.slug.length < 8) {
    throw new Error("Add a headline and a descriptive slug in the editor before publishing.");
  }
  const { data, error } = await reviewed
    .update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", id).eq("updated_at", story.updated_at).in("status", ["ready_for_review", "pending_review"]).select("id").maybeSingle();
  if (error || !data) throw new Error(error?.message || "This article is no longer ready for review.");
  scheduleArticleIndexNow(
    { status: "ready_for_review", slug: story.slug },
    { status: "published", slug: story.slug, published_at: new Date().toISOString() },
  );
  revalidatePublication(story.category);
}
