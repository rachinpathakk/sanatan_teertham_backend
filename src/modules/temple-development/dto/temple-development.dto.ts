import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  IsDateOnly,
  OptionalNotNull,
  Trim,
} from '../../../common/validators/validation.decorators';
import {
  MilestoneStatus,
  TempleComponentCategory,
  TempleComponentStatus,
  TEMPLE_UPDATE_INPUT_CATEGORIES,
  TempleUpdateCategory,
} from '../temple-development.enums';

// --- milestones -----------------------------------------------------------------

export class CreateMilestoneDto {
  @ApiProperty({ example: 'Foundation laid', maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  plannedDate?: string | null;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description: 'Required for COMPLETED; not in the future.',
  })
  @IsOptional()
  @IsDateOnly()
  actualDate?: string | null;

  @ApiPropertyOptional({
    enum: MilestoneStatus,
    default: MilestoneStatus.Pending,
  })
  @OptionalNotNull()
  @IsEnum(MilestoneStatus)
  status?: MilestoneStatus;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    nullable: true,
    type: Number,
    description:
      "Set by admins; never derived from the temple's development status.",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  completionPercentage?: number | null;

  @ApiPropertyOptional({
    default: true,
    description: 'Show on the public temple page.',
  })
  @OptionalNotNull()
  @IsBoolean()
  isPublic?: boolean;
}

export class UpdateMilestoneDto extends PatchType(CreateMilestoneDto) {}

export class ReorderMilestonesDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Every milestone id of the temple, in the new order (displayOrder becomes 0, 1, 2...).',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  milestoneIds: string[];
}

// --- development scope (components) ------------------------------------------------

export class CreateTempleComponentDto {
  @ApiProperty({ example: 'Garbhagriha (sanctum)', maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 5000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ enum: TempleComponentCategory })
  @IsEnum(TempleComponentCategory)
  category: TempleComponentCategory;

  @ApiPropertyOptional({
    enum: TempleComponentStatus,
    default: TempleComponentStatus.Planned,
  })
  @OptionalNotNull()
  @IsEnum(TempleComponentStatus)
  status?: TempleComponentStatus;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;

  @ApiPropertyOptional({ default: true })
  @OptionalNotNull()
  @IsBoolean()
  isPublic?: boolean;
}

export class UpdateTempleComponentDto extends PatchType(
  CreateTempleComponentDto,
) {}

// --- progress updates ------------------------------------------------------------------

export class CreateTempleUpdateDto {
  @ApiProperty({ example: 'Boundary wall completed', maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ maxLength: 20000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  description: string;

  @ApiProperty({
    format: 'date',
    description: 'The date the update reports on; not in the future.',
  })
  @IsDateOnly()
  updateDate: string;

  @ApiPropertyOptional({
    enum: TEMPLE_UPDATE_INPUT_CATEGORIES,
    default: TempleUpdateCategory.GeneralUpdate,
  })
  @OptionalNotNull()
  @IsIn(TEMPLE_UPDATE_INPUT_CATEGORIES)
  category?: TempleUpdateCategory;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'A milestone of the same temple.',
  })
  @IsOptional()
  @IsUUID('4')
  milestoneId?: string | null;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    nullable: true,
    type: Number,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercentage?: number | null;
}

export class UpdateTempleUpdateDto extends PatchType(CreateTempleUpdateDto) {}

export class UpdateMediaItemDto {
  @ApiProperty({
    format: 'uuid',
    description: 'A public image or video from the media library.',
  })
  @IsUUID('4')
  mediaId: string;

  @ApiPropertyOptional({ maxLength: 300, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  caption?: string | null;
}

export class SetUpdateMediaDto {
  @ApiProperty({
    type: [UpdateMediaItemDto],
    maxItems: 20,
    description: 'Replaces the attached images and videos, in display order.',
  })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique((item: UpdateMediaItemDto) => item.mediaId)
  @ValidateNested({ each: true })
  @Type(() => UpdateMediaItemDto)
  items: UpdateMediaItemDto[];
}

/** Public listing of a temple's published updates. */
export class PublicListTempleUpdatesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TempleUpdateCategory })
  @IsOptional()
  @IsEnum(TempleUpdateCategory)
  category?: TempleUpdateCategory;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only updates about this milestone.',
  })
  @IsOptional()
  @IsUUID('4')
  milestoneId?: string;
}

export class ListTempleUpdatesQueryDto extends PublicListTempleUpdatesQueryDto {
  @ApiPropertyOptional({ enum: PublicationStatus })
  @IsOptional()
  @IsEnum(PublicationStatus)
  publicationStatus?: PublicationStatus;
}

// --- design principles linked to a temple -------------------------------------------

export class TempleDesignPrincipleItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  designPrincipleId: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'How the temple applies the principle.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}

export class SetTempleDesignPrinciplesDto {
  @ApiProperty({
    type: [TempleDesignPrincipleItemDto],
    maxItems: 50,
    description: 'Replaces the linked principles.',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique((item: TempleDesignPrincipleItemDto) => item.designPrincipleId)
  @ValidateNested({ each: true })
  @Type(() => TempleDesignPrincipleItemDto)
  items: TempleDesignPrincipleItemDto[];
}
