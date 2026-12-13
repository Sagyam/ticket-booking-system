# TODO

Due: Monday 2026-12-14

## Done
- [x] Scaffolding: git, React + TS + Tailwind, Express + TS, Dockerfiles, compose with Postgres (hardened images)

## Database
- [x] Schema: `tiers` (code, name, price_cents), `tickets` = seats (id, tier_code, seat_row, seat_number, status available|held|sold, held_by, booking_id, held_until), `bookings` (id, user_id, idempotency_key UNIQUE, status pending|confirmed|failed, total_cents, created_at)
- [x] One ticket per seat: UNIQUE (tier_code, seat_row, seat_number)
- [x] Seed: VIP $100 (5 seats), Front Row $50 (10), General Admission $10 (50); small so the whole map fits on screen. State as an assumption in the README
- [x] Run schema + seed on startup (or via an init script) so `docker compose up` works with no manual steps

## Backend
- [x] `GET /api/tiers`: each tier with price, remaining count and every seat's state (available / held / sold)
- [x] Cart: `GET /api/carts/:userId`, `PUT` and `DELETE /api/carts/:userId/seats/:seatId`
  - [x] Adding a seat is one conditional UPDATE: only an available (or expired-hold) seat matches, so exactly one user wins it; the rest get 409 `SEAT_TAKEN`
  - [x] One timer per cart (`CART_HOLD_SECONDS`, default 10), set by the first seat and never extended
  - [x] At most 4 seats per cart (409 `CART_FULL`); per-user advisory lock so the cap can't be raced
- [x] `POST /api/bookings`: body `{ userId, seatIds, simulatePaymentFailure? }`, `Idempotency-Key` header
  - [x] Validate input (positive seat ids, 1 to 4, no duplicates)
  - [x] Idempotency: insert booking with the key; on conflict, return the existing booking
  - [x] Reserve (short transaction): move the seats from cart to checkout only if still in this user's unexpired cart, with a fresh payment hold; otherwise roll back and return 409 `NOT_IN_CART`
  - [x] Mock payment, outside any transaction; succeeds unless `simulatePaymentFailure` is set
  - [x] Confirm (short transaction): seats → `sold`, booking → `confirmed`; on failure seats → `available`, booking → `failed`
  - [x] Server computes the total from its own prices, in integer cents
  - [x] Clear error responses: 400 invalid, 404 unknown seat, 409 seat taken / cart full / not in cart, 402 payment failed
- [x] Code comments explaining how double-booking is prevented (required by the brief)

## Frontend
- [x] Mock user picker (2–3 hardcoded users)
- [x] Seat map per tier: available, in your cart, in someone else's cart, booked; polled every 2 s
- [x] Cart with countdown, per-seat remove, total in USD
- [x] "Simulate payment failure" checkbox
- [x] Pay button: idempotency key per checkout attempt, reused only to retry an unknown outcome; disabled while in flight
- [x] Show the result: confirmation with seats and ticket IDs, or a clear error (seat taken, cart full, hold ran out, payment failed)
- [x] Server state through TanStack Query (polling, cache updates after every change)

## Tests
- [x] Concurrency test against real Postgres: 100 users try to hold the same seat at once → exactly one succeeds
- [x] Checkout race: a seat whose cart expired is taken by someone else → the original checkout fails, nothing sold twice
- [x] Idempotency test: same key twice → one booking (if time allows)

## README
- [ ] Run steps, including `docker login dhi.io` before `docker compose up --build`
- [ ] Assumptions (seat counts, single concert, mock users, USD only, 10 s demo hold)
- [ ] Design decisions and trade-offs:
  - [ ] Reading "no double booking" as unique seats; conditional UPDATE per seat; carts as row state, not a table
  - [ ] Hoarding limits: shared cart timer, seat cap (and what a real site adds: cooldowns, queueing, bot checks)
  - [ ] Payment outside the transaction; hold expiry instead of a cleanup job
  - [ ] Idempotency keys
  - [ ] Raw SQL instead of an ORM
  - [ ] TanStack Query for server state; polling instead of WebSockets/SSE
- [ ] Concurrency section: how double-booking is prevented under race conditions
- [ ] Scale and reliability (discussion only):
  - [ ] Reads cached briefly at a CDN/cache; bookings always go to the primary
  - [ ] Global users: stateless API in several regions, one write primary per event; cross-region hop still fits p95 < 500ms
  - [ ] 99.99%: multi-AZ Postgres with synchronous standby and automatic failover, cross-region DR replica, browsing works if booking is down
  - [ ] 50k concurrent ≠ 50k TPS; waiting room for on-sale spikes; shard by `event_id` if needed
- [ ] "What I deliberately didn't build" section
- [ ] CI & supply chain section: what each workflow runs and when, failure policy (fixable CRITICAL only), `cosign verify` command for the GHCR images

## Housekeeping
- [ ] Decide whether `assignment.pdf` should be in a public repo (it's committed in "Add task")
- [ ] Commit in small, logical steps
- [ ] Final check: fresh clone → `docker compose up --build` works
