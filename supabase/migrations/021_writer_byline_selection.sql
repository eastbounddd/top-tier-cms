BEGIN;

-- A writer profile is a byline. Article ownership still uses author_id.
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

COMMIT;
