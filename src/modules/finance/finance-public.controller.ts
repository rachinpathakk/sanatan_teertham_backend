import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../common/decorators/api-response.decorators';
import { Public } from '../../common/decorators/public.decorator';
import { ResponseMessage } from '../../common/decorators/response.decorators';
import {
  ExpensesByCategoryDto,
  ExpensesByTempleDto,
  PublicFinancePeriodDto,
  FinanceRangeQueryDto,
  FinanceYearQueryDto,
  PublicFinanceSummaryDto,
  PublicRecentDonationDto,
  PublicRecentExpenseDto,
} from './dto/finance.dto';
import { FinanceService } from './finance.service';

/**
 * Public totals only: no donor, internal or private information, and no
 * balance. Donations count once verified; expenses count only when the trust
 * chose to show them (the expense is public and its temple shows expenses).
 * Served at /v1/donations/* and, unchanged, at /v1/transparency/*.
 */
@ApiTags('Public: Donations')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Public()
// /donations is the public name (the website's Donations page); /transparency
// is the original path, kept so existing clients and links keep working.
@Controller({ path: ['donations', 'transparency'], version: '1' })
export class FinancePublicController {
  constructor(private readonly finance: FinanceService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Donations received and the expenses shown publicly, for a period',
  })
  @ApiWrappedResponse(PublicFinanceSummaryDto)
  @ResponseMessage('Financial summary retrieved successfully')
  async summary(
    @Query() query: FinanceRangeQueryDto,
  ): Promise<PublicFinanceSummaryDto> {
    const { currency, from, to, donationsReceived, recordedExpenses } =
      await this.finance.summary(query, true);
    return {
      currency,
      from,
      to,
      donationsReceived,
      publishedExpenses: recordedExpenses,
    };
  }

  @Get('monthly')
  @ApiOperation({
    summary:
      'Month-by-month donations received and public expenses for one calendar year',
  })
  @ApiWrappedResponse(PublicFinancePeriodDto, { isArray: true })
  @ResponseMessage('Monthly report retrieved successfully')
  async monthly(
    @Query() query: FinanceYearQueryDto,
  ): Promise<PublicFinancePeriodDto[]> {
    return (await this.finance.monthly(query.year, true)).map((period) =>
      PublicFinancePeriodDto.from(period),
    );
  }

  @Get('yearly')
  @ApiOperation({
    summary: 'Year-by-year donations received and public expenses',
  })
  @ApiWrappedResponse(PublicFinancePeriodDto, { isArray: true })
  @ResponseMessage('Yearly report retrieved successfully')
  async yearly(): Promise<PublicFinancePeriodDto[]> {
    return (await this.finance.yearly(true)).map((period) =>
      PublicFinancePeriodDto.from(period),
    );
  }

  @Get('expenses-by-category')
  @ApiOperation({
    summary: 'Public expenses per category (construction, maintenance, …)',
  })
  @ApiWrappedResponse(ExpensesByCategoryDto, { isArray: true })
  @ResponseMessage('Expenses by category retrieved successfully')
  expensesByCategory(
    @Query() query: FinanceRangeQueryDto,
  ): Promise<ExpensesByCategoryDto[]> {
    return this.finance.expensesByCategory(query, true);
  }

  @Get('expenses-by-temple')
  @ApiOperation({ summary: 'Public expenses per temple' })
  @ApiWrappedResponse(ExpensesByTempleDto, { isArray: true })
  @ResponseMessage('Expenses by temple retrieved successfully')
  expensesByTemple(
    @Query() query: FinanceRangeQueryDto,
  ): Promise<ExpensesByTempleDto[]> {
    return this.finance.expensesByTemple(query, true);
  }

  @Get('recent-donations')
  @ApiOperation({
    summary:
      'The latest verified donations: amount and date only, never who gave',
  })
  @ApiWrappedResponse(PublicRecentDonationDto, { isArray: true })
  @ResponseMessage('Recent donations retrieved successfully')
  recentDonations(): Promise<PublicRecentDonationDto[]> {
    return this.finance.recentDonations();
  }

  @Get('recent-expenses')
  @ApiOperation({
    summary:
      'The latest public expenses: what, where, when and how much (no vendor or payment data)',
  })
  @ApiWrappedResponse(PublicRecentExpenseDto, { isArray: true })
  @ResponseMessage('Recent expenses retrieved successfully')
  recentExpenses(): Promise<PublicRecentExpenseDto[]> {
    return this.finance.recentExpenses();
  }
}
