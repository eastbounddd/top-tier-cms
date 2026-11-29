import { trackerStat, type TrackerMetric } from "@/lib/trackerStats";
import { ogImage } from "./assets";
import { solidCard } from "./cards";

type TrackerArticle = {
  slug: string; title: string; excerpt?: string | null; body?: unknown;
  og_tracker_type?: string | null; og_tracker_count?: number | null; og_team_ids?: number[] | null;
  updated_at?: string | null; content_updated_at?: string | null; published_at?: string | null;
};

export function trackerType(article: TrackerArticle): TrackerMetric | undefined {
  if (article.og_tracker_type === "playoff" || article.og_tracker_type === "bowl" || article.og_tracker_type === "coaching") {
    return article.og_tracker_type;
  }
  if (/^\d{4}-college-football-playoff-picture-bubble-watch-projected-bracket$/.test(article.slug)) return "playoff";
  if (/^\d{4}-college-football-bowl-eligibility-tracker$/.test(article.slug)) return "bowl";
  if (/^\d{4}-college-football-coaching-carousel-tracker$/.test(article.slug)) return "coaching";
}

export async function trackerCard(type: TrackerMetric, article: TrackerArticle) {
  const list = Array.isArray(article.og_team_ids) ? article.og_team_ids : [];
  const teamIds = type === "bowl" ? [] : list.slice(0, 5);
  const logos = await Promise.all(teamIds.map(id => Number.isSafeInteger(id) && id > 0
    ? ogImage(`https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`, 74, 74, true) : undefined));
  const teamRow = logos.some(Boolean) && <div style={{ display: "flex", gap: 17, marginTop: 4 }}>
    {logos.map((src, index) => src && <div key={index} style={{ display: "flex", position: "relative", width: 72, height: 72,
      borderRadius: "50%", background: "#fff", alignItems: "center", justifyContent: "center" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" width={58} height={58} />
      {type === "playoff" && <span style={{ position: "absolute", top: -5, right: -5, color: "#fff", background: "#9d2235",
        fontSize: 16, padding: "2px 6px", borderRadius: 10 }}>{index + 1}</span>}
    </div>)}
  </div>;
  const stat = type === "playoff" ? undefined : trackerStat(type, article)?.match(/^\d+/)?.[0];
  const count = article.og_tracker_count ?? stat;
  const modified = [article.content_updated_at, article.updated_at, article.published_at].find(value => value && Number.isFinite(Date.parse(value)));
  const updated = modified ? "Updated " + new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", month: "short", day: "numeric",
  }).format(new Date(modified)) : undefined;

  if (type === "bowl") return solidCard({
    kicker: "Bowl Eligibility Tracker",
    title: count == null ? "Bowl Eligibility Tracker" : String(count),
    subtitle: count == null ? updated : "teams are bowl eligible",
    extra: count != null && updated ? <div style={{ fontSize: 21 }}>{updated}</div> : undefined,
    max: count == null ? 82 : 144,
  });
  return solidCard({
    title: type === "playoff" ? "CFP Bracket Projection" : "Coaching Carousel Tracker",
    subtitle: updated, max: 74,
    extra: <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {type === "coaching" && <div style={{ display: "flex", alignSelf: "flex-start", borderRadius: 30,
        padding: "8px 16px", background: "#9d2235", fontSize: 22 }}>
        {count == null ? "OPEN JOBS" : `${count} OPEN JOBS`}
      </div>}
      {teamRow}
    </div>,
  });
}
