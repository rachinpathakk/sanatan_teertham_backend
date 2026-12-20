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
} from '../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../common/decorators/response.decorators';
import { PermissionCode } from '../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../common/utils/pagination.util';
import {
  CreateHomeSlideDto,
  HomeSlideResponseDto,
  ListHomeSlidesQueryDto,
  UpdateHomeSlideDto,
} from './dto/home-slide.dto';
import { HomeSlidesService } from './home-slides.service';
import type { HomeSlide } from './models/home-slide.model';

/**
 * Homepage hero slides and "About" photographs. The public reads the active
 * ones through GET /home/summary.
 */
@ApiTags('Admin: Home Slides')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/home-slides', version: '1' })
export class HomeSlidesAdminController {
  constructor(private readonly slides: HomeSlidesService) {}

  private dto(row: HomeSlide): HomeSlideResponseDto {
    return HomeSlideResponseDto.fromAdmin(row, this.slides.mediaUrl);
  }

  @Get()
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'List slides by placement and display order' })
  @ApiPaginatedResponse(HomeSlideResponseDto)
  @ResponseMessage('Home slides retrieved successfully')
  async list(
    @Query() query: ListHomeSlidesQueryDto,
  ): Promise<PaginatedResult<HomeSlideResponseDto>> {
    return (await this.slides.list(query)).map((row) => this.dto(row));
  }

  @Post()
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Add a hero slide or an About photograph' })
  @ApiWrappedResponse(HomeSlideResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Home slide created successfully')
  async create(
    @Body() dto: CreateHomeSlideDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<HomeSlideResponseDto> {
    return this.dto(await this.slides.create(dto, actor));
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'Get a slide' })
  @ApiWrappedResponse(HomeSlideResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Home slide retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<HomeSlideResponseDto> {
    return this.dto(await this.slides.get(id));
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Edit a slide, or show or hide it' })
  @ApiWrappedResponse(HomeSlideResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Home slide updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateHomeSlideDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<HomeSlideResponseDto> {
    return this.dto(await this.slides.update(id, dto, actor));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Delete a slide' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Home slide deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.slides.delete(id, actor);
    return null;
  }
}
