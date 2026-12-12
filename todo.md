# TODO

Due: Monday 2026-12-14

## Done
- [x] Scaffolding: git, React + TS + Tailwind, Express + TS, Dockerfiles, compose with Postgres (hardened images)

## Database
- [x] Schema: `tiers` (code, name, price_cents), `tickets` (id, tier_code, status available|held|sold, booking_id, held_until), `bookings` (id, user_id, idempotency_key UNIQUE, status pending|confirmed|failed, total_cents, created_at)
- [x] Index on `tickets` to make "find available tickets in a tier" fast
- [ ] Seed: VIP $100, Front Row $50, GA $10 with fixed inventory (e.g. 100 / 500 / 5,000) — state the numbers as an assumption in the README
- [ ] Run schema + seed on startup (or via an init script) so `docker compose up` works with no manual steps

## Backend
- [ ] `GET /api/tiers`: each tier with price and remaining count
- [ ] `POST /api/bookings`: body `{ userId, items: [{ tier, quantity }], simulatePaymentFailure? }`, `Idempotency-Key` header
  - [ ] Validate input (known tiers, quantity ≥ 1, a sensible per-tier cap)
  - [ ] Idempotency: insert booking with the key; on conflict, return the existing booking
  - [ ] Reserve (short transaction): per tier, `SELECT … LIMIT n FOR UPDATE SKIP LOCKED`, counting expired holds as available; mark tickets `held` with `held_until`; if any tier is short, roll back the whole order and return 409
  - [ ] Mock payment, outside any transaction; succeeds unless `simulatePaymentFailure` is set
  - [ ] Confirm (short transaction): tickets → `sold`, booking → `confirmed`; on failure tickets → `available`, booking → `failed`
  - [ ] Server computes the total from its own prices, in integer cents
  - [ ] Clear error responses: 400 invalid, 409 not enough tickets, 402 payment failed
- [ ] Code comments explaining how double-booking is prevented (required by the brief)

## Frontend
- [ ] Mock user picker (2–3 hardcoded users)
- [ ] Tier cards: name, price, remaining count, quantity input; sold-out tiers disabled
- [ ] Order total in USD
- [ ] "Simulate payment failure" checkbox
- [ ] Book button: generate an idempotency key per checkout attempt, disable while the request is in flight
- [ ] Show the result: confirmation with ticket IDs, or a clear error (not enough left, payment failed, sold out)
- [ ] Refetch availability after each booking

## Tests
- [ ] Concurrency test against real Postgres: 10 tickets, 100 parallel booking requests → exactly 10 succeed, nothing oversold
- [ ] Idempotency test: same key twice → one booking (if time allows)

## README
- [ ] Run steps, including `docker login dhi.io` before `docker compose up --build`
- [ ] Assumptions (inventory sizes, single concert, mock users, USD only)
- [ ] Design decisions and trade-offs:
  - [ ] Ticket rows + `SKIP LOCKED` vs. a single counter row (and `SKIP LOCKED`'s brief false "not enough tickets")
  - [ ] Payment outside the transaction; hold expiry instead of a cleanup job
  - [ ] Idempotency keys
  - [ ] Raw SQL instead of an ORM
- [ ] Concurrency section: how double-booking is prevented under race conditions
- [ ] Scale and reliability (discussion only):
  - [ ] Reads cached briefly at a CDN/cache; bookings always go to the primary
  - [ ] Global users: stateless API in several regions, one write primary per event; cross-region hop still fits p95 < 500ms
  - [ ] 99.99%: multi-AZ Postgres with synchronous standby and automatic failover, cross-region DR replica, browsing works if booking is down
  - [ ] 50k concurrent ≠ 50k TPS; waiting room for on-sale spikes; shard by `event_id` if needed
- [ ] "What I deliberately didn't build" section

## Housekeeping
- [ ] Decide whether `assignment.pdf` should be in a public repo (it's committed in "Add task")
- [ ] Commit in small, logical steps
- [ ] Final check: fresh clone → `docker compose up --build` works
