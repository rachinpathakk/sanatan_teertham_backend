import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import {
  IsCatalogueCode,
  OptionalNotNull,
  Trim,
  TrimUppercase,
} from '../../../common/validators/validation.decorators';
import { DesignPrincipleStatus } from '../temple-development.enums';

export class CreateDesignPrincipleDto {
  @ApiProperty({
    example: 'NATURAL_LIGHT',
    description: 'Stable code; cannot be changed later.',
  })
  @TrimUppercase()
  @IsCatalogueCode()
  code: string;

  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ maxLength: 5000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  description: string;

  @ApiPropertyOptional({
    enum: DesignPrincipleStatus,
    default: DesignPrincipleStatus.Active,
  })
  @OptionalNotNull()
  @IsEnum(DesignPrincipleStatus)
  status?: DesignPrincipleStatus;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(100000)
  displayOrder?: number;
}

export class UpdateDesignPrincipleDto extends PatchType(
  OmitType(CreateDesignPrincipleDto, ['code'] as const),
) {}

export class ListDesignPrinciplesQueryDto {
  @ApiPropertyOptional({ enum: DesignPrincipleStatus })
  @IsOptional()
  @IsEnum(DesignPrincipleStatus)
  status?: DesignPrincipleStatus;
}
