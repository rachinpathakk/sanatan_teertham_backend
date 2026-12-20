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
  Put,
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
  CreateTempleUpdateDto,
  ListTempleUpdatesQueryDto,
  SetUpdateMediaDto,
  UpdateTempleUpdateDto,
} from '../dto/temple-development.dto';
import { TempleUpdateResponseDto } from '../dto/temple-development-response.dto';
import { TempleUpdatesService } from '../services/temple-updates.service';

@ApiTags('Admin: Temple development')
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.TOO_MANY_REQUESTS,
  HttpStatus.NOT_FOUND,
)
@Controller({ path: 'admin/temples/:templeId/updates', version: '1' })
export class TempleUpdatesAdminController {
  constructor(private readonly updates: TempleUpdatesService) {}

  @Get()
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({
    summary: "List the temple's progress updates, drafts included",
  })
  @ApiPaginatedResponse(TempleUpdateResponseDto)
  @ResponseMessage('Temple updates retrieved successfully')
  async list(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Query() query: ListTempleUpdatesQueryDto,
  ): Promise<PaginatedResult<TempleUpdateResponseDto>> {
    return (await this.updates.list(templeId, query)).map((update) =>
      TempleUpdateResponseDto.fromAdmin(update, this.updates.mediaUrl),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({ summary: 'Write a progress update (as a draft)' })
  @ApiWrappedResponse(TempleUpdateResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Temple update created successfully')
  async create(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: CreateTempleUpdateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleUpdateResponseDto> {
    return TempleUpdateResponseDto.fromAdmin(
      await this.updates.create(templeId, dto, actor),
      this.updates.mediaUrl,
    );
  }

  @Get(':updateId')
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({ summary: 'Get a progress update' })
  @ApiWrappedResponse(TempleUpdateResponseDto)
  @ResponseMessage('Temple update retrieved successfully')
  async get(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('updateId', uuidParam('updateId')) updateId: string,
  ): Promise<TempleUpdateResponseDto> {
    return TempleUpdateResponseDto.fromAdmin(
      await this.updates.get(templeId, updateId),
      this.updates.mediaUrl,
    );
  }

  @Patch(':updateId')
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({ summary: 'Edit a progress update' })
  @ApiWrappedResponse(TempleUpdateResponseDto)
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Temple update updated successfully')
  async update(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('updateId', uuidParam('updateId')) updateId: string,
    @Body() dto: UpdateTempleUpdateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleUpdateResponseDto> {
    return TempleUpdateResponseDto.fromAdmin(
      await this.updates.update(templeId, updateId, dto, actor),
      this.updates.mediaUrl,
    );
  }

  @Put(':updateId/media')
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({
    summary: "Replace the update's photos and videos",
  })
  @ApiWrappedResponse(TempleUpdateResponseDto)
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Temple update images updated successfully')
  async setMedia(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('updateId', uuidParam('updateId')) updateId: string,
    @Body() dto: SetUpdateMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleUpdateResponseDto> {
    return TempleUpdateResponseDto.fromAdmin(
      await this.updates.setMedia(templeId, updateId, dto, actor),
      this.updates.mediaUrl,
    );
  }

  @Post(':updateId/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({
    summary: 'Show an ARCHIVED progress update of an earlier version',
    description:
      'Updates have no drafts: they are public once created. A no-op for one that is already public.',
  })
  @ApiWrappedResponse(TempleUpdateResponseDto)
  @ResponseMessage('Temple update restored successfully')
  async restore(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('updateId', uuidParam('updateId')) updateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleUpdateResponseDto> {
    return TempleUpdateResponseDto.fromAdmin(
      await this.updates.restore(templeId, updateId, actor),
      this.updates.mediaUrl,
    );
  }

  @Delete(':updateId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({ summary: 'Delete a progress update' })
  @ApiWrappedResponse(null)
  @ResponseMessage('Temple update deleted successfully')
  async delete(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('updateId', uuidParam('updateId')) updateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.updates.delete(templeId, updateId, actor);
    return null;
  }
}
