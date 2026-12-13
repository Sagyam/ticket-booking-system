import { Controller, Delete, Get, Param, Put } from '@nestjs/common'
import { type } from 'arktype'
import { UserId } from '../common/user-id.js'
import { CartService } from './cart.service.js'

const SeatId = type('string.integer.parse').to('number.integer > 0')

/** A user's cart: seats held for them for a short time while they decide. */
@Controller('carts/:userId')
export class CartController {
  constructor(private readonly cart: CartService) {}

  /** `GET /api/carts/:userId`: the seats in the cart and when they go back on sale. */
  @Get()
  get(@Param('userId', { schema: UserId }) userId: string) {
    return this.cart.get(userId)
  }

  /**
   * `PUT /api/carts/:userId/seats/:seatId`: holds a seat. Idempotent.
   * 409 `SEAT_TAKEN` if someone else has it, 409 `CART_FULL` at the cap.
   */
  @Put('seats/:seatId')
  add(@Param('userId', { schema: UserId }) userId: string, @Param('seatId', { schema: SeatId }) seatId: number) {
    return this.cart.add(userId, seatId)
  }

  /** `DELETE /api/carts/:userId/seats/:seatId`: releases a seat. Idempotent. */
  @Delete('seats/:seatId')
  remove(@Param('userId', { schema: UserId }) userId: string, @Param('seatId', { schema: SeatId }) seatId: number) {
    return this.cart.remove(userId, seatId)
  }
}
