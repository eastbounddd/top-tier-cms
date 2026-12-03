import { loadFeedArticles, rssResponse } from "@/lib/articleFeed";
import { getSchoolBySlug } from "@/lib/schools";

export const revalidate = 300;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const school = getSchoolBySlug((await params).slug);
  if (!school) return new Response(null, { status: 404 });
  const path = `/schools/${school.slug}`;
  return rssResponse({
    title: `${school.name} | Top Tier`,
    description: `The latest ${school.name} articles from Top Tier.`,
    path,
    feedPath: `${path}/feed.xml`,
  }, await loadFeedArticles({ school: school.name }));
}
