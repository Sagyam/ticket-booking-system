import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import { type } from 'arktype'
import type { Request } from 'express'

const IdempotencyKeySchema = type('string.trim')
  .to('1 <= string <= 255')
  .describe('an Idempotency-Key header of 1-255 characters')

const IdempotencyKeyParam = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request>().headers['idempotency-key'],
)

/**
 * Injects the `Idempotency-Key` header, validated by the global pipe.
 * Missing or invalid keys become a 400.
 */
export const IdempotencyKey = () => IdempotencyKeyParam({ schema: IdempotencyKeySchema })
