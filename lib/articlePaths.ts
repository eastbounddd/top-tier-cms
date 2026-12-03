export const legacyArticleSlug = "no-such-thing-as-a-morale-victory-unless";
export const articleSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isArticleSlug = (slug: string) => slug.length >= 3 && articleSlugPattern.test(slug);

export function articleSlugFromTitle(title: string) {
  const slug = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug.length >= 3 ? slug : slug ? `article-${slug}` : "";
}

export const articlePath = (slug: string) => "/articles/" + encodeURIComponent(slug === "n" ? legacyArticleSlug : slug);
