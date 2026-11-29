import { getWriter } from "@/lib/writerDirectory";
import { writerProfilePhoto } from "@/lib/writerPhoto";
import { ogImage } from "@/lib/og/assets";
import { defaultCard, solidCard } from "@/lib/og/cards";

export const runtime = "nodejs";
export const revalidate = 300;
export const alt = "Top Tier writer profile";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function WriterImage({ params }: { params: Promise<{ slug: string }> }) {
  const writer = await getWriter((await params).slug);
  if (!writer) return defaultCard();
  const src = await ogImage(writerProfilePhoto(writer.profile_image), 160, 160);
  const initials = writer.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return solidCard({ title: writer.name, max: 90, portrait: { src, initials },
    subtitle: [writer.title, writer.coverage?.filter(Boolean).join(", ")].filter(Boolean).join(" · ") });
}
