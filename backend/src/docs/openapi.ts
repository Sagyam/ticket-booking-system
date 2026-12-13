/**
 * The OpenAPI 3.1 description of this API, served at `GET /api/openapi.json`
 * and rendered by the frontend's `/docs/` page.
 *
 * Request schemas come from the same ArkType types the validation pipe uses,
 * so the docs can't drift from what the server accepts. Responses are written
 * out by hand to match the `*View` interfaces.
 */
import type { Type } from 'arktype'
import { CreateBooking } from '../bookings/bookings.dto.js'
import { CART_HOLD_SECONDS, MAX_CART_SEATS } from '../cart/cart.service.js'
import { UserId } from '../common/user-id.js'

type Schema = Record<string, unknown>

/**
 * JSON Schema for what a client sends. Morphs (e.g. trimming) document their
 * output's constraints; custom predicates fall back to their base shape.
 */
function requestSchema(t: Type): Schema {
  const { $schema: _, ...schema } = t.toJsonSchema({
    fallback: {
      morph: (ctx) => ctx.out ?? ctx.base,
      predicate: (ctx) => ctx.base,
    },
  }) as Schema
  return schema
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const json = (schema: Schema, example?: unknown) => ({
  'application/json': example === undefined ? { schema } : { schema, example },
})

/** A failure response; `codes` lists the `error` values it can carry. */
function failure(description: string, codes: Record<string, unknown>) {
  const examples = Object.fromEntries(
    Object.entries(codes).map(([code, value]) => [code, { summary: code, value }]),
  )
  return { description, content: { 'application/json': { schema: ref('Error'), examples } } }
}

const err = (statusCode: number, error: string, message: string, details?: unknown) =>
  details === undefined ? { statusCode, error, message } : { statusCode, error, message, details }

const validationFailed = failure('The request is malformed.', {
  VALIDATION_FAILED: err(400, 'VALIDATION_FAILED', 'Invalid request', [
    { path: '', message: 'must be a well-formed integer string' },
  ]),
})

const createBooking = requestSchema(CreateBooking)
// The "no duplicates" rule is a custom predicate ArkType can't express in JSON Schema.
;(createBooking.properties as Record<string, Schema>).seatIds!.uniqueItems = true

const exampleCart = {
  userId: 'user-ana',
  expiresAt: '2026-12-14T19:30:10.000Z',
  expiresInMs: 8420,
  holdMs: CART_HOLD_SECONDS * 1000,
  seats: [{ id: 1, tier: 'vip', tierName: 'VIP', row: 'A', number: 1, priceCents: 10000 }],
}

const userIdParam = {
  name: 'userId',
  in: 'path',
  required: true,
  description: 'Any short id; users are mocked. Surrounding whitespace is trimmed.',
  schema: requestSchema(UserId),
  example: 'user-ana',
}

const seatIdParam = {
  name: 'seatId',
  in: 'path',
  required: true,
  description: 'A seat id from `GET /tiers`.',
  schema: { type: 'integer', exclusiveMinimum: 0 },
  example: 1,
}

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Box Office API',
    version: '1.0.0',
    description: [
      'Seats for one concert, sold through a timed cart.',
      '',
      `**Flow.** Pick seats from \`GET /tiers\`, hold them with \`PUT /carts/{userId}/seats/{seatId}\` (at most ${MAX_CART_SEATS}, all released together ${CART_HOLD_SECONDS}s after the first one goes in), then buy them with \`POST /bookings\`.`,
      '',
      '**Users** are mocked: any short id works, and there is no authentication.',
      '',
      '**Errors** all share one shape: `statusCode`, a machine-readable `error` code, a `message` for people and sometimes `details`.',
      '',
      '**Money** is in integer US cents.',
    ].join('\n'),
  },
  servers: [{ url: '/api' }],
  tags: [
    { name: 'Seats', description: 'What is on sale, live.' },
    { name: 'Cart', description: 'Seats held for one user for a short time while they decide.' },
    { name: 'Bookings', description: 'Buying the seats in a cart, all or nothing.' },
    { name: 'Health', description: 'For the container healthcheck.' },
  ],
  paths: {
    '/tiers': {
      get: {
        tags: ['Seats'],
        operationId: 'listTiers',
        summary: 'List tiers and seats',
        description: 'Every tier, most expensive first, with its price, how many seats are left and the state of each seat. A seat whose hold has run out shows as `available`.',
        responses: {
          200: {
            description: 'All tiers.',
            content: json({ type: 'array', items: ref('Tier') }),
          },
        },
      },
    },
    '/carts/{userId}': {
      get: {
        tags: ['Cart'],
        operationId: 'getCart',
        summary: 'Get a cart',
        description: 'The seats a user holds and when they go back on sale. An empty cart is still a 200.',
        parameters: [userIdParam],
        responses: {
          200: { description: 'The cart.', content: json(ref('Cart'), exampleCart) },
          400: validationFailed,
        },
      },
    },
    '/carts/{userId}/seats/{seatId}': {
      put: {
        tags: ['Cart'],
        operationId: 'holdSeat',
        summary: 'Hold a seat',
        description: [
          'Puts a seat in the cart. The first seat starts the cart timer; later seats share that deadline rather than extending it.',
          '',
          'Exactly one user can win a seat: the claim is a single conditional `UPDATE`, so a concurrent request for the same seat gets `SEAT_TAKEN`.',
          '',
          'Idempotent: holding a seat already in the cart changes nothing.',
        ].join('\n'),
        parameters: [userIdParam, seatIdParam],
        responses: {
          200: { description: 'The cart, with the seat in it.', content: json(ref('Cart'), exampleCart) },
          400: validationFailed,
          404: failure('No seat has this id.', {
            SEAT_NOT_FOUND: err(404, 'SEAT_NOT_FOUND', 'No such seat', { seatId: 999 }),
          }),
          409: failure('Someone else has the seat, or the cart is full.', {
            SEAT_TAKEN: err(409, 'SEAT_TAKEN', 'Someone else has this seat', { seatId: 1, status: 'held' }),
            CART_FULL: err(409, 'CART_FULL', `A cart holds at most ${MAX_CART_SEATS} seats`, { max: MAX_CART_SEATS }),
          }),
        },
      },
      delete: {
        tags: ['Cart'],
        operationId: 'releaseSeat',
        summary: 'Release a seat',
        description: 'Takes a seat out of the cart and puts it back on sale. Idempotent: releasing a seat not in the cart changes nothing.',
        parameters: [userIdParam, seatIdParam],
        responses: {
          200: { description: 'The cart, without the seat.', content: json(ref('Cart'), { ...exampleCart, expiresAt: null, expiresInMs: 0, seats: [] }) },
          400: validationFailed,
        },
      },
    },
    '/bookings': {
      post: {
        tags: ['Bookings'],
        operationId: 'createBooking',
        summary: 'Buy the seats in a cart',
        description: [
          'Buys every listed seat from the user\'s cart, or none of them. The total is worked out from server-side prices.',
          '',
          'Seats move from the cart onto a one-minute payment hold, the (mock) payment runs outside any transaction, then the seats are sold or released.',
          '',
          '**Retries.** Send a fresh `Idempotency-Key` for each checkout attempt and reuse it only to retry one whose outcome you don\'t know. A repeat returns the original result instead of booking twice.',
        ].join('\n'),
        parameters: [
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: true,
            description: 'Unique per checkout attempt, 1–255 characters. A UUID is a good choice.',
            schema: { type: 'string', minLength: 1, maxLength: 255 },
            example: '6f1c2b7e-3d4a-4f8e-9b2a-1c5d7e9f0a12',
          },
        ],
        requestBody: {
          required: true,
          content: json(ref('CreateBooking'), { userId: 'user-ana', seatIds: [1], simulatePaymentFailure: false }),
        },
        responses: {
          201: {
            description: 'Booked. A retry with the same key and seats returns this same booking.',
            content: json(ref('Booking'), {
              id: '0b9f6c1e-8a43-4c1d-9a77-2f3e5d6c7b8a',
              userId: 'user-ana',
              status: 'confirmed',
              totalCents: 10000,
              createdAt: '2026-12-14T19:30:04.512Z',
              tickets: [{ id: 1, tier: 'vip', row: 'A', number: 1 }],
            }),
          },
          400: failure('The request is malformed, or names a seat that doesn\'t exist.', {
            VALIDATION_FAILED: err(400, 'VALIDATION_FAILED', 'Invalid request', [
              { path: 'seatIds', message: 'Each seat may appear only once' },
            ]),
            UNKNOWN_SEAT: err(400, 'UNKNOWN_SEAT', 'Unknown seat', { seatIds: [999] }),
          }),
          402: failure('Payment was declined. No seats were booked and they are back on sale.', {
            PAYMENT_FAILED: err(402, 'PAYMENT_FAILED', 'Payment was declined; no seats were booked', {
              bookingId: '0b9f6c1e-8a43-4c1d-9a77-2f3e5d6c7b8a',
            }),
          }),
          409: failure('The seats can\'t be bought as asked, or this key\'s booking hasn\'t finished.', {
            NOT_IN_CART: err(409, 'NOT_IN_CART', 'Some seats are no longer in your cart', { seatIds: [1] }),
            HOLD_EXPIRED: err(409, 'HOLD_EXPIRED', 'Your reservation expired before payment completed', {
              bookingId: '0b9f6c1e-8a43-4c1d-9a77-2f3e5d6c7b8a',
            }),
            BOOKING_IN_PROGRESS: err(409, 'BOOKING_IN_PROGRESS', 'This booking is still being processed', {
              bookingId: '0b9f6c1e-8a43-4c1d-9a77-2f3e5d6c7b8a',
            }),
            BOOKING_INTERRUPTED: err(409, 'BOOKING_INTERRUPTED', 'This booking never finished; no seats were booked', {
              bookingId: '0b9f6c1e-8a43-4c1d-9a77-2f3e5d6c7b8a',
            }),
          }),
          422: failure('The key was already spent on different seats.', {
            IDEMPOTENCY_KEY_REUSED: err(
              422,
              'IDEMPOTENCY_KEY_REUSED',
              'This Idempotency-Key was already used for a different request',
            ),
          }),
        },
      },
    },
    '/health': {
      get: {
        tags: ['Health'],
        operationId: 'health',
        summary: 'Check health',
        description: 'OK when the database answers.',
        responses: {
          200: { description: 'Healthy.', content: json({ type: 'object', properties: { status: { const: 'ok' } }, required: ['status'] }, { status: 'ok' }) },
          503: failure('The database is unreachable.', {
            SERVICE_UNAVAILABLE: err(503, 'SERVICE_UNAVAILABLE', 'Database unreachable'),
          }),
        },
      },
    },
  },
  components: {
    schemas: {
      Seat: {
        type: 'object',
        description: 'A seat as anyone can see it. Whose cart a held seat is in stays private.',
        properties: {
          id: { type: 'integer', example: 1 },
          row: { type: 'string', example: 'A' },
          number: { type: 'integer', example: 1 },
          status: {
            enum: ['available', 'held', 'sold'],
            description: '`held` means in someone\'s cart or mid-payment.',
          },
        },
        required: ['id', 'row', 'number', 'status'],
      },
      Tier: {
        type: 'object',
        properties: {
          code: { type: 'string', example: 'vip' },
          name: { type: 'string', example: 'VIP' },
          priceCents: { type: 'integer', description: 'Price of one seat, in US cents.', example: 10000 },
          remaining: { type: 'integer', description: 'Seats still available.', example: 4 },
          seats: { type: 'array', items: ref('Seat') },
        },
        required: ['code', 'name', 'priceCents', 'remaining', 'seats'],
      },
      CartSeat: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          tier: { type: 'string', description: 'Tier code.' },
          tierName: { type: 'string' },
          row: { type: 'string' },
          number: { type: 'integer' },
          priceCents: { type: 'integer' },
        },
        required: ['id', 'tier', 'tierName', 'row', 'number', 'priceCents'],
      },
      Cart: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
          expiresAt: {
            type: ['string', 'null'],
            format: 'date-time',
            description: 'When every seat in the cart goes back on sale; `null` for an empty cart.',
          },
          expiresInMs: {
            type: 'integer',
            description: 'Milliseconds left by the server\'s clock, so clients needn\'t trust their own.',
          },
          holdMs: { type: 'integer', description: 'How long a fresh cart holds its seats.' },
          seats: { type: 'array', items: ref('CartSeat'), maxItems: MAX_CART_SEATS },
        },
        required: ['userId', 'expiresAt', 'expiresInMs', 'holdMs', 'seats'],
      },
      CreateBooking: {
        ...createBooking,
        description: 'The seats the user saw in their cart. If any is no longer there, the booking is refused rather than shrunk.',
      },
      Ticket: {
        type: 'object',
        properties: {
          id: { type: 'integer', description: 'The seat id, which is also the ticket number.' },
          tier: { type: 'string', description: 'Tier code.' },
          row: { type: 'string' },
          number: { type: 'integer' },
        },
        required: ['id', 'tier', 'row', 'number'],
      },
      Booking: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', description: 'Booking reference.' },
          userId: { type: 'string' },
          status: { enum: ['pending', 'confirmed', 'failed'] },
          totalCents: { type: 'integer', description: 'What was charged, in US cents.' },
          createdAt: { type: 'string', format: 'date-time' },
          tickets: { type: 'array', items: ref('Ticket') },
        },
        required: ['id', 'userId', 'status', 'totalCents', 'createdAt', 'tickets'],
      },
      Error: {
        type: 'object',
        description: 'The body of every failed request.',
        properties: {
          statusCode: { type: 'integer' },
          error: { type: 'string', description: 'Machine-readable code, e.g. `SEAT_TAKEN`.' },
          message: { type: 'string', description: 'For people.' },
          details: { description: 'Extra data for the client; for `VALIDATION_FAILED`, one `{ path, message }` per problem.' },
        },
        required: ['statusCode', 'error', 'message'],
      },
    },
  },
}
