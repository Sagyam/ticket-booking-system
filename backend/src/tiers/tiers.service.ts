import { Inject, Injectable } from '@nestjs/common'
import type pg from 'pg'
import { PG_POOL } from '../database/database.module.js'

/** A ticket tier with live availability. */
export interface TierView {
  code: string
  name: string
  priceCents: number
  remaining: number
}

@Injectable()
export class TiersService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** All tiers, most expensive first. Expired holds count as remaining. */
  async findAll(): Promise<TierView[]> {
    const { rows } = await this.pool.query<TierView>(`
      SELECT t.code,
             t.name,
             t.price_cents AS "priceCents",
             count(k.id)::int AS remaining
      FROM tiers t
      LEFT JOIN tickets k
        ON k.tier_code = t.code
       AND k.status <> 'sold'
       AND (k.status = 'available' OR k.held_until < now())
      GROUP BY t.code
      ORDER BY t.price_cents DESC, t.code`)
    return rows
  }
}
