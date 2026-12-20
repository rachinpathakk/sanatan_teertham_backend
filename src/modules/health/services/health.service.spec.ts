import { Logger } from '@nestjs/common';
import type {
  HealthCheckService,
  SequelizeHealthIndicator,
} from '@nestjs/terminus';

import { ErrorCode } from '../../../common/constants/error-codes';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const health = { check: jest.fn() };
  const db = { pingCheck: jest.fn() };
  const service = new HealthService(
    health as unknown as HealthCheckService,
    db as unknown as SequelizeHealthIndicator,
  );

  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('liveness reports uptime without checking dependencies', () => {
    expect(service.liveness()).toEqual({
      status: 'ok',
      uptimeSeconds: expect.any(Number),
      timestamp: expect.any(String),
    });
    expect(health.check).not.toHaveBeenCalled();
  });

  it('readiness reports the database as up', async () => {
    health.check.mockResolvedValue({ status: 'ok' });
    await expect(service.readiness()).resolves.toMatchObject({
      status: 'ok',
      checks: { database: 'up' },
    });
  });

  it('readiness fails with 503 and no internal details when the database is down', async () => {
    health.check.mockRejectedValue(
      new Error('connect ECONNREFUSED 10.1.2.3:5432'),
    );

    const error = await service.readiness().catch((e: unknown) => e);

    expect(error).toMatchObject({
      errorCode: ErrorCode.ServiceUnavailable,
      status: 503,
    });
    expect(JSON.stringify((error as { errors: unknown }).errors)).not.toContain(
      '10.1.2.3',
    );
    expect(warnSpy).toHaveBeenCalled();
  });
});
