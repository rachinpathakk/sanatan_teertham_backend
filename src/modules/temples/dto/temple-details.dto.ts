import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import {
  IsCatalogueCode,
  IsDateOnly,
  IsTimeOfDay,
  OptionalNotNull,
  QueryBoolean,
  Trim,
  TrimUppercase,
} from '../../../common/validators/validation.decorators';
import {
  ActivityType,
  FacilityAvailability,
  FacilityCategory,
  PolicyCategory,
  PolicyStatus,
  RecurrenceType,
  ScheduleStatus,
} from '../temples.enums';

// --- facility catalogue ------------------------------------------------------

export class CreateFacilityDto {
  @ApiProperty({
    example: 'LIBRARY',
    description: 'Stable code; cannot be changed later.',
  })
  @TrimUppercase()
  @IsCatalogueCode()
  code: string;

  @ApiProperty({ example: 'Library', maxLength: 150 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({ enum: FacilityCategory })
  @IsEnum(FacilityCategory)
  category: FacilityCategory;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;
}

export class UpdateFacilityDto extends PatchType(
  OmitType(CreateFacilityDto, ['code'] as const),
) {}

export class ListFacilitiesQueryDto {
  @ApiPropertyOptional({ enum: FacilityCategory })
  @IsOptional()
  @IsEnum(FacilityCategory)
  category?: FacilityCategory;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  isActive?: boolean;
}

// --- facilities at a temple --------------------------------------------------

export class AddTempleFacilityDto {
  @ApiProperty({
    format: 'uuid',
    description: 'A facility from the catalogue.',
  })
  @IsUUID('4')
  facilityId: string;

  @ApiPropertyOptional({
    enum: FacilityAvailability,
    default: FacilityAvailability.Planned,
  })
  @IsOptional()
  @IsEnum(FacilityAvailability)
  availabilityStatus?: FacilityAvailability;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({
    example: 'Daily 06:00-12:00, 16:00-21:00',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  operatingHours?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000000)
  capacity?: number | null;

  @ApiPropertyOptional({ example: '2027-01-14', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  startDate?: string | null;
}

export class UpdateTempleFacilityDto extends PatchType(
  OmitType(AddTempleFacilityDto, ['facilityId'] as const),
) {}

// --- policies ------------------------------------------------------------------

export class CreateTemplePolicyDto {
  @ApiProperty({ example: 'Mobile phones', maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({
    example: 'Please switch off mobile phones inside the sanctum.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  description: string;

  @ApiProperty({ enum: PolicyCategory })
  @IsEnum(PolicyCategory)
  policyCategory: PolicyCategory;

  @ApiPropertyOptional({ enum: PolicyStatus, default: PolicyStatus.Active })
  @IsOptional()
  @IsEnum(PolicyStatus)
  status?: PolicyStatus;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  effectiveFrom?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;
}

export class UpdateTemplePolicyDto extends PatchType(CreateTemplePolicyDto) {}

// --- recurring schedules -------------------------------------------------------

export class CreateTempleScheduleDto {
  @ApiProperty({ example: 'Weekly bhajan sandhya', maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ enum: ActivityType })
  @IsEnum(ActivityType)
  activityType: ActivityType;

  @ApiProperty({ enum: RecurrenceType })
  @IsEnum(RecurrenceType)
  recurrenceType: RecurrenceType;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 7,
    nullable: true,
    type: Number,
    description:
      'ISO weekday (1 = Monday). Required for WEEKLY, omitted for DAILY.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek?: number | null;

  @ApiProperty({ example: '18:30', description: 'Local time at the temple.' })
  @IsTimeOfDay()
  startTime: string;

  @ApiPropertyOptional({ example: '20:00', nullable: true, type: String })
  @IsOptional()
  @IsTimeOfDay()
  endTime?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Facility where it takes place.',
  })
  @IsOptional()
  @IsUUID('4')
  facilityId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  validFrom?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  validUntil?: string | null;

  @ApiPropertyOptional({ enum: ScheduleStatus, default: ScheduleStatus.Active })
  @IsOptional()
  @IsEnum(ScheduleStatus)
  status?: ScheduleStatus;
}

export class UpdateTempleScheduleDto extends PatchType(
  CreateTempleScheduleDto,
) {}

// --- gallery (photos and videos) ------------------------------------------------

/**
 * A photo or video of the temple's one gallery: of the temple itself, of one
 * facility or about one visitor rule.
 */
export class AddTempleMediaDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'A public file of the media library (POST /admin/media or /admin/media/videos).',
  })
  @IsUUID('4')
  mediaId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'Show it on this facility of the temple (the id of the temple-facility link).',
  })
  @IsOptional()
  @IsUUID('4')
  templeFacilityId?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Show it on this visitor rule of the temple.',
  })
  @IsOptional()
  @IsUUID('4')
  templePolicyId?: string | null;

  @ApiPropertyOptional({ maxLength: 300, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  caption?: string | null;

  @ApiPropertyOptional({
    description: 'Lower numbers first. Default: after the last item.',
  })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'Shown on the public temple page.',
  })
  @OptionalNotNull()
  @IsBoolean()
  isPublic?: boolean;
}

export class UpdateTempleMediaDto extends PatchType(
  OmitType(AddTempleMediaDto, ['mediaId'] as const),
) {}

/** The gallery of the temple itself, in its new order. */
export class ReorderTempleMediaDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Every gallery item of the temple itself (not of its facilities or rules), in the new order.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  itemIds: string[];
}
