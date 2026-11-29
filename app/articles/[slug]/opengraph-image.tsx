import { publicArticles } from "@/lib/articleWorkflow";
import { editorialClient, legacyArticleSlug } from "@/lib/editorial";
import { ogImage } from "@/lib/og/assets";
import { defaultCard, photoCard, solidCard } from "@/lib/og/cards";
import { trackerCard, trackerType } from "@/lib/og/trackers";

export const runtime = "nodejs";
export const revalidate = 60;
export const alt = "Top Tier article preview";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function ArticleImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = editorialClient();
  const lookup = (value: string) => db.from("articles").select("*").eq("slug", value).or(publicArticles()).maybeSingle();
  let { data, error } = await lookup(slug);
  if (!data && !error && slug === legacyArticleSlug) ({ data, error } = await lookup("n"));
  if (error) throw new Error(error.message);
  if (!data) return defaultCard();

  const tracker = trackerType(data);
  if (tracker) return trackerCard(tracker, data);
  const photo = await ogImage(data.cover_image_url, size.width, size.height);
  return photo ? photoCard(data.title, photo) : solidCard({ title: data.title, max: 72 });
}
