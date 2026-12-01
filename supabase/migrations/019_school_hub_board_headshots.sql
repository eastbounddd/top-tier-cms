BEGIN;

ALTER TABLE public.school_hub_board_entries
  ADD COLUMN IF NOT EXISTS headshot_url text;

NOTIFY pgrst, 'reload schema';
COMMIT;
