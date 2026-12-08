import { canonicalSite } from "@/lib/pageMetadata";

export const feedImageWidth = 1600;
export const feedImageHeight = 900;

const siteHost = "www.toptierstate.net";

function blockedHost(host: string) {
  return host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") ||
    host === "metadata.google.internal" || host === "encrypted-tbn0.gstatic.com" || host.endsWith(".gstatic.com") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":");
}

export function feedImageSource(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return; }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port || blockedHost(host)) return;
  const allowed = host.endsWith(".supabase.co") || host === "images.openai.com" || host === "a.espncdn.com" ||
    host === "on3static.com" || (host === siteHost && /\.(?:png|jpe?g|webp|gif|avif)$/i.test(url.pathname) && url.pathname !== "/rss/image");
  return allowed ? url : undefined;
}

export function feedImage(value: string | null | undefined) {
  let url: URL;
  try { url = new URL(value || "", canonicalSite + "/"); } catch { return; }
  if (url.protocol !== "https:" || blockedHost(url.hostname.toLowerCase())) return;
  const jpeg = /\.jpe?g$/i.test(url.pathname);
  const png = /\.png$/i.test(url.pathname);
  if (jpeg || png) return { href: url.href, type: jpeg ? "image/jpeg" as const : "image/png" as const, width: feedImageWidth, height: feedImageHeight };
  if (!feedImageSource(url.href)) return;
  const proxy = new URL("/rss/image", canonicalSite);
  proxy.searchParams.set("url", url.href);
  return { href: proxy.href, type: "image/jpeg" as const, width: feedImageWidth, height: feedImageHeight };
}
