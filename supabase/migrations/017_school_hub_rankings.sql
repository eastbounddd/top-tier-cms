BEGIN;

-- school_hub_games.conference_game already marks conference games.
CREATE TABLE IF NOT EXISTS public.school_hub_rankings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_slug text NOT NULL,
  sport text NOT NULL CHECK (sport IN ('football', 'basketball')),
  season integer NOT NULL CHECK (season BETWEEN 1900 AND 2200),
  poll text NOT NULL CHECK (btrim(poll) <> ''),
  national_rank integer CHECK (national_rank > 0),
  conference_rank integer CHECK (conference_rank > 0),
  conference_name text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_public boolean NOT NULL DEFAULT false
);

ALTER TABLE public.school_hub_rankings ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS school_hub_rankings_public_lookup
ON public.school_hub_rankings (school_slug, sport, season, updated_at DESC) WHERE is_public;

REVOKE ALL ON public.school_hub_rankings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.school_hub_rankings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.school_hub_rankings TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'school_hub_rankings' AND policyname = 'school_hub_rankings_public_read'
  ) THEN
    CREATE POLICY school_hub_rankings_public_read ON public.school_hub_rankings
    FOR SELECT TO anon, authenticated USING (is_public);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'school_hub_rankings' AND policyname = 'school_hub_rankings_owner_admin'
  ) THEN
    CREATE POLICY school_hub_rankings_owner_admin ON public.school_hub_rankings
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role::text IN ('owner', 'admin')))
    WITH CHECK (EXISTS (SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role::text IN ('owner', 'admin')));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
