import { getSchoolBySlug } from "@/lib/schools";
import { schoolColors } from "@/lib/schoolColors";
import { defaultCard, solidCard } from "@/lib/og/cards";
import { ogSchoolLogo } from "@/lib/og/assets";

export const runtime = "nodejs";
export const revalidate = 3600;
export const alt = "Top Tier school coverage";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function SchoolImage({ params }: { params: Promise<{ slug: string }> }) {
  const school = getSchoolBySlug((await params).slug);
  if (!school) return defaultCard();
  const { primary, secondary } = schoolColors(school.slug);
  return solidCard({ title: school.name, background: primary, accent: secondary,
    accentWidth: school.slug === "arkansas" ? 12 : 20,
    handle: school.xHandle, schoolCard: true, teamLogo: await ogSchoolLogo(school),
    subtitle: "Football News, Recruiting & Analysis", max: 122, rows: 1 });
}
