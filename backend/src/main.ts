import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import type pg from 'pg'
import { AppModule } from './app.module.js'
import { PG_POOL } from './database/database.module.js'
import { initDatabase } from './database/setup.js'

const app = await NestFactory.create(AppModule)
app.setGlobalPrefix('api')
app.enableShutdownHooks()
app.getHttpAdapter().getInstance().disable('x-powered-by')

if (await initDatabase(app.get<pg.Pool>(PG_POOL))) console.log('Database initialized with seed data')

await app.listen(Number(process.env.PORT ?? 3000))
