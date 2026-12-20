import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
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
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  IsDateOnly,
  IsPhone,
  OptionalNotNull,
  Trim,
  TrimLowercase,
} from '../../../common/validators/validation.decorators';
import { TrusteeStatus } from '../governance.enums';

export class CreateTrusteeDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName: string;

  @ApiProperty({ example: 'Managing Trustee', maxLength: 150 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  designation: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Private; never public.',
  })
  @IsOptional()
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Private; never public.',
  })
  @IsOptional()
  @Trim()
  @IsPhone()
  phone?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Private; never public.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  address?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 150 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(150)
  occupation?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(10000)
  professionalBackground?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'A public image from the media library.',
  })
  @IsOptional()
  @IsUUID('4')
  photoMediaId?: string | null;

  @ApiProperty({ format: 'date' })
  @IsDateOnly()
  appointmentDate: string;

  @ApiPropertyOptional({ enum: TrusteeStatus, default: TrusteeStatus.Active })
  @OptionalNotNull()
  @IsEnum(TrusteeStatus)
  status?: TrusteeStatus;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;
}

export class UpdateTrusteeDto extends PatchType(CreateTrusteeDto) {}

const TRUSTEE_SORT_FIELDS = [
  'displayOrder',
  'fullName',
  'appointmentDate',
  'createdAt',
] as const;

export class ListTrusteesQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: TrusteeStatus })
  @IsOptional()
  @IsEnum(TrusteeStatus)
  status?: TrusteeStatus;

  @ApiPropertyOptional({ enum: TRUSTEE_SORT_FIELDS, default: 'displayOrder' })
  @IsOptional()
  @IsIn(TRUSTEE_SORT_FIELDS)
  sortBy: (typeof TRUSTEE_SORT_FIELDS)[number] = 'displayOrder';

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'ASC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  override sortOrder: 'ASC' | 'DESC' = 'ASC';
}

export class CreateTrusteeTermDto {
  @ApiProperty({ example: 'Trustee', maxLength: 150 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  designation: string;

  @ApiProperty({ format: 'date' })
  @IsDateOnly()
  startDate: string;

  @ApiPropertyOptional({
    format: 'date',
    nullable: true,
    type: String,
    description: 'Omit while the term is ongoing.',
  })
  @IsOptional()
  @IsDateOnly()
  endDate?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}

export class UpdateTrusteeTermDto extends PatchType(CreateTrusteeTermDto) {}
