BEGIN;

UPDATE public.writer_profiles
SET name = 'Kary Heath', slug = 'kary-heath'
WHERE id = 'd59c55b7-717d-4762-9d3d-49816acfe1cb'
  AND (name, slug) IS DISTINCT FROM ('Kary Heath', 'kary-heath');

UPDATE public.articles AS a
SET writer_profile_id = w.id,
    body = jsonb_set(a.body::jsonb, '{author_name}', to_jsonb(w.name))
FROM public.writer_profiles AS w
WHERE w.id = 'd59c55b7-717d-4762-9d3d-49816acfe1cb'
  AND w.slug = 'kary-heath'
  AND jsonb_typeof(a.body::jsonb) = 'object'
  AND (
    a.writer_profile_id = w.id
    OR (a.id = 'a4475cba-df64-4e47-9b3b-772c5281b740'
        AND a.writer_profile_id IS NULL
        AND lower(btrim(a.body->>'author_name')) IN ('kary heath', 'kary haeth'))
  )
  AND (a.writer_profile_id IS DISTINCT FROM w.id OR a.body->>'author_name' IS DISTINCT FROM w.name);

COMMIT;
