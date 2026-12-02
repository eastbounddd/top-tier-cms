BEGIN;

ALTER TABLE public.school_hub_board_entries
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS headshot_url text;

CREATE UNIQUE INDEX IF NOT EXISTS school_hub_board_entries_external_unique
ON public.school_hub_board_entries (school_slug, board, class_year, external_id) WHERE external_id IS NOT NULL;

-- Separate the new portal status into its own check while preserving rows.
ALTER TABLE public.school_hub_board_entries DROP CONSTRAINT IF EXISTS school_hub_board_entries_check;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.school_hub_board_entries'::regclass
    AND conname = 'school_hub_board_entries_status_check') THEN
    ALTER TABLE public.school_hub_board_entries ADD CONSTRAINT school_hub_board_entries_status_check CHECK (
      (board = 'recruiting' AND status IN ('Verbal', 'Signed')) OR
      (board = 'portal' AND status IN ('Expected', 'Entered', 'Committed', 'Withdrawn')) OR
      (board = 'transfers' AND status IN ('In', 'Out'))
    );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.school_hub_board_entries TO service_role;

CREATE OR REPLACE FUNCTION public.sync_school_hub_boards(
  hub_slug text, cycle integer, snapshot_at timestamptz, snapshot jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  incoming record;
  target_id uuid;
  candidates uuid[];
  inserted_count integer;
  updated_count integer;
  hidden_count integer;
  totals jsonb := '{}'::jsonb;
  board_key text;
BEGIN
  IF snapshot_at IS NULL OR cycle IS NULL OR jsonb_typeof(snapshot) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Board sync requires a complete snapshot';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('on3:' || hub_slug || ':' || cycle, 0));
  FOREACH board_key IN ARRAY ARRAY['recruiting', 'portal', 'transfers'] LOOP
    IF jsonb_typeof(snapshot->board_key) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Missing board snapshot: %', board_key;
    END IF;
    inserted_count := 0;
    updated_count := 0;
    hidden_count := 0;
    FOR incoming IN SELECT * FROM jsonb_to_recordset(snapshot->board_key) AS x(
      external_id text, player_name text, position text, status text, stars integer,
      detail text, announced_on date, headshot_url text, source_url text
    ) LOOP
      IF nullif(btrim(incoming.external_id), '') IS NULL OR incoming.source_url IS NULL
         OR incoming.source_url NOT LIKE 'https://www.on3.com/college/%' THEN
        RAISE EXCEPTION 'Missing or invalid On3 identity for %', board_key;
      END IF;
      SELECT entry.id INTO target_id FROM public.school_hub_board_entries entry
      WHERE entry.school_slug = hub_slug AND entry.board = board_key AND entry.class_year = cycle
        AND entry.external_id = incoming.external_id;
      IF target_id IS NULL THEN
        SELECT array_agg(entry.id) INTO candidates FROM public.school_hub_board_entries entry
        WHERE entry.school_slug = hub_slug AND entry.board = board_key AND entry.class_year = cycle
          AND entry.external_id IS NULL AND lower(btrim(entry.player_name)) = lower(btrim(incoming.player_name))
          AND (board_key <> 'transfers' OR entry.status = incoming.status);
        IF cardinality(candidates) > 1 THEN
          RAISE EXCEPTION 'Ambiguous CMS match for % on %', incoming.external_id, board_key;
        END IF;
        target_id := candidates[1];
      END IF;

      IF target_id IS NULL THEN
        INSERT INTO public.school_hub_board_entries (
          school_slug, board, class_year, external_id, player_name, position, status, stars,
          detail, announced_on, headshot_url, source_url, last_seen_at, is_public
        ) VALUES (
          hub_slug, board_key, cycle, incoming.external_id, incoming.player_name, incoming.position,
          incoming.status, incoming.stars, incoming.detail, incoming.announced_on,
          incoming.headshot_url, incoming.source_url, snapshot_at, true
        );
        inserted_count := inserted_count + 1;
      ELSE
        UPDATE public.school_hub_board_entries entry SET
          external_id = incoming.external_id, player_name = incoming.player_name,
          position = coalesce(incoming.position, entry.position), status = incoming.status,
          stars = coalesce(incoming.stars, entry.stars), detail = coalesce(incoming.detail, entry.detail),
          announced_on = incoming.announced_on, headshot_url = coalesce(incoming.headshot_url, entry.headshot_url),
          source_url = incoming.source_url, last_seen_at = snapshot_at,
          is_public = CASE WHEN entry.source_url LIKE 'https://www.on3.com/college/%'
            AND board_key = 'recruiting' THEN true ELSE entry.is_public END
        WHERE entry.id = target_id AND (entry.last_seen_at IS NULL OR entry.last_seen_at <= snapshot_at);
        IF FOUND THEN updated_count := updated_count + 1; END IF;
      END IF;
    END LOOP;
    IF board_key = 'recruiting' THEN
      UPDATE public.school_hub_board_entries entry SET is_public = false
      WHERE entry.school_slug = hub_slug AND entry.board = board_key AND entry.class_year = cycle
        AND entry.is_public AND entry.external_id IS NOT NULL
        AND entry.source_url LIKE 'https://www.on3.com/college/%'
        AND (entry.last_seen_at IS NULL OR entry.last_seen_at < snapshot_at)
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(snapshot->board_key) item
          WHERE item->>'external_id' = entry.external_id
        );
      GET DIAGNOSTICS hidden_count = ROW_COUNT;
    END IF;
    totals := totals || jsonb_build_object(board_key,
      jsonb_build_object('inserted', inserted_count, 'updated', updated_count, 'hidden', hidden_count));
  END LOOP;
  RETURN totals;
END $$;

REVOKE ALL ON FUNCTION public.sync_school_hub_boards(text, integer, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_school_hub_boards(text, integer, timestamptz, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
