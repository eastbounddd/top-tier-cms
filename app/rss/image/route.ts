import sharp from "sharp";
import { feedImageHeight, feedImageSource, feedImageWidth } from "@/lib/feedImage";

export const runtime = "nodejs";
export const revalidate = 86400;

const limit = 15 * 1024 * 1024;

export async function GET(request: Request) {
  const source = feedImageSource(new URL(request.url).searchParams.get("url") || "");
  if (!source) return new Response("Not found", { status: 404 });
  try {
    const upstream = await fetch(source, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const length = Number(upstream.headers.get("content-length"));
    if (!upstream.ok || upstream.status === 206 || (Number.isFinite(length) && length > limit)) {
      await upstream.body?.cancel();
      return new Response("Not found", { status: 404 });
    }
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (!bytes.length || bytes.length > limit) return new Response("Not found", { status: 404 });
    const jpeg = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(feedImageWidth, feedImageHeight, { fit: "cover", position: "centre" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return new Response(new Uint8Array(jpeg), { headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
