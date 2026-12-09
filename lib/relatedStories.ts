import type { Article } from "@/components/ArticleCard";
import { articlePath } from "@/lib/articlePaths";
import { schoolByName } from "@/lib/editorial";
import { getSchoolBySlug } from "@/lib/schools";

type MoreOnInput = {
  current: Pick<Article, "id" | "slug" | "category" | "published_at">;
  school?: ReturnType<typeof schoolByName>;
  schoolStories: Article[];
  categoryStories: Article[];
  generalStories: Article[];
  limit?: number;
};

function timestamp(story: Pick<Article, "published_at">) {
  const value = Date.parse(story.published_at ?? "");
  return Number.isNaN(value) ? -Infinity : value;
}

function newest(stories: Article[]) {
  return stories.reduce<Article | undefined>((best, story) =>
    !best || timestamp(story) > timestamp(best) ? story : best, undefined);
}

export function pickMoreOnSchool({
  current, school, schoolStories, categoryStories, generalStories, limit = 4,
}: MoreOnInput) {
  const hub = school && getSchoolBySlug(school.slug);
  const seen = new Set([articlePath(current.slug)]);
  const collect = (stories: Article[], cap = Infinity) => {
    const matches: Article[] = [];
    for (const story of stories) {
      if (matches.length >= cap) break;
      const path = articlePath(story.slug);
      if (story.id === current.id || seen.has(path)) continue;
      matches.push(story);
      seen.add(path);
    }
    return matches;
  };

  const sameSchool = collect(hub ? schoolStories.filter(story => {
    const secondary = typeof story.body === "object" ? story.body?.secondary_school : undefined;
    return [story.school, secondary].some(tag => schoolByName(tag)?.slug === hub.slug);
  }) : []);
  const sameCategory = collect(categoryStories.filter(story => current.category && story.category === current.category),
    limit - sameSchool.length);
  const latest = collect(generalStories, limit - sameSchool.length - sameCategory.length);
  const candidates = [...sameSchool, ...sameCategory, ...latest];
  const next = limit > 0
    ? newest(sameSchool.filter(story => timestamp(story) < timestamp(current))) ?? newest(candidates)
    : undefined;

  return {
    heading: hub && sameSchool.length >= 2 ? `More on ${hub.name}`
      : sameCategory.length ? `More ${current.category}` : "Latest from Top Tier",
    hubHref: hub ? `/schools/${hub.slug}` : undefined,
    next,
    more: next ? candidates.filter(story => story !== next).slice(0, limit - 1) : [],
  };
}
