import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { ApiErrorResponses } from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { HealthService, type HealthReport } from '../services/health.service';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Overall health: application uptime and database connectivity',
  })
  @ApiErrorResponses(HttpStatus.SERVICE_UNAVAILABLE)
  @ResponseMessage('Service is healthy')
  check(): Promise<HealthReport> {
    return this.healthService.readiness();
  }

  @Get('live')
  @ApiOperation({
    summary: 'Liveness probe: the process is running (no dependency checks)',
  })
  @ResponseMessage('Service is alive')
  live(): HealthReport {
    return this.healthService.liveness();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe: the service can accept traffic' })
  @ApiErrorResponses(HttpStatus.SERVICE_UNAVAILABLE)
  @ResponseMessage('Service is ready')
  ready(): Promise<HealthReport> {
    return this.healthService.readiness();
  }
}
