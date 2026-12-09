import Link from "next/link";
import Image from "next/image";
import { topTierLogo } from "@/lib/brand";
import { BreakingBar } from "@/components/BreakingBar";
import { MobileNavigation } from "@/components/MobileNavigation";
import { ActiveNavLink } from "@/components/ActiveNavLink";
import { RecruitingNavigation } from "@/components/RecruitingNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";

const links = [
  ["/articles", "Latest"], ["/college-football", "Football"],
  ["/basketball", "Basketball"],
  ["/boards", "Boards"], ["/schools", "Schools"],
  ["/recruiting", "Recruiting"], ["/writers", "Writers"],
] as const;

export function Header({ ticker = true, tickerRevalidate }: { ticker?: boolean; tickerRevalidate?: number }) {
  return <>
    <header className="editorial-header">
      <div className="shell editorial-nav">
        <Link href="/" className="editorial-brand"><Image {...topTierLogo} alt="Top Tier" sizes="50px" priority /></Link>
        <nav className="editorial-desktop-nav" aria-label="Main navigation">
          {links.map(([href, label]) => href === "/recruiting" ? <RecruitingNavigation key={href} /> :
            <ActiveNavLink key={href} href={href} label={label} />)}
        </nav>
        <Link className="editorial-subscribe" href="/#newsletter">Subscribe</Link>
        <MobileNavigation links={links} />
        <ThemeToggle />
      </div>
    </header>
    {ticker && <BreakingBar revalidate={tickerRevalidate} />}
  </>;
}
