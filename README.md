# Box office: concert ticket booking

Pick seats on a live seat map, hold them in a short-lived cart and pay with a mock payment. Two people can never book the same seat.

**Live demo: [tickets.sagyamthapa.com.np](https://tickets.sagyamthapa.com.np)**

To see the race, open the demo in two windows, choose different users under **Booking as** and click the same seat. Leave a cart alone and its seats go back on sale. Tick **Simulate a declined payment** to see the failure path.

React + TypeScript, NestJS + TypeScript, Postgres.

## Run it locally

The images are built on [Docker Hardened Images](https://dhi.io), which need a free Docker account:

```sh
docker login dhi.io
docker compose up --build
```

| What | Where |
| --- | --- |
| Booking page | http://localhost:8080 |
| API reference (Swagger UI) | http://localhost:8080/docs/ |
| API | http://localhost:3000/api |

The schema and seed data load on first start. `docker compose down -v` starts over with every seat free.

**Without Docker for the app** (needs Node 26):

```sh
docker compose up -d db

cd backend && npm ci
DATABASE_URL=postgres://tickets:tickets@localhost:5432/tickets npm run dev   # :3000

cd frontend && npm ci && npm run dev                                         # :5173, proxies /api
```

**Tests** run the real backend against real Postgres (a separate `tickets_test` database):

```sh
docker compose up -d db
cd backend && npm test
```

| Test | Shows |
| --- | --- |
| `concurrent-hold.test.ts` | 100 users grab one seat at once: one wins, 99 get `SEAT_TAKEN`. 100 users hold-and-book it: sold once. |
| `checkout-race.test.ts` | A cart expires and someone else takes the seat: the first checkout is refused. Losing one seat refuses the whole order. |
| `idempotency.test.ts` | The same checkout sent twice, in turn or at once, books once. A declined payment replays as declined. A key reused for other seats is rejected. |

## How it works

### 1. Architecture

![Architecture](docs/diagrams/01-architecture.png)

- **Polling, not push.** The database decides who gets a seat, so a stale map costs at most a `409` that the UI explains, and your own actions refresh the map at once. Polls are plain cacheable HTTP (see [at scale](#6-at-scale-design-only)) and pause while the tab is hidden. Push (SSE deltas per section) would only become worth it once a 2-second delay is visible to users.
- **Raw SQL through `pg`, no ORM.** The correctness argument *is* the SQL (conditional updates, `ON CONFLICT`, row counts), so it stays in plain sight.
- **One error shape:** `{ statusCode, error, message, details? }`. The stable `error` code is what the frontend turns into plain language. Every code is listed in the Swagger UI.
- The cart countdown uses the server's `expiresInMs`, not the device clock.

### 2. Schema

![Database schema](docs/diagrams/02-schema.png)

- **A cart is not a table.** It is the set of rows a user holds right now, so there is nothing to keep in sync with the seats.
- Money is integer cents, and totals come from server prices. The client never sends an amount.

### 3. The life of one seat

![Seat lifecycle](docs/diagrams/03-seat-lifecycle.png)

- **The cost of lazy expiry:** an expired row still says `held` until someone touches it, so every read must include the expiry check. The seat map query does.
- **Hoarding limits.** A cart has one timer, set by its first seat and never extended. The 4-seat cap is checked under a per-user advisory lock, so two quick clicks can't both slip under it.
- The demo holds a cart for 10 seconds (`CART_HOLD_SECONDS`) so you can watch seats come back. A real site would hold it for minutes.

### 4. Two users, one seat

![Seat race](docs/diagrams/04-seat-race.png)

Why a conditional `UPDATE`:

- **`SELECT … FOR UPDATE`** gives the same effect in two round trips.
- **`SERIALIZABLE` isolation** turns every conflict into an error that the caller has to retry.
- **A Redis lock** would be a second source of truth that can disagree with the database.

### 5. Checkout

![Checkout](docs/diagrams/05-checkout.png)

- **Why the payment sits between two transactions:** holding row locks across a slow external call would block other buyers and tie up connections. If the server dies mid-payment, the payment hold simply expires. A retry with the same key then gets `409 BOOKING_IN_PROGRESS` while the hold is live, and `409 BOOKING_INTERRUPTED` once nothing can finish the booking.
- **Concurrent retries:** a retry sent at the same moment waits on the `(user_id, idempotency_key)` unique index, then replays the first result.
- **Keys on the client:** the frontend makes a new key for each checkout attempt. It reuses one only when the outcome is unknown (network error, 5xx, still in progress), and the Pay button is disabled while a request is in flight.
- **A real payment provider** can take seconds, so the API would return `pending` after the reserve step and confirm through the provider's webhook.

### 6. At scale (design only)

![The design at one million daily users](docs/diagrams/06-at-scale.png)

The brief's targets: about 1M daily users, 50k concurrent at peak, 99.99% availability and booking p95 under 500 ms, for users worldwide. This part is a design, not something built.

- **One write primary per event.** Writes to the same seats from several regions would need conflict resolution; one primary per event avoids it. Different events can live in different regions, near their audiences, and booking requests are routed to the API in the primary's region.
- **Polling holds up at this scale.** A CDN with a 1-second TTL answers almost every poll, so 50k viewers don't mean 25k requests per second at the origin. Push would need long-lived connections on every instance, pub/sub between them and a plan for reconnect storms.
- **Sharding is cheap later**, because every query in the booking path is already scoped to one event's seats.
- **Operations:**
  - Load balancers route on `/api/health`, which checks the database.
  - Deploys are rolling, with backward-compatible migrations.
  - Error rate, p95 and replication lag are measured against the 99.99% error budget.

## Assumptions and what I left out

- **One concert.** There is no event table; adding one means a column on `tiers` and `tickets`.
- **Every ticket is a seat**, General Admission included.
- **Three mock users and no auth.** The user id is trusted.
- **Prices are in USD.**
- **Payments are mocked.** The mock payment succeeds unless the request asks it to fail; `PAYMENT_DELAY_MS` sets its latency.
- **Not built:**
  - Real payments and refunds. A comment marks where `HOLD_EXPIRED` after a successful charge would refund.
  - A waiting room, rate limiting and bot protection.
  - High-availability infrastructure.
  - Versioned migrations (the schema is applied once on startup).
  - Observability.
  - Frontend tests.

## CI and supply chain

| Workflow | Runs on | Does |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) | Push to `main`, pull requests | Backend typecheck, each test file as its own job against the `compose.yaml` Postgres image, frontend lint and build. |
| [Security](.github/workflows/security.yml) | Push, pull requests, weekly | gitleaks over full history; Trivy on lockfiles, Dockerfiles and both built images. |
| [Release](.github/workflows/release.yml) | CalVer tags (`vYYYY.MM.DD[.N]`) | Reruns CI and Security, pushes both images to GHCR with build provenance, a keyless cosign signature and an attested SPDX SBOM. |
| [Dependabot](.github/dependabot.yml) | Weekly | npm, base images, compose images and Actions. A new version waits 7 days before it is proposed, since most malicious npm releases are pulled within days. |

- **What fails the build:** every scanner finding goes to GitHub code scanning, but only a CRITICAL vulnerability that already has a fix fails the build.
- **Workflow hardening:** Actions are pinned to commit SHAs, and each job asks only for the permissions it needs.
- **Container hardening:** the images run as non-root on a read-only filesystem, with every capability dropped.

To verify a released image (swap `backend` for `frontend` for the other one):

```sh
cosign verify ghcr.io/sagyam/ticket-booking-backend:<version> \
  --certificate-identity-regexp '^https://github.com/Sagyam/ticket-booking-system/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```
