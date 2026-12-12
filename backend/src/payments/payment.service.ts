import { Injectable } from '@nestjs/common'

/** Input for a mock charge. */
export interface ChargeRequest {
  bookingId: string
  amountCents: number
  /** Forces a decline, for testing the failure path. */
  simulateFailure?: boolean
}

/** Mock payment provider. Latency is set by `PAYMENT_DELAY_MS` (default 100). */
@Injectable()
export class PaymentService {
  private readonly delayMs = Number(process.env.PAYMENT_DELAY_MS ?? 100)

  /** @returns `true` if the charge succeeded. */
  async charge({ simulateFailure }: ChargeRequest): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, this.delayMs))
    return !simulateFailure
  }
}
