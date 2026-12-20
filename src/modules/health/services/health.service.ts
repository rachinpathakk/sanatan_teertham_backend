import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { HealthCheckService, SequelizeHealthIndicator } from '@nestjs/terminus';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';

export type ComponentStatus = 'up' | 'down';

export interface HealthReport {
  status: 'ok';
  uptimeSeconds: number;
  timestamp: string;
  checks?: Record<string, ComponentStatus>;
}

const DB_CHECK_TIMEOUT_MS = 2000;

/**
 * Health reports intentionally contain only up/down per component — no
 * versions, hostnames or error messages — because probes are public.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly health: HealthCheckService,
    private readonly db: SequelizeHealthIndicator,
  ) {}

  liveness(): HealthReport {
    return this.baseReport();
  }

  /** Throws 503 when a dependency is down, so orchestrators stop routing traffic. */
  async readiness(): Promise<HealthReport> {
    try {
      await this.health.check([
        () => this.db.pingCheck('database', { timeout: DB_CHECK_TIMEOUT_MS }),
      ]);
      return { ...this.baseReport(), checks: { database: 'up' } };
    } catch (error) {
      // Full cause goes to logs only; the response says just "database: down".
      this.logger.warn({ err: error }, 'Readiness check failed');
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.ServiceUnavailable,
        'Service is not ready',
        {
          errors: [{ field: 'database', message: 'down' }],
        },
      );
    }
  }

  private baseReport(): HealthReport {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
