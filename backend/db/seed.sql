-- Default state: three tiers, every seat available, no bookings.
-- Small enough that every seat fits on one screen for the demo.
-- Runs right after schema.sql, so ticket ids are always the same:
--   VIP                row A, seats 1-5      ids 1-5
--   Front Row          row A, seats 1-10     ids 6-15
--   General Admission  rows A-E, seats 1-10  ids 16-65

INSERT INTO tiers (code, name, price_cents) VALUES
  ('vip',       'VIP',               10000),
  ('front_row', 'Front Row',          5000),
  ('ga',        'General Admission',  1000);

INSERT INTO tickets (tier_code, seat_row, seat_number)
SELECT tier_code, chr(ascii('A') + r - 1), n
FROM (VALUES (1, 'vip', 1, 5), (2, 'front_row', 1, 10), (3, 'ga', 5, 10))
       AS layout (ord, tier_code, row_count, seats_per_row),
     generate_series(1, row_count) AS r,
     generate_series(1, seats_per_row) AS n
ORDER BY ord, r, n;
