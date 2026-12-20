import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../common/decorators/api-response.decorators';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../common/decorators/response.decorators';
import { PermissionCode } from '../../common/enums/permission.enum';
import {
  ExpensesByCategoryDto,
  ExpensesByTempleDto,
  FinancePeriodDto,
  FinanceRangeQueryDto,
  FinanceSummaryDto,
  FinanceYearQueryDto,
} from './dto/finance.dto';
import { FinanceService } from './finance.service';

@ApiTags('Admin: Finance')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/finance', version: '1' })
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('summary')
  @RequirePermissions(PermissionCode.FinanceRead)
  @ApiOperation({
    summary:
      'Finance dashboard: received donations, recorded expenses and the recorded accounting balance',
    description:
      'Balance = SUCCESS donations − recorded expenses (a recorded accounting balance, not a bank balance). ' +
      'Pending and failed donations and event revenue are shown separately and never included.',
  })
  @ApiWrappedResponse(FinanceSummaryDto)
  @ResponseMessage('Finance summary retrieved successfully')
  summary(@Query() query: FinanceRangeQueryDto): Promise<FinanceSummaryDto> {
    return this.finance.summary(query);
  }

  @Get('monthly')
  @RequirePermissions(PermissionCode.FinanceRead)
  @ApiOperation({ summary: 'Month-by-month totals for one calendar year' })
  @ApiWrappedResponse(FinancePeriodDto, { isArray: true })
  @ResponseMessage('Monthly finance report retrieved successfully')
  monthly(@Query() query: FinanceYearQueryDto): Promise<FinancePeriodDto[]> {
    return this.finance.monthly(query.year);
  }

  @Get('yearly')
  @RequirePermissions(PermissionCode.FinanceRead)
  @ApiOperation({ summary: 'Year-by-year totals' })
  @ApiWrappedResponse(FinancePeriodDto, { isArray: true })
  @ResponseMessage('Yearly finance report retrieved successfully')
  yearly(): Promise<FinancePeriodDto[]> {
    return this.finance.yearly();
  }

  @Get('expenses-by-category')
  @RequirePermissions(PermissionCode.FinanceRead)
  @ApiOperation({ summary: 'Expenses per category' })
  @ApiWrappedResponse(ExpensesByCategoryDto, { isArray: true })
  @ResponseMessage('Expenses by category retrieved successfully')
  expensesByCategory(
    @Query() query: FinanceRangeQueryDto,
  ): Promise<ExpensesByCategoryDto[]> {
    return this.finance.expensesByCategory(query);
  }

  @Get('expenses-by-temple')
  @RequirePermissions(PermissionCode.FinanceRead)
  @ApiOperation({
    summary:
      'Expenses per temple (each expense counts for the temple it is tagged with)',
  })
  @ApiWrappedResponse(ExpensesByTempleDto, { isArray: true })
  @ResponseMessage('Expenses by temple retrieved successfully')
  expensesByTemple(
    @Query() query: FinanceRangeQueryDto,
  ): Promise<ExpensesByTempleDto[]> {
    return this.finance.expensesByTemple(query);
  }
}
