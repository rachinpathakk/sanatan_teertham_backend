import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { orNull, pickFields } from '../../../common/utils/dto.util';
import type { MediaUrl } from '../../media/media.types';
import { PageType, READING_WORDS_PER_MINUTE } from '../content.enums';
import type { Article } from '../models/article.model';
import type { Category } from '../models/category.model';
import type { Page } from '../models/page.model';

export class CategoryResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty() displayOrder: number;

  static fromModel(category: Category): CategoryResponseDto {
    return Object.assign(new CategoryResponseDto(), {
      ...pickFields(category, ['id', 'name', 'slug', 'displayOrder']),
      description: orNull(category.description),
    });
  }
}

/** Fields shared by public pages and articles. */
class PublicContentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() slug: string;
  @ApiProperty() content: string;
  @ApiPropertyOptional({ nullable: true, type: String }) seoTitle:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) seoDescription:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) featuredImageUrl:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  publishedAt: Date | null;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  protected static fillContent(
    dto: PublicContentDto,
    record: Page | Article,
    mediaUrl: MediaUrl,
  ): void {
    Object.assign(dto, {
      ...pickFields(record, ['id', 'title', 'slug', 'content', 'updatedAt']),
      seoTitle: orNull(record.seoTitle),
      seoDescription: orNull(record.seoDescription),
      featuredImageUrl: mediaUrl(record.featuredImage),
      publishedAt: orNull(record.publishedAt),
    });
  }
}

export class PublicPageDto extends PublicContentDto {
  @ApiProperty({ enum: PageType }) pageType: PageType;
  @ApiPropertyOptional({ nullable: true, type: String }) summary: string | null;

  protected static fillPage(
    dto: PublicPageDto,
    page: Page,
    mediaUrl: MediaUrl,
  ): void {
    PublicContentDto.fillContent(dto, page, mediaUrl);
    Object.assign(dto, {
      pageType: page.pageType,
      summary: orNull(page.summary),
    });
  }

  static fromModel(page: Page, mediaUrl: MediaUrl): PublicPageDto {
    const dto = new PublicPageDto();
    PublicPageDto.fillPage(dto, page, mediaUrl);
    return dto;
  }
}

/** Words in an HTML/Markdown body, divided by reading speed, at least 1. */
export function readingMinutes(content: string | null | undefined): number {
  const text = (content ?? '').replace(/<[^>]*>/g, ' ');
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / READING_WORDS_PER_MINUTE));
}

export class ArticleSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() slug: string;
  @ApiPropertyOptional({ nullable: true, type: String }) authorName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  authorImageUrl: string | null;
  @ApiProperty({ description: 'Estimated reading time in minutes.' })
  readingMinutes: number;
  @ApiPropertyOptional({ nullable: true, type: String }) excerpt: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) featuredImageUrl:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  publishedAt: Date | null;
  @ApiProperty({ type: [CategoryResponseDto] })
  categories: CategoryResponseDto[];

  static fromModel(article: Article, mediaUrl: MediaUrl): ArticleSummaryDto {
    return Object.assign(new ArticleSummaryDto(), {
      ...pickFields(article, ['id', 'title', 'slug']),
      authorName: orNull(article.authorName),
      authorImageUrl: mediaUrl(article.authorImage),
      readingMinutes: readingMinutes(article.content),
      excerpt: orNull(article.excerpt),
      featuredImageUrl: mediaUrl(article.featuredImage),
      publishedAt: orNull(article.publishedAt),
      categories: (article.categories ?? []).map((category) =>
        CategoryResponseDto.fromModel(category),
      ),
    });
  }
}

export class PublicArticleDto extends PublicContentDto {
  @ApiPropertyOptional({ nullable: true, type: String }) authorName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  authorImageUrl: string | null;
  @ApiProperty({ description: 'Estimated reading time in minutes.' })
  readingMinutes: number;
  @ApiPropertyOptional({ nullable: true, type: String }) excerpt: string | null;
  @ApiProperty({ type: [CategoryResponseDto] })
  categories: CategoryResponseDto[];

  protected static fillArticle(
    dto: PublicArticleDto,
    article: Article,
    mediaUrl: MediaUrl,
  ): void {
    PublicContentDto.fillContent(dto, article, mediaUrl);
    Object.assign(dto, {
      authorName: orNull(article.authorName),
      authorImageUrl: mediaUrl(article.authorImage),
      readingMinutes: readingMinutes(article.content),
      excerpt: orNull(article.excerpt),
      categories: (article.categories ?? []).map((category) =>
        CategoryResponseDto.fromModel(category),
      ),
    });
  }

  static fromModel(article: Article, mediaUrl: MediaUrl): PublicArticleDto {
    const dto = new PublicArticleDto();
    PublicArticleDto.fillArticle(dto, article, mediaUrl);
    return dto;
  }
}

export class ArticleResponseDto extends PublicArticleDto {
  @ApiProperty({ enum: PublicationStatus }) status: PublicationStatus;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  featuredImageMediaId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  createdBy: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  updatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;

  static fromAdmin(article: Article, mediaUrl: MediaUrl): ArticleResponseDto {
    const dto = new ArticleResponseDto();
    PublicArticleDto.fillArticle(dto, article, mediaUrl);
    return Object.assign(dto, {
      status: article.status,
      featuredImageMediaId: orNull(article.featuredImageMediaId),
      createdBy: orNull(article.createdBy),
      updatedBy: orNull(article.updatedBy),
      createdAt: article.createdAt,
    });
  }
}
