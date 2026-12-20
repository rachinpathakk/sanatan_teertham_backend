import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
  IsISO8601,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  IsSlug,
  OptionalNotNull,
  Trim,
  TrimLowercase,
} from '../../../common/validators/validation.decorators';

/** Body text limit (HTML or Markdown as the website renders it). */
const MAX_CONTENT_LENGTH = 200_000;

// --- categories -------------------------------------------------------------------------

export class CreateCategoryDto {
  @ApiProperty({ maxLength: 100, example: 'Festivals' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ description: 'Generated from the name when omitted.' })
  @IsOptional()
  @TrimLowercase()
  @IsSlug()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;
}

export class UpdateCategoryDto extends PatchType(CreateCategoryDto) {}

// --- articles ----------------------------------------------------------------------------

/** An article is on the website as soon as it is created. */
export class CreateArticleDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ maxLength: 500, description: 'A short introduction.' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  excerpt: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CONTENT_LENGTH)
  content: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  categoryId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'The cover image: a public image.',
  })
  @IsOptional()
  @IsUUID('4')
  featuredImageMediaId?: string | null;

  @ApiPropertyOptional({
    maxLength: 120,
    nullable: true,
    type: String,
    description: 'Public byline.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  authorName?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Publication date shown; not in the future. Default now.',
  })
  @OptionalNotNull()
  @IsISO8601({ strict: true })
  publishedAt?: string;
}

export class UpdateArticleDto extends PatchType(CreateArticleDto) {}

const ARTICLE_SORT_FIELDS = ['publishedAt', 'createdAt', 'title'] as const;

export class ListArticlesQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({
    enum: PublicationStatus,
    description: 'ARCHIVED: hidden articles of earlier versions.',
  })
  @IsOptional()
  @IsEnum(PublicationStatus)
  status?: PublicationStatus;

  @ApiPropertyOptional({ description: 'Category slug.' })
  @IsOptional()
  @TrimLowercase()
  @IsSlug()
  category?: string;

  @ApiPropertyOptional({ enum: ARTICLE_SORT_FIELDS, default: 'publishedAt' })
  @IsOptional()
  @IsIn(ARTICLE_SORT_FIELDS)
  sortBy: (typeof ARTICLE_SORT_FIELDS)[number] = 'publishedAt';
}

export class PublicListArticlesQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({
    description: 'Leave out the article with this slug (for "related" lists).',
  })
  @IsOptional()
  @TrimLowercase()
  @IsSlug()
  exclude?: string;

  @ApiPropertyOptional({ description: 'Category slug.' })
  @IsOptional()
  @TrimLowercase()
  @IsSlug()
  category?: string;
}
