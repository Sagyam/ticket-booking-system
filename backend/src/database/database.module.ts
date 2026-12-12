import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common'
import pg from 'pg'

/** Injection token for the shared `pg.Pool`. */
export const PG_POOL = Symbol('PG_POOL')

/** Provides one Postgres pool app-wide and closes it on shutdown. */
@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: () => new pg.Pool({ connectionString: process.env.DATABASE_URL }),
    },
  ],
  exports: [PG_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  onApplicationShutdown() {
    return this.pool.end()
  }
}
