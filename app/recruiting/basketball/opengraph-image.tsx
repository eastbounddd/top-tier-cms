import { recruitingSections } from "@/lib/articleCategories";
import { ogSize, solidCard } from "@/lib/og/cards";

export const runtime = "nodejs";
export const revalidate = 3600;
export const alt = "Top Tier college basketball recruiting";
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return solidCard({ title: recruitingSections.basketball.title, kicker: "Top Tier Recruiting", max: 85 });
}
