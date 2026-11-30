import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { canonicalWriterSlug, writerPath } from "@/lib/writerPaths";
import { articlePath } from "@/lib/articlePaths";
import { publicArticles } from "@/lib/articleWorkflow";

const publicDb = () => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

async function legacyWriterPath(slug: string) {
  if (!slug) return "/writers";
  const { data, error } = await publicDb().from("writer_profiles")
    .select("id,slug,name,x_handle").abortSignal(AbortSignal.timeout(3000));
  if (error) throw new Error(error.message);
  const current = data.filter(writer => canonicalWriterSlug(writer.slug) === writer.slug);
  const requested = canonicalWriterSlug(slug);
  const base = requested.replace(/-[0-9a-f]{8}$/i, "");
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const exact = current.find(writer => writer.slug === requested || writer.id === requested);
  const matches = current.filter(writer => [writer.slug, writer.name, writer.x_handle].some(
    value => value && normalize(value) === normalize(base),
  ));
  const writer = exact || (matches.length === 1 ? matches[0] : undefined);
  return writer ? writerPath(writer.slug) : "/writers";
}

export async function middleware(request: NextRequest) {
  const article = request.nextUrl.pathname.match(/^\/articles\/([^/]+)(\/opengraph-image)?$/);
  if (article) {
    const [, encoded, suffix = ""] = article;
    const slug = decodeURIComponent(encoded);
    const { data, error } = await publicDb().from("article_slug_redirects")
      .select("article:articles!inner(slug)").eq("old_slug", slug)
      .or(publicArticles(), { referencedTable: "article" })
      .abortSignal(AbortSignal.timeout(2500)).maybeSingle<{ article: { slug: string } }>();
    if (error && !["PGRST205", "42P01"].includes(error.code)) console.error("Article redirect lookup:", error.message);
    const path = data?.article.slug ? articlePath(data.article.slug) : slug === "n" ? articlePath("n") : null;
    if (!path) return NextResponse.next();
    const destination = request.nextUrl.clone();
    destination.pathname = path + suffix;
    return NextResponse.redirect(destination, 301);
  }
  const legacyWriter = request.nextUrl.pathname.match(/^\/(author|writers)(?:\/([^/]+))?$/);
  if (legacyWriter) {
    const [, section, encoded = ""] = legacyWriter;
    const slug = decodeURIComponent(encoded);
    const canonical = canonicalWriterSlug(slug);
    if (section === "author" || canonical !== slug) {
      const destination = request.nextUrl.clone();
      if (section === "author") {
        destination.pathname = await legacyWriterPath(slug);
      } else {
        const { data, error } = await publicDb().from("writer_profiles").select("slug")
          .eq("slug", canonical).abortSignal(AbortSignal.timeout(3000)).maybeSingle();
        if (error || !data) {
          destination.pathname = "/writers";
          const response = NextResponse.redirect(destination, 307);
          response.headers.set("Cache-Control", "no-store");
          return response;
        }
        destination.pathname = writerPath(data.slug);
      }
      return NextResponse.redirect(destination, 301);
    }
    return NextResponse.next();
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        }
      }
    }
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (request.nextUrl.pathname.startsWith("/dashboard") && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/articles/:slug", "/articles/:slug/opengraph-image", "/author/:slug?", "/writers/:slug"]
};
