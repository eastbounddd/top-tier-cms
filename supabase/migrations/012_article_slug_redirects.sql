BEGIN;

CREATE TABLE IF NOT EXISTS public.article_slug_redirects (
  old_slug text PRIMARY KEY,
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE
);

ALTER TABLE public.article_slug_redirects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_slug_redirects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.article_slug_redirects TO anon, authenticated;

DROP POLICY IF EXISTS "Read redirects for public articles" ON public.article_slug_redirects;
CREATE POLICY "Read redirects for public articles" ON public.article_slug_redirects
FOR SELECT TO anon, authenticated USING (
  EXISTS (
    SELECT 1 FROM public.articles a WHERE a.id = article_id
      AND (a.status::text = 'published' OR (a.status::text = 'scheduled' AND a.published_at <= now()))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS articles_slug_redirect_unique ON public.articles (slug);

CREATE OR REPLACE FUNCTION public.record_article_slug_redirect()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug IS NOT DISTINCT FROM OLD.slug THEN
    RETURN NEW;
  END IF;
  IF NEW.slug IS NULL OR char_length(btrim(NEW.slug)) < 3 THEN
    RAISE EXCEPTION 'Article slugs must be at least 3 characters long' USING ERRCODE = '23514';
  END IF;

  -- Serialize slug claims across the article and redirect tables.
  PERFORM pg_catalog.pg_advisory_xact_lock(12028, 1);
  IF EXISTS (SELECT 1 FROM public.article_slug_redirects WHERE old_slug = NEW.slug) THEN
    RAISE EXCEPTION 'This slug is reserved by an article redirect' USING ERRCODE = '23505';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL THEN
    INSERT INTO public.article_slug_redirects (old_slug, article_id) VALUES (OLD.slug, OLD.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS record_article_slug_redirect ON public.articles;
CREATE TRIGGER record_article_slug_redirect
BEFORE INSERT OR UPDATE OF slug ON public.articles
FOR EACH ROW EXECUTE FUNCTION public.record_article_slug_redirect();

UPDATE public.articles a SET slug = rename.new_slug
FROM (VALUES
  ('815f5183-fb54-481f-9790-9d59eb0cb8f8'::uuid, 'k', 'killyan-toure-injured-what-comes-next-for-the-2026-season'),
  ('61ad7a30-a449-4cc7-88c6-61a6fdfc6a9d', 'i', 'sunday-shakedown-iowa-state-tramples-bowling-green-55-7'),
  ('33ece53c-8ab0-4f77-85fd-cd6f00219ddc', 't', 'sunday-shakedown-iowa-state-difference-between-3-9-and-8-4'),
  ('c5848e69-c5de-408d-baf6-dcc076f107a6', 'd', 'danny-kanell-slander-baylor-auburn-and-smu-florida-state-recap'),
  ('ab3cda0b-ce95-4894-8cc4-37793079999f', 'c', 'clemson-routs-furman-5-1-in-season-opener'),
  ('69135bd8-5e24-4b0f-84c2-b45b42f33967', 's', 'state-of-the-tigers-2026-27'),
  ('cb88424f-a62c-4187-af6d-9f1d33e8b139', 'iron-bowl-halftime-auburn-leads-alabama-21-20', 'auburn-shocks-alabama-30-23-iron-bowl')
) AS rename(id, old_slug, new_slug)
WHERE a.id = rename.id AND a.slug = rename.old_slug;

UPDATE public.articles
SET body = jsonb_set(body::jsonb, '{author_name}', to_jsonb('Kary Heath'::text))
WHERE lower(btrim(body->>'author_name')) = 'kary haeth';

UPDATE public.writer_profiles
SET name = 'Kary Heath'
WHERE lower(btrim(name)) = 'kary haeth';

NOTIFY pgrst, 'reload schema';
COMMIT;
