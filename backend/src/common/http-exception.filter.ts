import { Catch, HttpException, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common'
import type { Response } from 'express'
import { ApiException, type ApiErrorBody } from './api.exception.js'

/**
 * Gives every HTTP error the {@link ApiErrorBody} shape.
 * Nest built-ins (404, bad JSON, ...) use their status name as the code.
 * Non-HTTP errors fall through to Nest's default 500 handler.
 */
@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const status = exception.getStatus()
    host.switchToHttp().getResponse<Response>().status(status).json(this.toBody(exception, status))
  }

  private toBody(exception: HttpException, status: number): ApiErrorBody {
    if (exception instanceof ApiException) return exception.getResponse() as ApiErrorBody

    const response = exception.getResponse()
    const message =
      typeof response === 'object' && 'message' in response ? String(response.message) : exception.message
    return { statusCode: status, error: HttpStatus[status] ?? 'ERROR', message }
  }
}
