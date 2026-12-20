import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

import { Trim } from '../validators/validation.decorators';
import { PaginationQueryDto } from './pagination-query.dto';

/** Pagination plus a free-text `search` term. */
export class SearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Case-insensitive text search.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;
}
