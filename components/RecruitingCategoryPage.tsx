import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { NewsFeed } from "@/components/NewsFeed";
import { recruitingSections } from "@/lib/articleCategories";
import { stories } from "@/lib/editorial";

export async function RecruitingCategoryPage({ sport }: { sport: keyof typeof recruitingSections }) {
  const section = recruitingSections[sport];
  const articles = await stories({ category: section.label, limit: null });
  return <><Header /><main id="main-content" className="editorial shell newsroom-index">
    <section className="newsroom-heading"><small>Top Tier Recruiting Coverage</small>
      <h1>{section.title}</h1><p>{section.description}</p>
    </section>
    <NewsFeed articles={articles} recruiting />
  </main><Footer /></>;
}
