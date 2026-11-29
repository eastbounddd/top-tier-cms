import type { Metadata } from "next";
import { recruitingSections } from "@/lib/articleCategories";
export const canonicalSite = "https://www.toptierstate.net";
export const socialCardUrl = (path = "") =>
  canonicalSite + (/^\/(?:schools|writers|articles)\/[^/]+$/.test(path) ||
    Object.values(recruitingSections).some(section => section.path === path) ? path : "") + "/opengraph-image";

export function pageMetadata(title: string, description: string, path: string): Metadata {
 const url = `${canonicalSite}${path === "/" ? "" : path}`;
 const fullTitle = `${title} | Top Tier`;
 return { title, description, alternates: { canonical: url }, openGraph: { type:"website", siteName:"Top Tier", title:fullTitle, description, url, images:[{url:socialCardUrl(path),width:1200,height:630,alt:"Top Tier"}] }, twitter: { card:"summary_large_image", site:"@TopTierStateX", title:fullTitle, description, images:[socialCardUrl(path)] } };
}
