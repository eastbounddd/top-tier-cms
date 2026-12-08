// Public IndexNow ownership key. The file at /<key>.txt must contain this
// value. INDEXNOW_KEY overrides it; an override has to be deployed so the
// root URL rewrite matches the key IndexNow will fetch.
export const defaultIndexNowKey = "48a31184c6ef7014890affefcca8a0ad";

const keyPattern = /^[A-Za-z0-9-]{8,128}$/;

export function indexNowKey() {
  const configured = process.env.INDEXNOW_KEY?.trim();
  if (configured) return keyPattern.test(configured) ? configured : null;
  return keyPattern.test(defaultIndexNowKey) ? defaultIndexNowKey : null;
}

export function indexNowKeyRewrite() {
  const key = indexNowKey();
  if (!key) return null;
  return { source: `/${key}.txt`, destination: "/api/indexnow-key" };
}

export function indexNowKeyFileResponse(expectedKey?: string) {
  const key = indexNowKey();
  if (!key || (expectedKey && key !== expectedKey)) {
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(key, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
