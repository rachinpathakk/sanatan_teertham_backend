import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  IsCatalogueCode,
  IsDateOnly,
  IsMoneyAmount,
  IsPhone,
  IsSlug,
  OptionalNotNull,
  Trim,
  TrimLowercase,
  TrimUppercase,
} from '../../../common/validators/validation.decorators';
import {
  DevelopmentStatus,
  OperationalStatus,
  TemplePhase,
  TempleView,
} from '../temples.enums';

/**
 * A new temple. Only the name is required: the trust registers a
 * temple once its land is purchased and legally verified (done outside this
 * system). The two statuses are independent; they default to
 * LAND_PURCHASED / NOT_OPEN. An existing temple can be added as COMPLETED / OPEN.
 */
export class CreateTempleDto {
  @ApiProperty({ example: 'Sri Rama Temple', maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    example: 'sri-rama-temple',
    description: 'Generated from the name when omitted.',
  })
  @IsOptional()
  @TrimLowercase()
  @IsSlug()
  @MaxLength(200)
  slug?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 500,
    description: 'One or two sentences for temple cards.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  shortDescription?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(20000)
  description?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  addressLine1?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  addressLine2?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  district?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @ApiPropertyOptional({
    example: 'India',
    maxLength: 100,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  country?: string | null;

  @ApiPropertyOptional({ maxLength: 20, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @ApiPropertyOptional({
    example: 26.7956,
    nullable: true,
    type: Number,
    description: 'Give both coordinates or neither.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: 82.1943, nullable: true, type: Number })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsPhone()
  contactPhone?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  contactEmail?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'A public image from the media library.',
  })
  @IsOptional()
  @IsUUID('4')
  mainImageMediaId?: string | null;

  @ApiPropertyOptional({
    default: 0,
    description: 'Lower numbers first in the homepage sliders.',
  })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;

  @ApiPropertyOptional({
    enum: DevelopmentStatus,
    default: DevelopmentStatus.LandPurchased,
    description:
      'How far the building work is. Any status can be given; ON_HOLD and UNDER_RENOVATION need an explanation. Later changes: POST /:id/development-status.',
  })
  @OptionalNotNull()
  @IsEnum(DevelopmentStatus)
  developmentStatus?: DevelopmentStatus;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 2000,
    description:
      'What is happening, shown publicly. Required for ON_HOLD and UNDER_RENOVATION.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  statusDescription?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description:
      'Since when, shown publicly; not in the future. Required for ON_HOLD and UNDER_RENOVATION. For COMPLETED: the completion date.',
  })
  @IsOptional()
  @IsDateOnly()
  statusEffectiveDate?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description:
      'When it is expected to end or reopen, shown publicly. Not for COMPLETED.',
  })
  @IsOptional()
  @IsDateOnly()
  statusExpectedDate?: string | null;

  @ApiPropertyOptional({
    enum: OperationalStatus,
    default: OperationalStatus.NotOpen,
    description:
      'Whether visitors can come. A closed status needs closureReason. Later changes: POST /:id/visitor-status.',
  })
  @OptionalNotNull()
  @IsEnum(OperationalStatus)
  operationalStatus?: OperationalStatus;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 1000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  closureReason?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  closedSince?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description: 'Only for TEMPORARILY_CLOSED.',
  })
  @IsOptional()
  @IsDateOnly()
  expectedReopeningDate?: string | null;
}

/**
 * The basic record (temples.manage). The statuses change through their own
 * audited endpoints, the plan through PATCH /:id/development-plan and the
 * budget through PUT /:id/budget.
 */
export class UpdateTempleDto extends PatchType(
  OmitType(CreateTempleDto, [
    'developmentStatus',
    'statusDescription',
    'statusEffectiveDate',
    'statusExpectedDate',
    'operationalStatus',
    'closureReason',
    'closedSince',
    'expectedReopeningDate',
  ] as const),
) {}

/** The development plan (temple_development.manage). Omitted fields are unchanged; null clears. */
export class UpdateDevelopmentPlanDto {
  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 5000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  vision?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 5000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  mission?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 5000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  purpose?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 10000,
    description: 'Free text; one objective per line works well.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(10000)
  objectives?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 20000,
    description:
      'What will be built and how: planned development and construction details.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(20000)
  developmentPlan?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  plannedStartDate?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  expectedCompletionDate?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'An active staff user with temple_progress.manage who leads the development.',
  })
  @IsOptional()
  @IsUUID('4')
  developmentManagerId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Administrative only; never public.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(20000)
  internalNotes?: string | null;
}

const MAX_BUDGET = '999999999999.99';

/**
 * The budget the trust assigned to the temple, and what the public sees (PUT:
 * omitted values are cleared or switched off). Nothing about money is public
 * unless it is switched on here. Amounts are in the organisation currency.
 * Spending is never entered here (it is the sum of the temple's expenses), and
 * donations never change a budget.
 */
export class SetTempleBudgetDto {
  @ApiPropertyOptional({
    example: '2500000.00',
    nullable: true,
    type: String,
    description: 'The total the trust assigned. Null clears it.',
  })
  @IsOptional()
  @IsMoneyAmount({ max: MAX_BUDGET })
  assignedBudget?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 5000,
    description: 'What the budget is for. Shown publicly with the budget.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  budgetDescription?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description: 'Needs assignedBudget; not in the future. Default today.',
  })
  @IsOptional()
  @IsDateOnly()
  budgetAssignedOn?: string | null;

  @ApiPropertyOptional({
    default: false,
    description: 'Show the assigned budget on the public temple page.',
  })
  @OptionalNotNull()
  @IsBoolean()
  budgetPublic?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'Also show what remains (assigned budget minus all expenses). Needs budgetPublic.',
  })
  @OptionalNotNull()
  @IsBoolean()
  remainingBudgetPublic?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'Show the expenses marked isPublic on the public temple page. Off: no expense is shown.',
  })
  @OptionalNotNull()
  @IsBoolean()
  expensesPublic?: boolean;
}

export class ChangeDevelopmentStatusDto {
  @ApiProperty({ enum: DevelopmentStatus })
  @IsEnum(DevelopmentStatus)
  status: DevelopmentStatus;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 2000,
    description:
      'What is happening, shown publicly. Required for ON_HOLD and UNDER_RENOVATION.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description:
      'Since when, shown publicly; not in the future. Required for ON_HOLD and UNDER_RENOVATION. Otherwise today when omitted. For COMPLETED: the completion date.',
  })
  @IsOptional()
  @IsDateOnly()
  effectiveDate?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description:
      'When it is expected to end or reopen, shown publicly. Not for COMPLETED.',
  })
  @IsOptional()
  @IsDateOnly()
  expectedDate?: string | null;
}

/**
 * Visitor availability. TEMPORARILY_CLOSED and PERMANENTLY_CLOSED need a
 * closure reason (shown publicly); expectedReopeningDate is only for a
 * temporary closure. Opening, or NOT_OPEN, clears the closure details.
 */
export class ChangeVisitorStatusDto {
  @ApiProperty({ enum: OperationalStatus })
  @IsEnum(OperationalStatus)
  status: OperationalStatus;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Required for a closed status; shown publicly.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  closureReason?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Closed since (closed statuses); defaults to today.',
  })
  @IsOptional()
  @IsDateOnly()
  closedSince?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'TEMPORARILY_CLOSED only; not before closedSince.',
  })
  @IsOptional()
  @IsDateOnly()
  expectedReopeningDate?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Internal note kept in the history.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** Filters shared by the admin and public listings. */
class TempleFiltersDto extends SearchQueryDto {
  @ApiPropertyOptional({
    enum: TempleView,
    description:
      'under-development: every status but COMPLETED. completed: COMPLETED. open: open for visitors. temporarily-closed: TEMPORARILY_CLOSED. ANDed with the status filters.',
  })
  @IsOptional()
  @IsEnum(TempleView)
  view?: TempleView;

  @ApiPropertyOptional({ enum: DevelopmentStatus })
  @IsOptional()
  @IsEnum(DevelopmentStatus)
  developmentStatus?: DevelopmentStatus;

  @ApiPropertyOptional({
    enum: OperationalStatus,
    description: 'Visitor availability.',
  })
  @IsOptional()
  @IsEnum(OperationalStatus)
  operationalStatus?: OperationalStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  district?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({
    example: 'GAUSHALA',
    description: 'Only temples where this facility is ACTIVE.',
  })
  @IsOptional()
  @TrimUppercase()
  @IsCatalogueCode()
  facility?: string;
}

const TEMPLE_SORT_FIELDS = [
  'name',
  'createdAt',
  'updatedAt',
  'displayOrder',
  'expectedCompletionDate',
] as const;

export class ListTemplesQueryDto extends TempleFiltersDto {
  @ApiPropertyOptional({
    enum: PublicationStatus,
    description:
      'Temples are public as soon as they are created (PUBLISHED). ARCHIVED only appears on hidden records of earlier versions.',
  })
  @IsOptional()
  @IsEnum(PublicationStatus)
  publicationStatus?: PublicationStatus;

  @ApiPropertyOptional({ enum: TEMPLE_SORT_FIELDS, default: 'name' })
  @IsOptional()
  @IsIn(TEMPLE_SORT_FIELDS)
  sortBy: (typeof TEMPLE_SORT_FIELDS)[number] = 'name';
}

/** Public listing: only published temples, so no publication filter. */
export class PublicListTemplesQueryDto extends TempleFiltersDto {
  @ApiPropertyOptional({
    enum: TemplePhase,
    deprecated: true,
    description:
      'Deprecated alias of view: upcoming = under-development, completed = completed. Ignored when view is given.',
  })
  @IsOptional()
  @IsEnum(TemplePhase)
  phase?: TemplePhase;

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'ASC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  override sortOrder: 'ASC' | 'DESC' = 'ASC';
}
