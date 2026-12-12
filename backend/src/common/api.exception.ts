import { HttpException, type HttpStatus } from '@nestjs/common'

/** Error body sent for every failed request. */
export interface ApiErrorBody {
  statusCode: number
  /** Machine-readable code, e.g. `INSUFFICIENT_INVENTORY`. */
  error: string
  message: string
  details?: unknown
}

/** HTTP error with a stable machine-readable code for the client. */
export class ApiException extends HttpException {
  /**
   * @param status HTTP status.
   * @param code Machine-readable error code.
   * @param message Human-readable message.
   * @param details Optional extra data for the client.
   */
  constructor(status: HttpStatus, code: string, message: string, details?: unknown) {
    const body: ApiErrorBody = { statusCode: status, error: code, message }
    if (details !== undefined) body.details = details
    super(body, status)
  }
}
