import { after } from "next/server";
import { articlePath, isArticleSlug } from "@/lib/articlePaths";
import { canonicalSite } from "@/lib/pageMetadata";
import { indexNowKey } from "@/lib/indexnowKey";

const endpoint = "https://api.indexnow.org/indexnow";
const batchSize = 10_000;

export type IndexNowArticleState = {
  status?: string | null;
  slug?: string | null;
  published_at?: string | null;
};

export type IndexNowSubmitResult = {
  ok: boolean;
  submitted: number;
  status?: number;
  skipped?: boolean;
};

export function articleIndexNowUrl(slug: string | null | undefined) {
  if (!slug || (slug !== "n" && !isArticleSlug(slug))) return null;
  return canonicalSite + articlePath(slug);
}

export function isPublicArticle(article: IndexNowArticleState | null | undefined) {
  if (!articleIndexNowUrl(article?.slug)) return false;
  if (article?.status === "published") return true;
  if (article?.status !== "scheduled" || !article.published_at) return false;
  const time = Date.parse(article.published_at);
  return Number.isFinite(time) && time <= Date.now();
}

export function indexNowUrlsForChange(
  previous: IndexNowArticleState | null | undefined,
  next: IndexNowArticleState | null | undefined,
) {
  const urls: string[] = [];
  const add = (article: IndexNowArticleState | null | undefined) => {
    const url = articleIndexNowUrl(article?.slug);
    if (url && !urls.includes(url)) urls.push(url);
  };
  if (isPublicArticle(previous)) add(previous);
  if (isPublicArticle(next)) add(next);
  return urls;
}

export function articleUrlsFromSitemap(urls: string[]) {
  const prefix = `${canonicalSite}/articles/`;
  return [...new Set(urls.filter(url => url.startsWith(prefix)))];
}

export async function submitIndexNow(urls: string[]): Promise<IndexNowSubmitResult> {
  const list = articleUrlsFromSitemap(urls);
  if (!list.length) return { ok: true, submitted: 0 };
  const key = indexNowKey();
  if (!key) {
    console.error("[indexnow] skipped submission because INDEXNOW_KEY is missing or invalid");
    return { ok: false, submitted: 0, skipped: true };
  }
  const host = new URL(canonicalSite).host;
  const keyLocation = `${canonicalSite}/${key}.txt`;
  let submitted = 0;
  let status = 0;
  for (let index = 0; index < list.length; index += batchSize) {
    const urlList = list.slice(index, index + batchSize);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation, urlList }),
      signal: AbortSignal.timeout(10_000),
    });
    status = response.status;
    if (response.status !== 200 && response.status !== 202) {
      const body = await response.text().catch(() => "");
      console.error("[indexnow] submission rejected", {
        status: response.status,
        count: urlList.length,
        body: body.slice(0, 300),
      });
      return { ok: false, submitted, status: response.status };
    }
    submitted += urlList.length;
    console.info("[indexnow] submitted", {
      status: response.status,
      count: urlList.length,
      ...(urlList.length <= 5 ? { urls: urlList } : {}),
    });
  }
  return { ok: true, submitted, status };
}

export function scheduleIndexNow(urls: string[]) {
  const list = articleUrlsFromSitemap(urls);
  if (!list.length) return;
  const run = async () => {
    try {
      await submitIndexNow(list);
    } catch (error) {
      console.error("[indexnow] submission failed", error instanceof Error ? error.message : error);
    }
  };
  try {
    after(run);
  } catch (error) {
    console.error("[indexnow] deferred submission unavailable", error instanceof Error ? error.message : error);
    void run();
  }
}

export function scheduleArticleIndexNow(
  previous: IndexNowArticleState | null | undefined,
  next: IndexNowArticleState | null | undefined,
) {
  try {
    scheduleIndexNow(indexNowUrlsForChange(previous, next));
  } catch (error) {
    console.error("[indexnow] could not schedule submission", error instanceof Error ? error.message : error);
  }
}
