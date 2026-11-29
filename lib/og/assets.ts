import { readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import sharp from "sharp";
import { canonicalSite } from "@/lib/pageMetadata";
import { schoolLogo } from "@/lib/schoolColors";
import { schoolEspnLogo, type School } from "@/lib/schools";

const dataUri = (bytes: Buffer, type: string) => `data:${type};base64,${bytes.toString("base64")}`;
const fontsDir = join(process.cwd(), "app", "fonts");

function fontMetrics(font: Buffer) {
  const tables = new Map<string, number>();
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const offset = 12 + i * 16;
    tables.set(font.toString("ascii", offset, offset + 4), font.readUInt32BE(offset + 8));
  }
  const units = font.readUInt16BE(tables.get("head")! + 18);
  const metrics = font.readUInt16BE(tables.get("hhea")! + 34);
  const hmtx = tables.get("hmtx")!;
  const cmap = tables.get("cmap")!;
  let mapping = 0;
  for (let i = 0; i < font.readUInt16BE(cmap + 2); i++) {
    const at = cmap + font.readUInt32BE(cmap + 8 + i * 8);
    if (font.readUInt16BE(at) === 4) { mapping = at; break; }
  }
  if (!mapping) throw new Error("Barlow font is missing its Unicode mapping");
  const count = font.readUInt16BE(mapping + 6) / 2;
  const ends = mapping + 14, starts = ends + count * 2 + 2;
  const deltas = starts + count * 2, offsets = deltas + count * 2;
  const widths = new Map<string, number>();
  return (text: string) => Array.from(text).reduce((sum, char) => {
    if (widths.has(char)) return sum + widths.get(char)!;
    const code = char.codePointAt(0)!;
    let glyph = 0;
    for (let i = 0; i < count; i++) {
      if (code > font.readUInt16BE(ends + 2 * i)) continue;
      if (code < font.readUInt16BE(starts + 2 * i)) break;
      const delta = font.readInt16BE(deltas + 2 * i);
      const location = offsets + 2 * i;
      const range = font.readUInt16BE(location);
      const index = range ? font.readUInt16BE(location + range + 2 * (code - font.readUInt16BE(starts + 2 * i))) : code;
      if (index) glyph = (index + delta) & 0xffff;
      break;
    }
    const advance = glyph ? font.readUInt16BE(hmtx + 4 * Math.min(glyph, metrics - 1)) / units : 1;
    widths.set(char, advance);
    return sum + advance;
  }, 0);
}

let sharedAssets: ReturnType<typeof loadAssets> | undefined;
async function loadAssets() {
  const [barlow, inter, logo] = await Promise.all([
    readFile(join(fontsDir, "BarlowCondensed-Black.ttf")),
    readFile(join(fontsDir, "Inter-OG.ttf")),
    readFile(join(process.cwd(), "public", "images", "top-tier-logo-og.png")),
  ]);
  const [headline, ui] = await Promise.all([barlow, inter].map(async buffer =>
    (await fetch(dataUri(buffer, "font/ttf"))).arrayBuffer()));
  return {
    fonts: [{ name: "Barlow", data: headline }, { name: "Inter", data: ui }],
    logo: dataUri(logo, "image/png"),
    measure: fontMetrics(barlow),
  };
}
export const ogAssets = () => sharedAssets ??= loadAssets();

export async function ogSchoolLogo(school: School) {
  const local = await ogImage(schoolLogo(school.slug), 212, 212, true);
  return local ?? ogImage(schoolEspnLogo(school), 212, 212, true);
}

export async function ogImage(source: string | null | undefined, width: number, height: number, transparent = false) {
  if (!source) return undefined;
  try {
    const url = new URL(source, canonicalSite);
    let bytes: Buffer;
    if (url.origin === canonicalSite) {
      const publicDir = resolve("public");
      const filename = resolve(publicDir, "." + decodeURIComponent(url.pathname));
      if (!filename.startsWith(publicDir + sep)) return undefined;
      bytes = await readFile(filename);
    } else {
      if (url.protocol !== "https:") return undefined;
      const response = await fetch(url, { next: { revalidate: 600 }, signal: AbortSignal.timeout(4000) });
      if (!response.ok || Number(response.headers.get("content-length")) > 15_000_000) return undefined;
      bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 15_000_000) return undefined;
    }
    const image = sharp(bytes, { limitInputPixels: 40_000_000 }).autoOrient()
      .resize(width, height, { fit: transparent ? "contain" : "cover", background: "#00000000" });
    return transparent ? dataUri(await image.png().toBuffer(), "image/png") :
      dataUri(await image.jpeg({ quality: 88 }).toBuffer(), "image/jpeg");
  } catch {
    return undefined;
  }
}
