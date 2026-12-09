import Link from "next/link";
import { RelatedCard } from "@/components/ArticleRecirculation";
import type { pickMoreOnSchool } from "@/lib/relatedStories";

export function ArticleMoreOn({ selection, schoolName, schoolLabels }: {
  selection: ReturnType<typeof pickMoreOnSchool>;
  schoolName?: string;
  schoolLabels: ReadonlyMap<string, string>;
}) {
  const { heading, hubHref, next, more } = selection;
  if (!next) return null;

  return <section className="editorial-section more-on" aria-labelledby="more-on-heading">
    <div className="editorial-heading">
      <h2 id="more-on-heading">{heading}</h2>
      {hubHref && <Link href={hubHref}>Visit the {schoolName} hub</Link>}
    </div>
    <RelatedCard story={next} next moreOn="next" schoolLabel={schoolLabels.get(next.id)}
      sizes="(max-width: 650px) calc(100vw - 46px), (max-width: 900px) calc(100vw - 58px), 662px" />
    {more.length > 0 && <div className="more-on-grid">
      {more.map(story => <RelatedCard key={story.id} story={story} moreOn="more"
        schoolLabel={schoolLabels.get(story.id)} sizes="112px" />)}
    </div>}
  </section>;
}
