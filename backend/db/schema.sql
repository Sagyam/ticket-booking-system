-- Drops and recreates everything; run seed.sql afterwards.

DROP TABLE IF EXISTS tickets, bookings, tiers;
DROP TYPE IF EXISTS ticket_status, booking_status;

CREATE TYPE ticket_status  AS ENUM ('available', 'held', 'sold');
CREATE TYPE booking_status AS ENUM ('pending', 'confirmed', 'failed');

-- Prices in integer cents.
CREATE TABLE tiers (
  code        text    PRIMARY KEY,
  name        text    NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0)
);

-- One idempotency key per user: a retry returns the original booking.
-- `seat_ids` is what the key was spent on, so a retry that asks for different
-- seats is caught as a different request instead of replaying the first one.
CREATE TABLE bookings (
  id              uuid           PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text           NOT NULL,
  idempotency_key text           NOT NULL,
  seat_ids        integer[]      NOT NULL CHECK (cardinality(seat_ids) BETWEEN 1 AND 4),
  status          booking_status NOT NULL DEFAULT 'pending',
  total_cents     integer        NOT NULL CHECK (total_cents >= 0),
  created_at      timestamptz    NOT NULL DEFAULT now(),

  CONSTRAINT bookings_one_key_per_user UNIQUE (user_id, idempotency_key)
);

-- One row per ticket, and every ticket is one seat: available -> held -> sold.
-- `held` covers both stages of a hold:
--   in a cart:   held_by set, booking_id NULL, held_until = the cart's deadline
--   at checkout: held_by set, booking_id set,  held_until = the payment deadline
-- A hold past its `held_until` counts as available, so abandoned carts and
-- crashed checkouts free themselves without a cleanup job.
CREATE TABLE tickets (
  id          bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tier_code   text          NOT NULL REFERENCES tiers (code),
  seat_row    text          NOT NULL,
  seat_number integer       NOT NULL CHECK (seat_number > 0),
  status      ticket_status NOT NULL DEFAULT 'available',
  held_by     text,
  booking_id  uuid          REFERENCES bookings (id),
  held_until  timestamptz,

  CONSTRAINT tickets_one_per_seat UNIQUE (tier_code, seat_row, seat_number),
  CONSTRAINT tickets_state_consistent CHECK (
       (status = 'available' AND held_by IS NULL     AND booking_id IS NULL     AND held_until IS NULL)
    OR (status = 'held'      AND held_by IS NOT NULL                            AND held_until IS NOT NULL)
    OR (status = 'sold'      AND held_by IS NULL     AND booking_id IS NOT NULL AND held_until IS NULL)
  )
);

-- A user's cart.
CREATE INDEX tickets_held_by
  ON tickets (held_by)
  WHERE status = 'held';

-- Tickets of a booking.
CREATE INDEX tickets_booking_id
  ON tickets (booking_id)
  WHERE booking_id IS NOT NULL;
