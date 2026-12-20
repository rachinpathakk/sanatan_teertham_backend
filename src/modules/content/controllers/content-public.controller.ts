import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { SlugParamPipe } from '../../../common/pipes/slug-param.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import { PublicListArticlesQueryDto } from '../dto/content.dto';
import {
  ArticleSummaryDto,
  CategoryResponseDto,
  PublicArticleDto,
  PublicPageDto,
} from '../dto/content-response.dto';
import { ArticlesService } from '../services/articles.service';
import { CategoriesService } from '../services/categories.service';
import { PagesService } from '../services/pages.service';

/** Website content. Only PUBLISHED pages and articles are ever returned. */
@ApiTags('Public: Content')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ version: '1' })
export class ContentPublicController {
  constructor(
    private readonly pages: PagesService,
    private readonly articles: ArticlesService,
    private readonly categories: CategoriesService,
  ) {}

  @Get('pages/home')
  @ApiOperation({ summary: 'The published homepage' })
  @ApiWrappedResponse(PublicPageDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Page retrieved successfully')
  async home(): Promise<PublicPageDto> {
    return PublicPageDto.fromModel(
      await this.pages.getPublicHome(),
      this.pages.mediaUrl,
    );
  }

  @Get('pages/:slug')
  @ApiOperation({ summary: 'A published page' })
  @ApiWrappedResponse(PublicPageDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Page retrieved successfully')
  async page(
    @Param('slug', SlugParamPipe) slug: string,
  ): Promise<PublicPageDto> {
    return PublicPageDto.fromModel(
      await this.pages.getPublicBySlug(slug),
      this.pages.mediaUrl,
    );
  }

  @Get('articles')
  @ApiOperation({ summary: 'Published articles, newest first' })
  @ApiPaginatedResponse(ArticleSummaryDto)
  @ResponseMessage('Articles retrieved successfully')
  async listArticles(
    @Query() query: PublicListArticlesQueryDto,
  ): Promise<PaginatedResult<ArticleSummaryDto>> {
    return (await this.articles.listPublic(query)).map((article) =>
      ArticleSummaryDto.fromModel(article, this.articles.mediaUrl),
    );
  }

  @Get('articles/:slug')
  @ApiOperation({ summary: 'A published article' })
  @ApiWrappedResponse(PublicArticleDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Article retrieved successfully')
  async article(
    @Param('slug', SlugParamPipe) slug: string,
  ): Promise<PublicArticleDto> {
    return PublicArticleDto.fromModel(
      await this.articles.getPublicBySlug(slug),
      this.articles.mediaUrl,
    );
  }

  @Get('categories')
  @ApiOperation({ summary: 'Article categories' })
  @ApiWrappedResponse(CategoryResponseDto, { isArray: true })
  @ResponseMessage('Categories retrieved successfully')
  async listCategories(): Promise<CategoryResponseDto[]> {
    return (await this.categories.list()).map((category) =>
      CategoryResponseDto.fromModel(category),
    );
  }
}
