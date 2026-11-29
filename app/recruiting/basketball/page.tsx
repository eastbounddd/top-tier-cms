import { RecruitingCategoryPage } from "@/components/RecruitingCategoryPage";
import { recruitingSections } from "@/lib/articleCategories";
import { pageMetadata } from "@/lib/pageMetadata";

const section = recruitingSections.basketball;
export const metadata = pageMetadata(section.title, section.description, section.path);
export const dynamic = "force-static";
export const revalidate = 60;

export default function Page() {
  return <RecruitingCategoryPage sport="basketball" />;
}
