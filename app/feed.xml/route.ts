import { loadFeedArticles, mainFeed, rssResponse } from "@/lib/articleFeed";

export const revalidate = 300;

export async function GET() {
  return rssResponse(mainFeed, await loadFeedArticles(), true);
}
