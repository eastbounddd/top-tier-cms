import { publicArticles } from "@/lib/articleWorkflow";
import { editorialClient, legacyArticleSlug } from "@/lib/editorial";
import { ogImage } from "@/lib/og/assets";
import { photoCard, solidCard } from "@/lib/og/cards";
import { trackerCard, trackerType } from "@/lib/og/trackers";
import sharp from "sharp";

export const runtime = "nodejs";
export const revalidate = 86400;
export const dynamic = "force-static";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug.trim().length < 3) return new Response(null, { status: 404 });
  const db = editorialClient();
  const lookup = (value: string) => db.from("articles").select("*").eq("slug", value).or(publicArticles()).maybeSingle();
  let { data, error } = await lookup(slug);
  if (!data && !error && slug === legacyArticleSlug) ({ data, error } = await lookup("n"));
  if (error) throw new Error(error.message);
  if (!data) return new Response(null, { status: 404 });

  const tracker = trackerType(data);
  const photo = tracker ? undefined : await ogImage(data.cover_image_url, 1200, 630);
  const card = tracker ? await trackerCard(tracker, data) :
    photo ? await photoCard(data.title, photo) : await solidCard({ title: data.title, max: 72 });
  const rendered = Buffer.from(await card.arrayBuffer());
  let image: Buffer<ArrayBufferLike>;
  for (const quality of [85, 78, 70, 60]) {
    image = await sharp(rendered).jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
    if (image.length <= 300_000) break;
  }
  return new Response(new Uint8Array(image!), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800",
      "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
