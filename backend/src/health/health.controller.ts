import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common'
import type pg from 'pg'
import { PG_POOL } from '../database/database.module.js'

/** Liveness + database reachability, used by the compose healthcheck. */
@Controller('health')
export class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** `GET /api/health`: 200 if the database answers, else 503. */
  @Get()
  async check() {
    try {
      await this.pool.query('SELECT 1')
      return { status: 'ok' }
    } catch {
      throw new ServiceUnavailableException('Database unreachable')
    }
  }
}
