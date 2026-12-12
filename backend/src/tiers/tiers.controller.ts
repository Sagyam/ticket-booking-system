import { Controller, Get } from '@nestjs/common'
import { TiersService } from './tiers.service.js'

@Controller('tiers')
export class TiersController {
  constructor(private readonly tiers: TiersService) {}

  /** `GET /api/tiers`: every tier with price and remaining count. */
  @Get()
  findAll() {
    return this.tiers.findAll()
  }
}
