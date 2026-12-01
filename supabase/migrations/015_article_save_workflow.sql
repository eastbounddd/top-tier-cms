BEGIN;

CREATE TABLE IF NOT EXISTS public.writer_account_profiles (
  account_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  writer_profile_id uuid NOT NULL UNIQUE REFERENCES public.writer_profiles(id) ON DELETE CASCADE
);

ALTER TABLE public.writer_account_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.writer_account_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.writer_account_profiles TO authenticated;
DROP POLICY IF EXISTS "Read own writer assignment" ON public.writer_account_profiles;
CREATE POLICY "Read own writer assignment" ON public.writer_account_profiles
FOR SELECT TO authenticated USING (account_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.enforce_article_workflow()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  account_role text;
BEGIN
  IF current_user = 'authenticated' THEN
    SELECT p.role::text INTO account_role
    FROM public.profiles p WHERE p.id = auth.uid();

    IF account_role IS NULL OR account_role NOT IN ('owner', 'editor', 'admin') THEN
      IF TG_OP = 'DELETE' THEN
        IF OLD.status::text IN ('published', 'scheduled') THEN
          RAISE EXCEPTION 'Only editors can delete published or scheduled stories' USING ERRCODE = '42501';
        END IF;
        RETURN OLD;
      END IF;

      IF NEW.author_id IS DISTINCT FROM auth.uid()
         OR (TG_OP = 'UPDATE' AND OLD.author_id IS DISTINCT FROM auth.uid()) THEN
        RAISE EXCEPTION 'Writers can only save their own articles' USING ERRCODE = '42501';
      END IF;

      IF NEW.writer_profile_id IS NOT NULL
         AND (TG_OP = 'INSERT' OR NEW.writer_profile_id IS DISTINCT FROM OLD.writer_profile_id)
         AND NOT EXISTS (
           SELECT 1 FROM public.writer_account_profiles w
           WHERE w.account_id = auth.uid() AND w.writer_profile_id = NEW.writer_profile_id
         ) THEN
        RAISE EXCEPTION 'Writers can only assign their own writer profile' USING ERRCODE = '42501';
      END IF;

      IF NEW.status::text = 'published' THEN
        IF account_role IS DISTINCT FROM 'writer' THEN
          RAISE EXCEPTION 'Only writers and editors can publish articles' USING ERRCODE = '42501';
        END IF;
        -- PostgreSQL sets the timestamp for immediate publication. The app
        -- server's clock can be ahead of the database transaction clock.
        IF TG_OP = 'UPDATE' AND OLD.status::text = 'published' THEN
          NEW.published_at := COALESCE(OLD.published_at, statement_timestamp());
        ELSE
          NEW.published_at := statement_timestamp();
        END IF;
      ELSIF NEW.status::text NOT IN ('draft', 'ready_for_review', 'pending_review') THEN
        RAISE EXCEPTION 'Only editors can schedule articles' USING ERRCODE = '42501';
      END IF;

      IF TG_OP = 'UPDATE' AND (
        OLD.status::text = 'scheduled' OR
        (OLD.status::text = 'published' AND NEW.status::text IS DISTINCT FROM 'published')
      ) THEN
        RAISE EXCEPTION 'Only editors can change scheduled stories or unpublish articles' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
