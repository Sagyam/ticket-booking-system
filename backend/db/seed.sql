-- Default state: three tiers, every ticket available, no bookings.
-- Runs right after schema.sql, so ticket ids are always the same:
-- VIP 1-100, Front Row 101-600, GA 601-5600.

INSERT INTO tiers (code, name, price_cents) VALUES
  ('vip',       'VIP',       10000),
  ('front_row', 'Front Row',  5000),
  ('ga',        'GA',         1000);

INSERT INTO tickets (tier_code)
SELECT tier_code
FROM (VALUES (1, 'vip', 100), (2, 'front_row', 500), (3, 'ga', 5000))
       AS inventory (ord, tier_code, quantity),
     generate_series(1, quantity) AS n
ORDER BY ord, n;
