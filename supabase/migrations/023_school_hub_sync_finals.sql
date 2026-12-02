BEGIN;

-- Keep final scores when an overlapping sync receives an incomplete ESPN response.
CREATE OR REPLACE FUNCTION public.sync_school_hub_games(hub_slug text, hub_sport text, games jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  incoming public.school_hub_games;
  previous public.school_hub_games;
  matched_id uuid;
  matches uuid[];
  inserted integer := 0;
  updated integer := 0;
  finals integer := 0;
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
      SELECT * INTO previous FROM public.school_hub_games WHERE id = matched_id FOR UPDATE;
      incoming.opponent_slug := coalesce(incoming.opponent_slug, previous.opponent_slug);
      incoming.venue := coalesce(incoming.venue, previous.venue);
      incoming.tv := coalesce(incoming.tv, previous.tv);
      incoming.is_conference_game := coalesce(incoming.is_conference_game, previous.is_conference_game);
      IF incoming.school_score IS NULL OR incoming.opponent_score IS NULL THEN
        incoming.school_score := previous.school_score;
        incoming.opponent_score := previous.opponent_score;
        IF previous.school_score IS NOT NULL AND previous.opponent_score IS NOT NULL THEN
          incoming.status := previous.status;
        END IF;
      END IF;
      IF ROW(incoming.external_id, incoming.season, incoming.starts_at, incoming.opponent, incoming.opponent_slug,
             incoming.site, incoming.venue, incoming.tv, incoming.status, incoming.school_score, incoming.opponent_score,
             incoming.is_conference_game)
        IS NOT DISTINCT FROM
         ROW(previous.external_id, previous.season, previous.starts_at, previous.opponent, previous.opponent_slug,
             previous.site, previous.venue, previous.tv, previous.status, previous.school_score, previous.opponent_score,
             previous.is_conference_game) THEN
        CONTINUE;
      END IF;

      UPDATE public.school_hub_games SET
        external_id = incoming.external_id, season = incoming.season, starts_at = incoming.starts_at,
        opponent = incoming.opponent, opponent_slug = incoming.opponent_slug, site = incoming.site,
        venue = incoming.venue, tv = incoming.tv, status = incoming.status, school_score = incoming.school_score,
        opponent_score = incoming.opponent_score, is_conference_game = incoming.is_conference_game
      WHERE id = matched_id;
      updated := updated + 1;
      IF incoming.school_score IS NOT NULL AND incoming.opponent_score IS NOT NULL
        AND ROW(incoming.school_score, incoming.opponent_score, incoming.status)
          IS DISTINCT FROM ROW(previous.school_score, previous.opponent_score, previous.status) THEN
        finals := finals + 1;
      END IF;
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
      IF incoming.school_score IS NOT NULL AND incoming.opponent_score IS NOT NULL THEN
        finals := finals + 1;
      END IF;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', inserted, 'updated', updated, 'conflicts', conflicts, 'finals', finals);
END $$;

REVOKE ALL ON FUNCTION public.sync_school_hub_games(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_school_hub_games(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
