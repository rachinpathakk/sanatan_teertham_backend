import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  IsCatalogueCode,
  IsDateOnly,
  IsMoneyAmount,
  OptionalNotNull,
  QueryBoolean,
  Trim,
  TrimUppercase,
} from '../../../common/validators/validation.decorators';

/** Largest single expense accepted through the API. */
export const MAX_EXPENSE_AMOUNT = '100000000.00';

// --- categories ------------------------------------------------------------------

export class CreateExpenseCategoryDto {
  @ApiProperty({
    example: 'PRINTING',
    description: 'Upper-case code; cannot be changed later.',
  })
  @TrimUppercase()
  @IsCatalogueCode()
  @MaxLength(50)
  code: string;

  @ApiProperty({ maxLength: 100 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class UpdateExpenseCategoryDto extends PatchType(
  OmitType(CreateExpenseCategoryDto, ['code'] as const),
) {
  @ApiPropertyOptional({
    description: 'Inactive categories cannot be used for new expenses.',
  })
  @OptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

export class ListExpenseCategoriesQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  isActive?: boolean;
}

// --- expenses --------------------------------------------------------------------

export class CreateExpenseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  expenseCategoryId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      "The temple the money was spent on: counts towards that temple's spending. Omit for organisation-wide expenses.",
  })
  @IsOptional()
  @IsUUID('4')
  templeId?: string | null;

  @ApiProperty({
    maxLength: 200,
    example: 'Foundation work',
    description: 'A short description of what the money was spent on.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ example: '25000.00', type: String })
  @IsMoneyAmount({ max: MAX_EXPENSE_AMOUNT })
  amount: string;

  @ApiProperty({
    format: 'date',
    description: 'Not in the future (organisation time zone).',
  })
  @IsDateOnly()
  expenseDate: string;

  @ApiPropertyOptional({
    default: false,
    description:
      "Show the date, category, title and amount on the temple's public page. Nothing is shown while the temple's expensesPublic is off.",
  })
  @OptionalNotNull()
  @IsBoolean()
  isPublic?: boolean;
}

export class UpdateExpenseDto extends PatchType(CreateExpenseDto) {}

export class RemoveExpenseDto {
  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Why, for the audit log.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

const EXPENSE_SORT_FIELDS = ['expenseDate', 'amount', 'createdAt'] as const;

export class ListExpensesQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  expenseCategoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  templeId?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'expenseDate from (inclusive).',
  })
  @IsOptional()
  @IsDateOnly()
  dateFrom?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'expenseDate to (inclusive).',
  })
  @IsOptional()
  @IsDateOnly()
  dateTo?: string;

  @ApiPropertyOptional({ enum: EXPENSE_SORT_FIELDS, default: 'expenseDate' })
  @IsOptional()
  @IsIn(EXPENSE_SORT_FIELDS)
  sortBy: (typeof EXPENSE_SORT_FIELDS)[number] = 'expenseDate';
}
