import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import { ogAssets } from "./assets";

export const ogSize = { width: 1200, height: 630 };
const cacheHeaders = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" };
export const navy = "#1a1e4a";
export const crimson = "#9d2235";

function fitHeadline(text: string, width: number, maxSize: number, maxLines: number, measure: (s: string) => number) {
  const words = text.toUpperCase().trim().split(/\s+/);
  for (let size = maxSize; size >= 1; size--) {
    const lines: string[] = [];
    for (const word of words) {
      const last = lines.at(-1);
      if (last && measure(last + " " + word) * size * 1.045 <= width) lines[lines.length - 1] += " " + word;
      else lines.push(word);
    }
    if (lines.length <= maxLines && lines.every(line => measure(line) * size * 1.045 <= width)) return { lines, size };
  }
  return { lines: [words.join(" ")], size: 1 };
}

function Headline({ text, width, max = 90, rows = 2, measure }: {
  text: string; width: number; max?: number; rows?: number; measure: (s: string) => number;
}) {
  const { lines, size } = fitHeadline(text, width, max, rows, measure);
  return <div style={{ display: "flex", flexDirection: "column", fontFamily: "Barlow", fontSize: size, lineHeight: 0.98, width }}>
    {lines.map((line, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{line}</div>)}
  </div>;
}

function Pill({ children, background }: { children: ReactNode; background?: string }) {
  return <div style={{ display: "flex", alignSelf: "flex-start", border: "1.5px solid rgba(255,255,255,0.38)",
    background: background || "rgba(12,14,23,0.63)", color: "#fff", padding: "10px 21px", borderRadius: 50, fontSize: 23 }}>
    {children}
  </div>;
}

function Brand({ logo, handle, teamLogo }: { logo: string; handle: string; teamLogo?: string }) {
  return <div style={{ position: "absolute", right: 42, top: 130, width: 318, display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
    {teamLogo ? <div style={{ display: "flex", width: 282, height: 282, alignItems: "center", justifyContent: "center", background: "#fff", borderRadius: 32 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={teamLogo} width={212} height={212} style={{ objectFit: "contain" }} alt="" />
    </div> :
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logo} width={318} style={{ objectFit: "contain", height: 282 }} alt="" />}
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 23, color: "#fff" }}>
      <svg viewBox="0 0 24 24" width={22} height={22}><path fill="#fff" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.657l-5.214-6.817-5.967 6.817H1.68l7.73-8.835L1.254 2.25h6.826l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" /></svg>
      <span>@{handle}</span>
    </div>
  </div>;
}

type SolidCard = {
  title: string; background?: string; accent?: string; accentWidth?: number; handle?: string;
  kicker?: string; subtitle?: string; extra?: ReactNode; portrait?: { src?: string; initials: string };
  max?: number; rows?: number; schoolCard?: boolean; teamLogo?: string;
};

export async function solidCard({ title, background = navy, accent = crimson, accentWidth = 18,
  handle = "TopTierStateX", kicker, subtitle, extra, portrait, max, rows, schoolCard, teamLogo }: SolidCard) {
  const { fonts, logo, measure } = await ogAssets();
  return new ImageResponse(
    <div style={{ display: "flex", position: "relative", width: "100%", height: "100%", background, color: "#fff", fontFamily: "Inter" }}>
      <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, backgroundImage: "linear-gradient(135deg, rgba(255,255,255,0.08), rgba(0,0,0,0.49))" }} />
      {Array.from({ length: 28 }, (_, i) => <div key={i} style={{ position: "absolute", left: 0, top: i * 24, width: 1200, height: 1, background: "rgba(255,255,255,0.065)" }} />)}
      <div style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: accentWidth, background: accent }} />
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 746, marginLeft: 65, gap: 15 }}>
        {portrait && <div style={{ display: "flex", width: 125, height: 125, border: "4px solid #fff", borderRadius: "50%", overflow: "hidden", alignItems: "center", justifyContent: "center", background: crimson, fontFamily: "Barlow", fontSize: 58 }}>
          {portrait.src
            // eslint-disable-next-line @next/next/no-img-element
            ? <img alt="" src={portrait.src} width={117} height={117} style={{ objectFit: "cover", borderRadius: "50%" }} />
            : portrait.initials}
        </div>}
        {kicker && <div style={{ fontSize: 24, letterSpacing: 2 }}>{kicker}</div>}
        <Headline text={title} width={746} measure={measure} max={max} rows={rows} />
        <div style={{ width: 76, height: 6, background: accent }} />
        {subtitle && <div style={{ fontSize: 28, lineHeight: 1.13 }}>{subtitle}</div>}
        {extra}
        {!schoolCard && <Pill>toptierstate.net · 100% free</Pill>}
      </div>
      <Brand logo={logo} handle={handle} teamLogo={teamLogo} />
    </div>, { ...ogSize, fonts, headers: cacheHeaders },
  );
}

export const defaultCard = () => solidCard({ title: "College Football News, Recruiting & Analysis", kicker: "TOP TIER", max: 85 });

export async function photoCard(title: string, photo: string) {
  const { fonts, measure } = await ogAssets();
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", position: "relative", display: "flex", fontFamily: "Inter", background: navy, color: "#fff" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt="" width={1200} height={630} style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, objectFit: "cover" }} />
      <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, backgroundImage: "linear-gradient(0deg, rgba(0,0,0,0.94), rgba(0,0,0,0.52) 32%, rgba(0,0,0,0) 75%)" }} />
      <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, backgroundImage: "linear-gradient(90deg, rgba(0,0,0,0.36), rgba(0,0,0,0) 78%)" }} />
      <div style={{ position: "absolute", bottom: 49, left: 62, display: "flex", flexDirection: "column", gap: 20 }}>
        <Headline text={title} width={1076} max={72} measure={measure} />
        <Pill>toptierstate.net</Pill>
      </div>
    </div>, { ...ogSize, fonts, headers: cacheHeaders },
  );
}
