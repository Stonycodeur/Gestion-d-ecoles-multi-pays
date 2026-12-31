import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Pool } from 'pg';
import { Public } from './core/auth.guard';
import { poolConfig } from './core/db-config';

@Controller('health')
export class HealthController {
  private pool?: Pool;
  @Public() @Get() check() { return { status: 'ok', service: 'api', time: new Date().toISOString() }; }
  /** Readiness: answers 200 only when the database replies. Use this path as the host's health check so a stuck API is restarted. */
  @Public() @Get('ready') async ready() {
    if (!process.env.DATABASE_URL) return { status: 'ok', database: 'not configured (sandbox)', time: new Date().toISOString() };
    try {
      this.pool ??= new Pool({ ...poolConfig(), max: 1, connectionTimeoutMillis: 4000 });
      await this.pool.query('SELECT 1');
      return { status: 'ok', database: 'up', time: new Date().toISOString() };
    } catch { throw new ServiceUnavailableException({ status: 'degraded', database: 'down' }); }
  }
}
