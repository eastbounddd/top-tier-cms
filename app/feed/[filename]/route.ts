import { categoryFeed, loadFeedArticles, rssResponse } from "@/lib/articleFeed";

export const revalidate = 300;

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const channel = categoryFeed((await params).filename);
  if (!channel) return new Response(null, { status: 404 });
  return rssResponse(channel, await loadFeedArticles({ category: channel.category }));
}
