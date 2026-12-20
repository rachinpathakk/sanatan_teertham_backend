import { Global, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { AuditLogsController } from './controllers/audit-logs.controller';
import { AuditLog } from './models/audit-log.model';
import { AuditService } from './services/audit.service';

/** Global: every feature module records its changes through AuditService. */
@Global()
@Module({
  imports: [SequelizeModule.forFeature([AuditLog])],
  controllers: [AuditLogsController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
