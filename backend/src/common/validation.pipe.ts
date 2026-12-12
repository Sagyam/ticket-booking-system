import { HttpStatus, StandardSchemaValidationPipe } from '@nestjs/common'
import { ApiException } from './api.exception.js'

/**
 * Global pipe: validates any parameter declared with `{ schema }`
 * (Standard Schema, here ArkType), custom decorators included.
 * Failures become a 400 `VALIDATION_FAILED` with one entry per issue.
 */
export const validationPipe = new StandardSchemaValidationPipe({
  validateCustomDecorators: true,
  exceptionFactory: (issues) =>
    new ApiException(
      HttpStatus.BAD_REQUEST,
      'VALIDATION_FAILED',
      'Invalid request',
      issues.map((issue) => ({
        path: (issue.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.'),
        message: issue.message,
      })),
    ),
})
