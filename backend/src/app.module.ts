import { Module } from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import { BookingsModule } from './bookings/bookings.module.js'
import { CartModule } from './cart/cart.module.js'
import { HttpExceptionFilter } from './common/http-exception.filter.js'
import { validationPipe } from './common/validation.pipe.js'
import { DatabaseModule } from './database/database.module.js'
import { DocsController } from './docs/docs.controller.js'
import { HealthController } from './health/health.controller.js'
import { TiersModule } from './tiers/tiers.module.js'

@Module({
  imports: [DatabaseModule, TiersModule, CartModule, BookingsModule],
  controllers: [HealthController, DocsController],
  providers: [
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
