import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';

import { HealthController } from './controllers/health.controller';
import { HealthService } from './services/health.service';

@Module({
  // Failures are reported through our own 503 response; Terminus' own error
  // logging would duplicate it (and include driver messages).
  imports: [TerminusModule.forRoot({ logger: false })],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
