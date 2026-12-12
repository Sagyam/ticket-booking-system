-- Safe to re-run.

-- Prices in integer cents.
CREATE TABLE IF NOT EXISTS tiers (
  code        text    PRIMARY KEY,
  name        text    NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0)
);

-- Unique idempotency key: a retry returns the original booking.
CREATE TABLE IF NOT EXISTS bookings (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text        NOT NULL,
  idempotency_key text        NOT NULL UNIQUE,
  status          text        NOT NULL DEFAULT 'pending'
                              CHECK (status IN ('pending', 'confirmed', 'failed')),
  total_cents     integer     NOT NULL CHECK (total_cents >= 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- One row per ticket: available -> held -> sold.
CREATE TABLE IF NOT EXISTS tickets (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tier_code  text        NOT NULL REFERENCES tiers (code),
  status     text        NOT NULL DEFAULT 'available'
                         CHECK (status IN ('available', 'held', 'sold')),
  booking_id uuid        REFERENCES bookings (id),
  held_until timestamptz,

  CONSTRAINT tickets_state_consistent CHECK (
       (status = 'available' AND booking_id IS NULL     AND held_until IS NULL)
    OR (status = 'held'      AND booking_id IS NOT NULL AND held_until IS NOT NULL)
    OR (status = 'sold'      AND booking_id IS NOT NULL AND held_until IS NULL)
  )
);

-- Available tickets per tier (expired holds are filtered at query time).
CREATE INDEX IF NOT EXISTS tickets_unsold_by_tier
  ON tickets (tier_code, id)
  WHERE status <> 'sold';

-- Tickets of a booking.
CREATE INDEX IF NOT EXISTS tickets_booking_id
  ON tickets (booking_id)
  WHERE booking_id IS NOT NULL;
