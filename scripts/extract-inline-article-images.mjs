#!/usr/bin/env node
// Dry-run only. A later, separately approved change would upload each image
// to article-images and replace its data URI with the public URL.
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { parseFragment } from "parse5";

nextEnv.loadEnvConfig(process.cwd(), false);
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
if (!url || !key) throw new Error("The public Supabase URL and publishable key are required.");

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const pageSize = 100;
const dataImage = /^data:image\/[^;,\s]+(?:;[^;,]+)*;base64,([a-z0-9+/=\s]+)$/i;

function inlineImageBytes(node) {
  if (node.tagName === "img") {
    const src = node.attrs.find(attr => attr.name === "src")?.value.trim();
    const payload = src?.match(dataImage)?.[1];
    if (payload) return [Buffer.from(payload, "base64").length];
  }
  return (node.childNodes ?? []).flatMap(inlineImageBytes);
}

for (let offset = 0; ; offset += pageSize) {
  const { data, error } = await db.from("articles")
    .select("slug,body,body_html")
    .eq("status", "published")
    .order("id")
    .range(offset, offset + pageSize - 1);
  if (error) throw new Error(error.message);

  for (const article of data) {
    const body = (typeof article.body === "object" ? article.body?.html : article.body) || article.body_html || "";
    const bytes = inlineImageBytes(parseFragment(body));
    if (bytes.length) {
      console.log(JSON.stringify({
        slug: article.slug, count: bytes.length, decodedBytes: bytes.reduce((sum, size) => sum + size, 0),
      }));
    }
  }
  if (data.length < pageSize) break;
}
