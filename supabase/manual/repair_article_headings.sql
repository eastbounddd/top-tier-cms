-- Optional manual repair. Run just this SELECT first to preview the audited rows.
-- It lists articles whose saved HTML matched the heading cases at audit time.
SELECT a.id, a.slug, a.title
FROM public.articles a
JOIN (VALUES
  ('c4ddc637-b76d-4d36-bda4-97df210d0328'::uuid, 'f3979bd1bb11ae48bd190971cc2314c0'),
  ('482fd883-0976-4e46-a77f-4cdd0f50be56'::uuid, '04b98b5042c2ff3bdb7e3bda0671cda4'),
  ('0439ad25-a3a8-48af-99c9-a1e1cdb3ac1d'::uuid, '913fdbbc8de15d93268706f3c748ee3a'),
  ('681df4f6-8ad9-405f-9174-2f6131625183'::uuid, '44e85c604d13448e4a59d0c9b8840d8d'),
  ('ac039f82-48ef-443f-abf6-210b6aa49d5b'::uuid, '3792815f311edca2482b7e51c9cac68d'),
  ('31e203ef-8eae-47c9-bb1e-c99234f0a1ca'::uuid, 'aec88a6637ed7b10ecfcd0e6dbce5f0b'),
  ('2783fed1-848d-4683-95c0-2e1258095e16'::uuid, 'a532f3c8ecd0613c4a9cf7c9d24c41eb'),
  ('d45c0955-1c81-4242-8e4b-711bd3f264f1'::uuid, '8068691b133fa4e78e7021a012dc5c32'),
  ('205b8b80-9501-43a8-85d1-3a18e2e0fc65'::uuid, 'bbfc079802becd5c7c4827b17c2dd761'),
  ('4a086d76-a736-4926-91ce-803f9a9dd6ab'::uuid, '079639cbd630dbd45c30d64b6c504129'),
  ('d817ba43-1c60-4035-aa4d-484a3eb024d7'::uuid, 'b810f2c5ff2ddf020c5018219054e048')
) AS audited(id, original_hash) ON a.id = audited.id
WHERE md5(a.body->>'html') = audited.original_hash
ORDER BY a.slug;

-- Run the transaction below only if you want to repair the stored HTML.
-- Changes are limited to exact, reviewed heading tag edits on the audited HTML.
BEGIN;

CREATE SCHEMA IF NOT EXISTS article_heading_maintenance;
REVOKE ALL ON SCHEMA article_heading_maintenance FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS article_heading_maintenance.articles_backup_20261201 (
  article_id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON article_heading_maintenance.articles_backup_20261201 FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  item record;
  patch record;
  original_body jsonb;
  html text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('c4ddc637-b76d-4d36-bda4-97df210d0328'::uuid, 'f3979bd1bb11ae48bd190971cc2314c0', 'e40116bc2dda57cce4959974f4dab51d', '[{"at":2080,"len":2,"text":"p"},{"at":2468,"len":5,"text":"</p>"}]'::jsonb), -- arkansas-fans-have-entered-the-i-ll-believe-it-when-i-see-it-era
    ('482fd883-0976-4e46-a77f-4cdd0f50be56'::uuid, '04b98b5042c2ff3bdb7e3bda0671cda4', 'e62df71817b6c1a8be33017aa6e3767d', '[{"at":11407,"len":2,"text":"p"},{"at":11701,"len":5,"text":"</p>"}]'::jsonb), -- auburn-football-2026-season-predictions-game-by-game
    ('0439ad25-a3a8-48af-99c9-a1e1cdb3ac1d'::uuid, '913fdbbc8de15d93268706f3c748ee3a', 'de87c506342a8832c00997a1dc902c51', '[{"at":1079,"len":4,"text":""},{"at":1390,"len":5,"text":""}]'::jsonb), -- five-utes-due-for-a-breakout-season-in-2026
    ('681df4f6-8ad9-405f-9174-2f6131625183'::uuid, '44e85c604d13448e4a59d0c9b8840d8d', 'ac5537e181c5c572ea4ce4676aef6527', '[{"at":1,"len":4,"text":""},{"at":473,"len":5,"text":""},{"at":3125,"len":2,"text":"p"},{"at":3393,"len":5,"text":"</p>"},{"at":4270,"len":27,"text":""},{"at":5259,"len":5,"text":""},{"at":5733,"len":27,"text":""},{"at":6277,"len":5,"text":""},{"at":6694,"len":173,"text":""},{"at":7726,"len":5,"text":""},{"at":7816,"len":173,"text":""},{"at":9224,"len":5,"text":""}]'::jsonb), -- from-south-bend-to-sundays-the-marcus-freeman-effect
    ('ac039f82-48ef-443f-abf6-210b6aa49d5b'::uuid, '3792815f311edca2482b7e51c9cac68d', '5c44a41459f9e867d2fa7dd397d048ab', '[{"at":127,"len":2,"text":"p"},{"at":366,"len":5,"text":"</p>"},{"at":376,"len":4,"text":""},{"at":416,"len":5,"text":""}]'::jsonb), -- from-stalled-to-stampede-the-irish-rediscover-the-ground-game
    ('31e203ef-8eae-47c9-bb1e-c99234f0a1ca'::uuid, 'aec88a6637ed7b10ecfcd0e6dbce5f0b', '94e1533dfe0aa9932aae95677915cf53', '[{"at":869,"len":4,"text":""},{"at":2491,"len":5,"text":""}]'::jsonb), -- major-lsu-football-scoops
    ('2783fed1-848d-4683-95c0-2e1258095e16'::uuid, 'a532f3c8ecd0613c4a9cf7c9d24c41eb', '9c43794ffc925773985f82cb4a12b3c7', '[{"at":898,"len":2,"text":"p"},{"at":1449,"len":5,"text":"</p>"},{"at":1454,"len":4,"text":""},{"at":3993,"len":5,"text":""},{"at":3998,"len":4,"text":""},{"at":6104,"len":5,"text":""}]'::jsonb), -- mississippi-state-the-alabama-loss-wasn-t-the-biggest-test-the-response-is
    ('d45c0955-1c81-4242-8e4b-711bd3f264f1'::uuid, '8068691b133fa4e78e7021a012dc5c32', 'bb14a9e2a2dccf43ad7fdfe9508a8d17', '[{"at":7451,"len":4,"text":""},{"at":7477,"len":5,"text":""}]'::jsonb), -- nd-derails-the-pony-express-24-3-now-10-1
    ('205b8b80-9501-43a8-85d1-3a18e2e0fc65'::uuid, 'bbfc079802becd5c7c4827b17c2dd761', '07ff404a3fd1fd887131b61c6b8d09fc', '[{"at":7089,"len":2,"text":"p"},{"at":7359,"len":5,"text":"</p>"}]'::jsonb), -- picking-every-game-of-mississippi-state-s-2026-season
    ('4a086d76-a736-4926-91ce-803f9a9dd6ab'::uuid, '079639cbd630dbd45c30d64b6c504129', 'ea1c14e260b8e5a780f3ba8190d145e1', '[{"at":10265,"len":4,"text":""},{"at":10527,"len":5,"text":""}]'::jsonb), -- thomas-castellanos-texas-tech-transfer-eligibility
    ('d817ba43-1c60-4035-aa4d-484a3eb024d7'::uuid, 'b810f2c5ff2ddf020c5018219054e048', '822659bc7de148df0c0194dc5125707f', '[{"at":410085,"len":2,"text":"p"},{"at":410433,"len":5,"text":"</p>"}]'::jsonb) -- tulanecityedition
  ) AS plan(id, original_hash, repaired_hash, edits)
  LOOP
    SELECT a.body INTO original_body
    FROM public.articles a WHERE a.id = item.id FOR UPDATE;
    html := original_body->>'html';
    IF html IS NULL OR md5(html) <> item.original_hash THEN
      RAISE NOTICE 'Skipped %, saved HTML has changed or was already repaired', item.id;
      CONTINUE;
    END IF;

    INSERT INTO article_heading_maintenance.articles_backup_20261201 (article_id, body)
    VALUES (item.id, original_body)
    ON CONFLICT (article_id) DO NOTHING;

    FOR patch IN SELECT * FROM jsonb_to_recordset(item.edits) AS p(at integer, len integer, text text) ORDER BY p.at DESC
    LOOP
      html := overlay(html placing patch.text from patch.at for patch.len);
    END LOOP;

    IF md5(html) <> item.repaired_hash THEN
      RAISE EXCEPTION 'Unexpected repair result for %', item.id;
    END IF;

    UPDATE public.articles SET body = jsonb_set(body, '{html}', to_jsonb(html))
    WHERE id = item.id;
  END LOOP;
END;
$$;

COMMIT;
