BEGIN;

ALTER TABLE public.school_hub_games
  ADD COLUMN IF NOT EXISTS is_conference_game boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS result text GENERATED ALWAYS AS (
    CASE WHEN school_score > opponent_score THEN 'W'
         WHEN school_score < opponent_score THEN 'L'
         WHEN school_score = opponent_score THEN 'T' END
  ) STORED;

UPDATE public.school_hub_games SET is_conference_game = true
WHERE conference_game AND is_conference_game IS DISTINCT FROM true;

CREATE UNIQUE INDEX IF NOT EXISTS school_hub_games_external_unique
ON public.school_hub_games (school_slug, sport, external_id) WHERE external_id IS NOT NULL;

-- Keep the existing CMS checkbox compatible with the sync field.
CREATE OR REPLACE FUNCTION public.school_hub_game_conference_flag()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.is_conference_game := coalesce(NEW.is_conference_game, false) OR NEW.conference_game;
  ELSIF NEW.conference_game IS DISTINCT FROM OLD.conference_game
     AND NEW.is_conference_game IS NOT DISTINCT FROM OLD.is_conference_game THEN
    NEW.is_conference_game := NEW.conference_game;
  END IF;
  NEW.conference_game := coalesce(NEW.is_conference_game, false);
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER school_hub_game_conference_flag
BEFORE INSERT OR UPDATE ON public.school_hub_games
FOR EACH ROW EXECUTE FUNCTION public.school_hub_game_conference_flag();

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
  is_public boolean NOT NULL DEFAULT true
);
ALTER TABLE public.school_hub_rankings ALTER COLUMN is_public SET DEFAULT true;
ALTER TABLE public.school_hub_rankings ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS school_hub_rankings_poll_unique
ON public.school_hub_rankings (school_slug, sport, season, poll);

REVOKE ALL ON public.school_hub_rankings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.school_hub_rankings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.school_hub_rankings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.school_hub_rankings TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.school_hub_games TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'school_hub_rankings'
    AND policyname = 'school_hub_rankings_public_read') THEN
    CREATE POLICY school_hub_rankings_public_read ON public.school_hub_rankings
    FOR SELECT TO anon, authenticated USING (is_public);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'school_hub_rankings'
    AND policyname = 'school_hub_rankings_owner_admin') THEN
    CREATE POLICY school_hub_rankings_owner_admin ON public.school_hub_rankings
    FOR ALL TO authenticated USING (
      EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role::text IN ('owner', 'admin'))
    ) WITH CHECK (
      EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role::text IN ('owner', 'admin'))
    );
  END IF;
END $$;

-- Claim legacy rows under the same transaction lock as the event upsert.
CREATE OR REPLACE FUNCTION public.sync_school_hub_games(hub_slug text, hub_sport text, games jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  incoming public.school_hub_games;
  matched_id uuid;
  matches uuid[];
  inserted integer := 0;
  updated integer := 0;
  conflicts text[] := ARRAY[]::text[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(hub_slug || ':' || hub_sport, 0));
  FOR incoming IN SELECT * FROM jsonb_populate_recordset(NULL::public.school_hub_games, games)
  LOOP
    SELECT g.id INTO matched_id FROM public.school_hub_games g
    WHERE g.school_slug = hub_slug AND g.sport = hub_sport AND g.external_id = incoming.external_id;

    IF matched_id IS NULL THEN
      SELECT array_agg(g.id) INTO matches FROM public.school_hub_games g
      WHERE g.school_slug = hub_slug AND g.sport = hub_sport AND g.season = incoming.season
        AND g.external_id IS NULL
        AND (g.starts_at AT TIME ZONE 'America/Chicago')::date = (incoming.starts_at AT TIME ZONE 'America/Chicago')::date
        AND (lower(btrim(g.opponent)) = lower(btrim(incoming.opponent)) OR
          (incoming.opponent_slug IS NOT NULL AND g.opponent_slug = incoming.opponent_slug));
      IF cardinality(matches) > 1 THEN
        conflicts := array_append(conflicts, incoming.external_id);
        CONTINUE;
      END IF;
      matched_id := matches[1];
    END IF;

    IF matched_id IS NOT NULL THEN
      UPDATE public.school_hub_games g SET
        external_id = incoming.external_id, season = incoming.season, starts_at = incoming.starts_at,
        opponent = incoming.opponent, opponent_slug = coalesce(incoming.opponent_slug, g.opponent_slug),
        site = incoming.site, venue = coalesce(incoming.venue, g.venue), tv = coalesce(incoming.tv, g.tv),
        status = incoming.status, school_score = incoming.school_score, opponent_score = incoming.opponent_score,
        is_conference_game = coalesce(incoming.is_conference_game, g.is_conference_game)
      WHERE g.id = matched_id;
      updated := updated + 1;
    ELSE
      INSERT INTO public.school_hub_games (
        school_slug, sport, season, starts_at, opponent, opponent_slug, site, venue, tv,
        status, school_score, opponent_score, is_conference_game, external_id, is_public
      ) VALUES (
        hub_slug, hub_sport, incoming.season, incoming.starts_at, incoming.opponent, incoming.opponent_slug,
        incoming.site, incoming.venue, incoming.tv, incoming.status, incoming.school_score, incoming.opponent_score,
        coalesce(incoming.is_conference_game, false), incoming.external_id, true
      );
      inserted := inserted + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', inserted, 'updated', updated, 'conflicts', conflicts);
END $$;

REVOKE ALL ON FUNCTION public.sync_school_hub_games(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_school_hub_games(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
