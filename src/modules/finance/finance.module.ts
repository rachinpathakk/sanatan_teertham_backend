import { Module } from '@nestjs/common';

import { FinanceController } from './finance.controller';
import { FinancePublicController } from './finance-public.controller';
import { FinanceService } from './finance.service';

/** Read-only finance reports: admin (finance.read) and public transparency totals. */
@Module({
  controllers: [FinanceController, FinancePublicController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
