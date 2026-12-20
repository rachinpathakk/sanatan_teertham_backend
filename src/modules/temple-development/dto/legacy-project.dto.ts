import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import {
  QueryBoolean,
  Trim,
} from '../../../common/validators/validation.decorators';

export class ListLegacyProjectsQueryDto {
  @ApiPropertyOptional({
    description:
      'true: projects already part of a temple; false: projects still waiting to be attached.',
  })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  merged?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  templeId?: string;
}

export class AttachLegacyProjectDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The temple this project was about.',
  })
  @IsUUID('4')
  templeId: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Why this temple; kept in the history.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
