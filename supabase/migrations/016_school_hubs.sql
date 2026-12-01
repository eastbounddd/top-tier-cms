BEGIN;

CREATE TABLE IF NOT EXISTS public.school_hub_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_slug text NOT NULL,
  sport text NOT NULL CHECK (sport IN ('football', 'basketball')),
  season integer NOT NULL CHECK (season BETWEEN 1900 AND 2200),
  starts_at timestamptz NOT NULL,
  opponent text NOT NULL CHECK (btrim(opponent) <> ''),
  opponent_slug text,
  opponent_rank integer CHECK (opponent_rank > 0),
  opponent_record text,
  site text NOT NULL CHECK (site IN ('home', 'away', 'neutral')),
  venue text,
  tv text,
  conference_game boolean NOT NULL DEFAULT false,
  school_score integer CHECK (school_score >= 0),
  opponent_score integer CHECK (opponent_score >= 0),
  is_public boolean NOT NULL DEFAULT false,
  CHECK ((school_score IS NULL) = (opponent_score IS NULL))
);
CREATE INDEX IF NOT EXISTS school_hub_games_school_date ON public.school_hub_games (school_slug, starts_at);

CREATE TABLE IF NOT EXISTS public.school_hub_coaches (
  school_slug text NOT NULL,
  role text NOT NULL CHECK (role IN ('head', 'offense', 'defense')),
  name text NOT NULL CHECK (btrim(name) <> ''),
  photo_url text,
  x_handle text CHECK (x_handle ~ '^[A-Za-z0-9_]{1,15}$'),
  is_public boolean NOT NULL DEFAULT false,
  PRIMARY KEY (school_slug, role)
);

CREATE TABLE IF NOT EXISTS public.school_hub_links (
  school_slug text NOT NULL,
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 3),
  source text NOT NULL CHECK (source IN ('Rivals', '247Sports', 'On3')),
  headline text NOT NULL CHECK (btrim(headline) <> ''),
  url text NOT NULL CHECK (url ~ '^https?://'),
  writer_take text,
  is_public boolean NOT NULL DEFAULT false,
  PRIMARY KEY (school_slug, slot)
);

CREATE TABLE IF NOT EXISTS public.school_hub_board_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_slug text NOT NULL,
  board text NOT NULL CHECK (board IN ('recruiting', 'portal', 'transfers')),
  class_year integer NOT NULL CHECK (class_year BETWEEN 1900 AND 2200),
  announced_on date NOT NULL,
  player_name text NOT NULL CHECK (btrim(player_name) <> ''),
  position text,
  status text NOT NULL CHECK (
    (board = 'recruiting' AND status IN ('Verbal', 'Signed')) OR
    (board = 'portal' AND status IN ('Entered', 'Committed', 'Withdrawn')) OR
    (board = 'transfers' AND status IN ('In', 'Out'))
  ),
  stars integer CHECK (stars BETWEEN 1 AND 5),
  detail text,
  is_public boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS school_hub_board_school_date ON public.school_hub_board_entries (school_slug, announced_on DESC);

-- Enable RLS before the transaction commits and these tables become visible.
ALTER TABLE public.school_hub_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_hub_coaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_hub_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_hub_board_entries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tab text;
  owner_check text := $check$EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND role::text IN ('owner','admin')
  )$check$;
BEGIN
  FOREACH tab IN ARRAY ARRAY['school_hub_games','school_hub_coaches','school_hub_links','school_hub_board_entries'] LOOP
    -- If the earlier SQL was applied, preserve visibility of its existing rows.
    -- New entries are private by default. Neither ALTER deletes data.
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true', tab);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN is_public SET DEFAULT false', tab);
    -- Reset default grants, including TRUNCATE. DELETE below grants a
    -- permission checked by RLS. This migration executes no row deletes.
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', tab);
    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', tab);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', tab);
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tab AND policyname = 'school_hub_public_read') THEN
      EXECUTE format('ALTER POLICY school_hub_public_read ON public.%I TO anon, authenticated USING (is_public)', tab);
    ELSE
      EXECUTE format('CREATE POLICY school_hub_public_read ON public.%I FOR SELECT TO anon, authenticated USING (is_public)', tab);
    END IF;
    -- Keep the policy name so an earlier editor-write policy is restricted in place.
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tab AND policyname = 'school_hub_editor_write') THEN
      EXECUTE format('ALTER POLICY school_hub_editor_write ON public.%I TO authenticated USING (%s) WITH CHECK (%s)', tab, owner_check, owner_check);
    ELSE
      EXECUTE format('CREATE POLICY school_hub_editor_write ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)', tab, owner_check, owner_check);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.school_hub_content(hub_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'games', COALESCE((SELECT jsonb_agg(to_jsonb(g) - 'is_public' - 'school_slug' ORDER BY g.starts_at, g.id) FROM public.school_hub_games g WHERE g.school_slug = hub_slug AND g.is_public), '[]'::jsonb),
    'coaches', COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'is_public' - 'school_slug') FROM public.school_hub_coaches c WHERE c.school_slug = hub_slug AND c.is_public), '[]'::jsonb),
    'links', COALESCE((SELECT jsonb_agg(to_jsonb(l) - 'is_public' - 'school_slug' ORDER BY l.slot) FROM public.school_hub_links l WHERE l.school_slug = hub_slug AND l.is_public), '[]'::jsonb),
    'entries', COALESCE((SELECT jsonb_agg(to_jsonb(e) - 'is_public' - 'school_slug' ORDER BY e.announced_on DESC, e.id) FROM public.school_hub_board_entries e WHERE e.school_slug = hub_slug AND e.is_public), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.school_hub_content(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.school_hub_content(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
