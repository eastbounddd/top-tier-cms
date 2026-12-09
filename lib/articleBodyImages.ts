import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { getImageProps } from "next/image";
import sharp from "sharp";

const sizes = "(max-width: 820px) calc(100vw - 32px), 700px";
const imageTags = /<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
const attributePattern = /\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function webpHeaderDimensions(bytes: Buffer) {
  if (bytes.length < 30 || bytes.toString("ascii", 8, 12) !== "WEBP") return;
  const format = bytes.toString("ascii", 12, 16);
  if (format === "VP8X") return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  if (format === "VP8 " && bytes.readUIntBE(23, 3) === 0x9d012a) {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (format === "VP8L" && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
}

async function imageDimensions(src: string) {
  try {
    let bytes: Buffer;
    if (src.startsWith("data:")) {
      bytes = Buffer.from(src.slice(src.indexOf(",") + 1, src.indexOf(",") + 174765), "base64");
    } else if (src.startsWith("/")) {
      const directory = resolve("public");
      const filename = resolve(directory, "." + decodeURIComponent(new URL(src, "https://local.invalid").pathname));
      if (!filename.startsWith(directory + sep)) return;
      bytes = await readFile(filename);
    } else {
      // Image headers normally fit in this range. Avoid fetching full originals during SSR.
      const response = await fetch(src, {
        headers: { Range: "bytes=0-131071" },
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(2000),
      });
      const length = Number(response.headers.get("content-length"));
      if (!response.ok || (response.status !== 206 && (!length || length > 131072))) {
        await response.body?.cancel();
        return;
      }
      bytes = Buffer.from(await response.arrayBuffer());
    }
    const metadata = await sharp(bytes).metadata().catch(() => undefined);
    return metadata?.autoOrient ?? webpHeaderDimensions(bytes);
  } catch {
    return undefined;
  }
}

export async function optimizeArticleBodyImages(html: string) {
  const tags = [...html.matchAll(imageTags)].filter(([tag]) => /^<img\b/i.test(tag));
  const dimensions = new Map<string, ReturnType<typeof imageDimensions>>();
  const replacements = await Promise.all(tags.map(async ([tag], index) => {
    const attributes = [...tag.matchAll(attributePattern)];
    const values = new Map(attributes.map(([, name, double, single, plain]) => [name.toLowerCase(), double ?? single ?? plain ?? ""]));
    const source = values.get("src")?.replace(/&amp;|&#38;|&#x26;/gi, "&");
    let src = source;
    if (!src) return tag;
    if (/^https:\/\/www\.toptierstate\.net\//i.test(src)) src = src.replace(/^https:\/\/www\.toptierstate\.net/i, "");
    const optimizable = /^\/(?!\/)|^https:\/\/(?:(?:[a-z0-9-]+\.)+supabase\.co\/|encrypted-tbn0\.gstatic\.com\/images(?:\?|$)|images\.openai\.com\/static-rsc-4\/)/i.test(src);
    const embedded = /^data:image\/(?:jpeg|png|webp);base64,/i.test(src);
    let width = Number(values.get("width"));
    let height = Number(values.get("height"));
    if ((optimizable || embedded) && !(width > 0 && height > 0)) {
      if (!dimensions.has(src)) dimensions.set(src, imageDimensions(src));
      const measured = await dimensions.get(src);
      width = measured?.width || 1600;
      height = measured?.height || 900;
    }
    const loading = index === 0 && optimizable ? "eager" : "lazy";
    const replaced = new Set(["loading", "fetchpriority", "decoding"]);
    const output = { loading, decoding: "async" } as Record<string, string | number>;
    if (width > 0 && height > 0) {
      Object.assign(output, { width, height });
      replaced.add("width");
      replaced.add("height");
    }
    if (optimizable) {
      const { props } = getImageProps({ src, alt: "", width, height, sizes, loading });
      output.src = props.src;
      if (props.srcSet) Object.assign(output, { srcset: props.srcSet, sizes });
      for (const attribute of ["src", "srcset", "sizes"]) replaced.add(attribute);
    }
    const preserved = attributes.filter(([, name]) => !replaced.has(name.toLowerCase())).map(([attribute]) => attribute).join("");
    const generated = Object.entries(output).map(([name, value]) => ' ' + name + '="' + escapeAttribute(String(value)) + '"').join("");
    return "<img" + preserved + generated + ">";
  }));
  let index = 0;
  return html.replace(imageTags, tag => /^<img\b/i.test(tag) ? replacements[index++] : tag);
}
