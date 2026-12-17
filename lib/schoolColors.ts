import { existsSync } from "node:fs";
import { join } from "node:path";
import type { CSSProperties } from "react";
import { getSchoolBySlug } from "@/lib/schools";

type SchoolColors = { primary: string; secondary: string; abbr: string; dark?: string; banner?: string; whiteBannerText?: boolean; whiteBannerLogo?: boolean; followInk?: string };

export const SCHOOL_COLORS: Record<string, SchoolColors> = {
  alabama: { primary: "#9E1B32", secondary: "#FFFFFF", whiteBannerText: true, abbr: "ALA" },
  arkansas: { primary: "#9D2235", secondary: "#FFFFFF", whiteBannerText: true, abbr: "ARK" },
  auburn: { primary: "#0C2340", secondary: "#E87722", followInk: "#0C2340", abbr: "AUB" },
  baylor: { primary: "#154734", secondary: "#FFB81C", banner: "#FFB81C", abbr: "BU" },
  byu: { primary: "#0047BA", secondary: "#FFFFFF", whiteBannerText: true, abbr: "BYU" },
  clemson: { primary: "#F66733", secondary: "#522D80", dark: "#522D80", abbr: "CLEM" },
  fsu: { primary: "#782F40", secondary: "#CEB888", banner: "#CEB888", abbr: "FSU" },
  georgia: { primary: "#BA0C2F", secondary: "#000000", abbr: "UGA" },
  illinois: { primary: "#FF5F05", secondary: "#13294B", dark: "#13294B", banner: "#13294B", whiteBannerText: true, abbr: "ILL" },
  kansas: { primary: "#0051BA", secondary: "#E8000D", whiteBannerText: true, abbr: "KU" },
  kentucky: { primary: "#0033A0", secondary: "#FFFFFF", whiteBannerText: true, abbr: "UK" },
  marshall: { primary: "#00B140", secondary: "#FFFFFF", dark: "#005F28", whiteBannerText: true, abbr: "MU" },
  michigan: { primary: "#00274C", secondary: "#FFCB05", abbr: "UM" },
  "mississippi-state": { primary: "#660000", secondary: "#FFFFFF", whiteBannerText: true, abbr: "MSU" },
  missouri: { primary: "#000000", secondary: "#F1B82D", banner: "#F1B82D", abbr: "MIZ" },
  nebraska: { primary: "#E41C38", secondary: "#F5F1E7", dark: "#B30E2A", banner: "#F5F1E7", abbr: "NEB" },
  "notre-dame": { primary: "#0C2340", secondary: "#C99700", banner: "#C99700", abbr: "ND" },
  oklahoma: { primary: "#841617", secondary: "#FFF4D8", banner: "#FFF4D8", abbr: "OU" },
  "oregon-state": { primary: "#DC4405", secondary: "#000000", dark: "#000000", whiteBannerText: true, abbr: "OSU" },
  tennessee: { primary: "#FF8200", secondary: "#FFFFFF", dark: "#8A4100", banner: "#111111", abbr: "TENN" },
  tulane: { primary: "#006747", secondary: "#43B3AE", whiteBannerText: true, abbr: "TU" },
  utah: { primary: "#CC0000", secondary: "#000000", whiteBannerText: true, abbr: "UTAH" },
  vanderbilt: { primary: "#1C1C1C", secondary: "#CFAE70", abbr: "VU" },
  "virginia-tech": { primary: "#630031", secondary: "#CF4420", whiteBannerText: true, abbr: "VT" },
  lsu: { primary: "#461D7C", secondary: "#FDD023", followInk: "#2E1065", abbr: "LSU" },
  "texas": { primary: "#BF5700", secondary: "#FFFFFF", whiteBannerText: true, whiteBannerLogo: true, abbr: "TEX" },
  "florida": { primary: "#0021A5", secondary: "#FA4616", whiteBannerText: true, abbr: "FLO" },
  "ole-miss": { primary: "#14213D", secondary: "#FFFFFF", whiteBannerText: true, abbr: "MISS" },
  "south-carolina": { primary: "#73000A", secondary: "#FFFFFF", whiteBannerText: true, abbr: "SC" },
  "texas-am": { primary: "#500000", secondary: "#FFFFFF", whiteBannerText: true, whiteBannerLogo: true, abbr: "TAMU" },
  "ohio-state": { primary: "#BB0000", secondary: "#FFFFFF", whiteBannerText: true, whiteBannerLogo: true, abbr: "OSU" },
  "indiana": { primary: "#990000", secondary: "#FFFFFF", whiteBannerText: true, whiteBannerLogo: true, abbr: "IND" },
  "oregon": { primary: "#154733", secondary: "#FEE123", whiteBannerText: true, abbr: "ORE" },
  "iowa": { primary: "#111111", secondary: "#FFCD00", whiteBannerText: true, whiteBannerLogo: true, abbr: "IOW" },
  "usc": { primary: "#990000", secondary: "#FFCC00", whiteBannerText: true, abbr: "USC" },
  "rutgers": { primary: "#CC0033", secondary: "#FFFFFF", whiteBannerText: true, abbr: "RUT" },
  "penn-state": { primary: "#041E42", secondary: "#FFFFFF", whiteBannerText: true, abbr: "PSU" },
  "michigan-state": { primary: "#18453B", secondary: "#FFFFFF", whiteBannerText: true, whiteBannerLogo: true, abbr: "MSU" },
  "west-virginia": { primary: "#002855", secondary: "#EAAA00", whiteBannerText: true, whiteBannerLogo: true, abbr: "WVU" },
  "arizona": { primary: "#0C234B", secondary: "#FFFFFF", whiteBannerText: true, abbr: "ARI" },
  "houston": { primary: "#C8102E", secondary: "#FFFFFF", whiteBannerText: true, abbr: "HOU" },
  "oklahoma-state": { primary: "#FF7300", secondary: "#000000", whiteBannerText: true, abbr: "OSU" },
  "ucf": { primary: "#111111", secondary: "#BA9B37", whiteBannerText: true, abbr: "UCF" },
  "texas-tech": { primary: "#CC0000", secondary: "#FFFFFF", banner: "#111111", whiteBannerText: true, abbr: "TTU" },
  "wake-forest": { primary: "#111111", secondary: "#9E7E38", whiteBannerText: true, abbr: "WF" },
  "miami": { primary: "#005030", secondary: "#F47321", whiteBannerText: true, abbr: "MIA" },
  "louisville": { primary: "#AD0000", secondary: "#FFFFFF", whiteBannerText: true, abbr: "LOU" },
  "smu": { primary: "#0033A0", secondary: "#FFFFFF", whiteBannerText: true, abbr: "SMU" },
  "nc-state": { primary: "#CC0000", secondary: "#FFFFFF", whiteBannerText: true, abbr: "NCSU" },
  "north-carolina": { primary: "#13294B", secondary: "#4B9CD3", whiteBannerText: true, abbr: "UNC" },
  "new-mexico": { primary: "#BA0C2F", secondary: "#FFFFFF", whiteBannerText: true, abbr: "UNM" },
  "north-texas": { primary: "#00853E", secondary: "#FFFFFF", whiteBannerText: true, whiteBannerLogo: true, abbr: "UNT" },
  "unlv": { primary: "#CF0A2C", secondary: "#FFFFFF", whiteBannerText: true, abbr: "UNL" },
};

const whiteExpansionBannerLogos = new Set(["tcu", "kansas-state", "san-diego-state", "texas-state", "washington-state"]);

const defaultColors: SchoolColors = { primary: "#C81E25", secondary: "#FFFFFF", abbr: "TT" };
export function schoolColors(slug?: string): SchoolColors {
  const brand = slug ? getSchoolBySlug(slug)?.brand : undefined;
  return brand ? {
    primary: brand.primary,
    secondary: brand.secondary,
    abbr: brand.shortName,
    banner: brand.banner,
    whiteBannerLogo: Boolean(slug && whiteExpansionBannerLogos.has(slug)),
  } : SCHOOL_COLORS[slug ?? ""] ?? defaultColors;
}

const luminance = (hex: string) => [1, 3, 5].reduce((value, start, index) => {
  const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
  return value + [0.2126, 0.7152, 0.0722][index] * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
}, 0);

const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

export function schoolPrimaryPill(slug?: string) {
  const backgroundColor = slug ? schoolColors(slug).primary : "#111111";
  return { backgroundColor, color: readableInk(backgroundColor) };
}

function readableInk(background: string) {
  if (contrast("#FFFFFF", background) >= 4.5) return "#FFFFFF";
  return contrast("#111111", background) >= 4.5 ? "#111111" : "#000000";
}

const labelSurfaces = {
  dark: ["#17191d", "#202329", "#262a31"],
  light: ["#ffffff", "#f8f9fa", "#fafafa"],
} as const;
const labelMinContrast = 4.7;

function hexChannels(hex: string) {
  const full = hex.replace("#", "");
  const expanded = full.length === 3 ? [...full].map(channel => channel + channel).join("") : full;
  return [0, 2, 4].map(start => parseInt(expanded.slice(start, start + 2), 16));
}

function toHex(values: number[]) {
  return "#" + values.map(value => Math.round(value).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function mixHex(foreground: string, background: string, amount: number) {
  const fg = hexChannels(foreground);
  const bg = hexChannels(background);
  return toHex(fg.map((channel, index) => channel * amount + bg[index] * (1 - amount)));
}

function colorChroma(hex: string) {
  const [red, green, blue] = hexChannels(hex);
  return Math.max(red, green, blue) - Math.min(red, green, blue);
}

function colorDistance(a: string, b: string) {
  const left = hexChannels(a);
  const right = hexChannels(b);
  return Math.hypot(...left.map((channel, index) => channel - right[index]));
}

type LabelTone = { fill: string; percent: number; ink: string; border: string };

function readableLabel(ink: string, fills: string[]) {
  return Math.min(...fills.map(fill => contrast(ink, fill)));
}

function pickTone(fill: string, ink: string, percents: readonly number[], surfaces: readonly string[], separation: number) {
  for (const percent of percents) {
    const fills = surfaces.map(surface => mixHex(fill, surface, percent / 100));
    const visible = fills.every((swatch, index) => colorDistance(swatch, surfaces[index]) >= separation);
    if (visible && readableLabel(ink, fills) >= labelMinContrast) return { fill, percent, ink };
  }
  return undefined;
}

// Bright accents (gold, maize, orange, white) stay the label text when they clear the card.
// Dark secondaries (black, navy, maroon) give way to white or a lightened accent so the badge
// still reads on both the light page and the dark card.
function labelInks(primary: string, secondary: string, dark: boolean) {
  const accent = luminance(secondary) >= 0.7 || (luminance(secondary) >= 0.22 && colorChroma(secondary) >= 20);
  const lifted = colorChroma(secondary) >= 28 && luminance(secondary) > 0.05 && luminance(secondary) < 0.55
    ? [mixHex("#FFFFFF", secondary, 0.32), mixHex("#FFFFFF", secondary, 0.5)] : [];
  const colors = dark
    ? [accent ? secondary : undefined, ...lifted,
      luminance(primary) >= 0.28 && luminance(secondary) < 0.22 ? secondary : undefined,
      luminance(primary) >= 0.35 ? "#111111" : undefined, "#FFFFFF", "#111111"]
    : [accent && luminance(secondary) < 0.92 ? secondary : undefined,
      luminance(primary) >= 0.25 && luminance(secondary) < 0.22 ? secondary : undefined,
      ...lifted, luminance(primary) < 0.28 ? "#FFFFFF" : undefined, "#111111", "#FFFFFF"];
  return [...new Set(colors.filter((color): color is string => Boolean(color)))];
}

function labelPercents(ink: string, dark: boolean) {
  if (luminance(ink) < 0.2) return dark ? [82, 90, 76, 100, 70, 64, 58] : [74, 68, 82, 62, 86, 56, 92, 100];
  return dark ? [58, 64, 52, 70, 46, 76, 82, 40, 90, 100] : [68, 74, 62, 80, 56, 86, 92, 50, 100];
}

function labelBorder(primary: string, secondary: string, tone: { fill: string; ink: string }, surfaces: readonly string[], dark: boolean) {
  let border = tone.fill !== primary
    ? !dark && luminance(tone.ink) < 0.25 ? tone.ink : tone.fill
    : dark && luminance(primary) < 0.1 && colorChroma(primary) >= 20 ? mixHex("#FFFFFF", primary, 0.38)
    : !dark && luminance(primary) > 0.45 ? (luminance(secondary) < 0.25 ? secondary : mixHex("#000000", primary, 0.5))
    : primary;
  const toward = dark ? "#FFFFFF" : "#000000";
  for (let step = 0; step < 4 && !surfaces.every(surface => colorDistance(border, surface) >= 38); step += 1) {
    border = mixHex(toward, border, 0.16);
  }
  return border;
}

function labelTone(primary: string, secondary: string, dark: boolean): LabelTone {
  const surfaces = dark ? labelSurfaces.dark : labelSurfaces.light;
  const inks = labelInks(primary, secondary, dark);
  const nearlyBlack = colorChroma(primary) < 18 && luminance(primary) < 0.06;
  let chosen: { fill: string; percent: number; ink: string } | undefined;
  if (!nearlyBlack) {
    for (const ink of inks) {
      chosen = pickTone(primary, ink, labelPercents(ink, dark), surfaces, dark ? 22 : 18);
      if (chosen) break;
    }
  }
  if (!chosen) {
    const accent = luminance(secondary) >= 0.18 && colorChroma(secondary) >= 20 ? secondary : "#FFFFFF";
    const wash = dark ? [20, 16, 26, 32] : [48, 42, 56, 36];
    for (const ink of inks) {
      chosen = pickTone(accent, ink, luminance(ink) < 0.2 ? [...wash].sort((a, b) => b - a) : wash, surfaces, 16);
      if (chosen) break;
    }
  }
  const tone = chosen ?? { fill: primary, percent: dark ? 58 : 68, ink: readableInk(dark ? "#202329" : "#FFFFFF") };
  return { ...tone, border: labelBorder(primary, secondary, tone, surfaces, dark) };
}

export function schoolLabelStyle(slug?: string): CSSProperties {
  const { primary, secondary } = schoolColors(slug);
  const light = labelTone(primary, secondary, false);
  const dark = labelTone(primary, secondary, true);
  const mix = (tone: LabelTone) => `color-mix(in srgb, ${tone.fill} ${tone.percent}%, transparent)`;
  return {
    "--school-label-bg": mix(light), "--school-label-ink": light.ink, "--school-label-border": light.border,
    "--school-label-bg-dark": mix(dark), "--school-label-ink-dark": dark.ink, "--school-label-border-dark": dark.border,
  } as CSSProperties;
}

export function schoolTheme(slug?: string): CSSProperties {
  const { primary, secondary, dark, banner, whiteBannerText, followInk: preferredFollowInk } = schoolColors(slug);
  const ink = dark ?? primary;
  const tint = contrast(secondary, ink) >= 4.5 ? secondary : "#FFFFFF";
  const pillInk = contrast(secondary, "#111111") >= 4.5 ? "#111111" : "#FFFFFF";
  const badgeInk = contrast(secondary, primary) >= 4.5 ? secondary :
    readableInk(primary);
  const bannerFill = banner ?? (whiteBannerText ? primary : ink);
  const bannerText = readableInk(bannerFill);
  const followFill = whiteBannerText ? "#111111" : contrast(secondary, bannerFill) < 2 ? bannerText : secondary;
  const suggestedFollowInk = whiteBannerText ? "#FFFFFF" : followFill === secondary ? preferredFollowInk ?? pillInk : bannerFill;
  const followInk = contrast(suggestedFollowInk, followFill) >= 4.5 ? suggestedFollowInk : readableInk(followFill);
  return {
    "--school-primary": primary, "--school-secondary": secondary, "--school-ink": ink,
    ...(slug ? { "--school-text-accent": `color-mix(in srgb, ${ink} var(--school-ink-weight), var(--school-ink-base))` } : {}),
    "--school-on-ink": readableInk(ink),
    "--school-tint": tint, "--school-pill-ink": pillInk, "--school-badge-ink": badgeInk,
    "--school-banner-fill": bannerFill, "--school-banner-text": bannerText, "--school-banner-muted": bannerText,
    "--school-banner-stripe": banner && banner !== primary ? primary : secondary,
    "--school-follow-fill": followFill, "--school-follow-ink": followInk,
  } as CSSProperties;
}

export function schoolBannerLogo(slug: string) {
  const path = `/images/schools/banner/${slug}.webp`;
  return existsSync(join(process.cwd(), "public", path)) ? path : schoolLogo(slug);
}

export function schoolLogo(slug: string) {
  return ["svg", "png", "webp"].map(ext => `/images/schools/${slug}.${ext}`)
    .find(path => existsSync(join(process.cwd(), "public", path)));
}

export function schoolXAvatar(slug: string) {
  return [`/images/x-avatars/${slug}.jpg`, `/images/school-x/${slug}.webp`]
    .find(path => existsSync(join(process.cwd(), "public", path)));
}
