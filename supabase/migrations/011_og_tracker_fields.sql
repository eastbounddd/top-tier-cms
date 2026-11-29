BEGIN;

ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS og_tracker_type text
    CHECK (og_tracker_type IN ('playoff', 'bowl', 'coaching')),
  ADD COLUMN IF NOT EXISTS og_tracker_count integer CHECK (og_tracker_count >= 0),
  ADD COLUMN IF NOT EXISTS og_team_ids integer[];

NOTIFY pgrst, 'reload schema';
COMMIT;
