import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

import { IsDateOnly } from '../../../common/validators/validation.decorators';

export class FinanceRangeQueryDto {
  @ApiPropertyOptional({
    format: 'date',
    description:
      'From this calendar date (inclusive, organisation time zone). Omit for all time.',
  })
  @IsOptional()
  @IsDateOnly()
  from?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'To this calendar date (inclusive, organisation time zone).',
  })
  @IsOptional()
  @IsDateOnly()
  to?: string;
}

export class FinanceYearQueryDto {
  @ApiPropertyOptional({
    example: 2026,
    description:
      'Calendar year (organisation time zone); default the current year.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class AmountCountDto {
  @ApiProperty({ example: 12 }) count: number;
  @ApiProperty({ example: '150000.00' }) total: string;
}

export class FinanceSummaryDto {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiPropertyOptional({ format: 'date', nullable: true, type: String }) from:
    string | null;
  @ApiPropertyOptional({ format: 'date', nullable: true, type: String }) to:
    string | null;

  @ApiProperty({
    type: AmountCountDto,
    description: 'SUCCESS donations, by the date the money was received.',
  })
  donationsReceived: AmountCountDto;

  @ApiProperty({
    type: AmountCountDto,
    description: 'Recorded expenses, by expense date.',
  })
  recordedExpenses: AmountCountDto;

  @ApiProperty({
    example: '50000.00',
    description:
      'donationsReceived − recordedExpenses. A RECORDED ACCOUNTING BALANCE of the common pool as entered in this ' +
      'system, not a bank balance. Pending/failed donations and event revenue are excluded.',
  })
  recordedAccountingBalance: string;

  @ApiProperty({
    type: AmountCountDto,
    description: 'PENDING donations (not counted), by donation date.',
  })
  donationsPending: AmountCountDto;

  @ApiProperty({
    type: AmountCountDto,
    description: 'FAILED donations (not counted), by donation date.',
  })
  donationsFailed: AmountCountDto;

  @ApiProperty({
    type: AmountCountDto,
    description:
      'Verified event ticket payments. Reported separately; never part of donations or the balance.',
  })
  eventRevenue: AmountCountDto;
}

export class FinancePeriodDto {
  @ApiProperty({ example: 2026 }) year: number;
  @ApiPropertyOptional({ example: 4, description: '1–12 (monthly view only).' })
  month?: number;
  @ApiProperty({ type: AmountCountDto }) donationsReceived: AmountCountDto;
  @ApiProperty({ type: AmountCountDto }) recordedExpenses: AmountCountDto;
  @ApiProperty({
    example: '5000.00',
    description: 'donationsReceived − recordedExpenses for the period.',
  })
  net: string;
  @ApiProperty({ type: AmountCountDto }) eventRevenue: AmountCountDto;
}

export class ExpensesByCategoryDto {
  @ApiProperty({ format: 'uuid' }) categoryId: string;
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty() count: number;
  @ApiProperty({ example: '12000.00' }) total: string;
}

export class ExpensesByTempleDto {
  @ApiProperty({ format: 'uuid' }) templeId: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty() count: number;
  @ApiProperty({ example: '12000.00' }) total: string;
}

/** The public view of the summary: verified donations, and the expenses the trust chose to show. */
export class PublicFinanceSummaryDto {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiPropertyOptional({ format: 'date', nullable: true, type: String }) from:
    string | null;
  @ApiPropertyOptional({ format: 'date', nullable: true, type: String }) to:
    string | null;
  @ApiProperty({
    type: AmountCountDto,
    description: 'Verified donations, by the date the money was received.',
  })
  donationsReceived: AmountCountDto;
  @ApiProperty({
    type: AmountCountDto,
    description:
      'Only the expenses the trust chose to show publicly, by expense date.',
  })
  publishedExpenses: AmountCountDto;
}

/** One month or year of the public view. */
export class PublicFinancePeriodDto {
  @ApiProperty({ example: 2026 }) year: number;
  @ApiPropertyOptional({ example: 4, description: '1–12 (monthly view only).' })
  month?: number;
  @ApiProperty({ type: AmountCountDto }) donationsReceived: AmountCountDto;
  @ApiProperty({
    type: AmountCountDto,
    description: 'Only the expenses the trust chose to show publicly.',
  })
  publishedExpenses: AmountCountDto;

  static from(period: FinancePeriodDto): PublicFinancePeriodDto {
    return Object.assign(new PublicFinancePeriodDto(), {
      year: period.year,
      ...(period.month === undefined ? {} : { month: period.month }),
      donationsReceived: period.donationsReceived,
      publishedExpenses: period.recordedExpenses,
    });
  }
}

/** One recent verified donation, for the public page: amount and date only (no donor, reference or payment data). */
export class PublicRecentDonationDto {
  @ApiProperty({ example: '501.00' }) amount: string;
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({
    format: 'date',
    description:
      'The day the money was received, in the organisation time zone.',
  })
  receivedOn: string;
}

/** One recent public expense: what it was for, where, when and how much (no vendor, invoice or payment data). */
export class PublicRecentExpenseDto {
  @ApiProperty() title: string;
  @ApiProperty() category: string;
  @ApiPropertyOptional({ nullable: true, type: String }) templeName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) templeSlug:
    string | null;
  @ApiProperty({ example: '12000.00' }) amount: string;
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({ format: 'date' }) expenseDate: string;
}
