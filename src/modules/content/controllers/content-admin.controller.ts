import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  CreateArticleDto,
  CreateCategoryDto,
  ListArticlesQueryDto,
  UpdateArticleDto,
  UpdateCategoryDto,
} from '../dto/content.dto';
import {
  ArticleResponseDto,
  CategoryResponseDto,
} from '../dto/content-response.dto';
import { ArticlesService } from '../services/articles.service';
import { CategoriesService } from '../services/categories.service';

@ApiTags('Admin: Articles')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/articles', version: '1' })
export class ArticlesAdminController {
  constructor(private readonly articles: ArticlesService) {}

  @Get()
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'List the articles of Insights & Stories' })
  @ApiPaginatedResponse(ArticleResponseDto)
  @ResponseMessage('Articles retrieved successfully')
  async list(
    @Query() query: ListArticlesQueryDto,
  ): Promise<PaginatedResult<ArticleResponseDto>> {
    return (await this.articles.list(query)).map((article) =>
      ArticleResponseDto.fromAdmin(article, this.articles.mediaUrl),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Create an article; it is on the website at once' })
  @ApiWrappedResponse(ArticleResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Article created successfully')
  async create(
    @Body() dto: CreateArticleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ArticleResponseDto> {
    return ArticleResponseDto.fromAdmin(
      await this.articles.create(dto, actor),
      this.articles.mediaUrl,
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'Get an article' })
  @ApiWrappedResponse(ArticleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Article retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<ArticleResponseDto> {
    return ArticleResponseDto.fromAdmin(
      await this.articles.get(id),
      this.articles.mediaUrl,
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({
    summary: 'Update an article',
  })
  @ApiWrappedResponse(ArticleResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Article updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateArticleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ArticleResponseDto> {
    return ArticleResponseDto.fromAdmin(
      await this.articles.update(id, dto, actor),
      this.articles.mediaUrl,
    );
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentPublish)
  @ApiOperation({
    summary: 'Show an ARCHIVED article of an earlier version on the website',
    description: 'A no-op for an article that is already public.',
  })
  @ApiWrappedResponse(ArticleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Article restored successfully')
  async restore(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ArticleResponseDto> {
    return ArticleResponseDto.fromAdmin(
      await this.articles.restore(id, actor),
      this.articles.mediaUrl,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Delete an article' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Article deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.articles.delete(id, actor);
    return null;
  }
}

@ApiTags('Admin: Categories')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/categories', version: '1' })
export class CategoriesAdminController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'List article categories' })
  @ApiWrappedResponse(CategoryResponseDto, { isArray: true })
  @ResponseMessage('Categories retrieved successfully')
  async list(): Promise<CategoryResponseDto[]> {
    return (await this.categories.list()).map((category) =>
      CategoryResponseDto.fromModel(category),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Create a category' })
  @ApiWrappedResponse(CategoryResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Category created successfully')
  async create(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<CategoryResponseDto> {
    return CategoryResponseDto.fromModel(
      await this.categories.create(dto, actor),
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Update a category' })
  @ApiWrappedResponse(CategoryResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Category updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<CategoryResponseDto> {
    return CategoryResponseDto.fromModel(
      await this.categories.update(id, dto, actor),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({
    summary: 'Delete a category (articles stay; only the links are removed)',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Category deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.categories.delete(id, actor);
    return null;
  }
}
