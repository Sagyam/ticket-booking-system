import { Body, Controller, Post } from '@nestjs/common'
import { IdempotencyKey } from '../common/idempotency-key.decorator.js'
import { CreateBooking, type CreateBookingDto } from './bookings.dto.js'
import { BookingsService } from './bookings.service.js'

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  /**
   * `POST /api/bookings`: buys seats from the user's cart, all or nothing.
   * Requires an `Idempotency-Key` header; repeats return the original result.
   * @returns 201 with the confirmed booking.
   */
  @Post()
  create(@IdempotencyKey() key: string, @Body({ schema: CreateBooking }) dto: CreateBookingDto) {
    return this.bookings.create(key, dto)
  }
}
