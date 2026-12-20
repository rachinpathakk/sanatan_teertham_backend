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
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import {
  CreateTempleComponentDto,
  UpdateTempleComponentDto,
} from '../dto/temple-development.dto';
import { TempleComponentResponseDto } from '../dto/temple-development-response.dto';
import { TempleComponentsService } from '../services/temple-components.service';

/** A temple's planned development scope: its components (structures, facilities, activities). */
@ApiTags('Admin: Temple development')
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.TOO_MANY_REQUESTS,
  HttpStatus.NOT_FOUND,
)
@Controller({ path: 'admin/temples/:templeId', version: '1' })
export class TempleScopeAdminController {
  constructor(private readonly components: TempleComponentsService) {}

  // --- components -------------------------------------------------------------------

  @Get('components')
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({
    summary: "List the temple's development scope (components)",
  })
  @ApiWrappedResponse(TempleComponentResponseDto, { isArray: true })
  @ResponseMessage('Temple components retrieved successfully')
  async listComponents(
    @Param('templeId', uuidParam('templeId')) templeId: string,
  ): Promise<TempleComponentResponseDto[]> {
    return (await this.components.list(templeId)).map((c) =>
      TempleComponentResponseDto.fromAdmin(c),
    );
  }

  @Post('components')
  @RequirePermissions(PermissionCode.TempleDevelopmentManage)
  @ApiOperation({
    summary:
      'Add a component (a structure, facility or activity the temple will deliver)',
  })
  @ApiWrappedResponse(TempleComponentResponseDto, {
    status: HttpStatus.CREATED,
  })
  @ResponseMessage('Temple component added successfully')
  async addComponent(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: CreateTempleComponentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleComponentResponseDto> {
    return TempleComponentResponseDto.fromAdmin(
      await this.components.create(templeId, dto, actor),
    );
  }

  @Patch('components/:componentId')
  @RequirePermissions(PermissionCode.TempleDevelopmentManage)
  @ApiOperation({
    summary: 'Update a component (status, visibility, order, details)',
  })
  @ApiWrappedResponse(TempleComponentResponseDto)
  @ResponseMessage('Temple component updated successfully')
  async updateComponent(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('componentId', uuidParam('componentId')) componentId: string,
    @Body() dto: UpdateTempleComponentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleComponentResponseDto> {
    return TempleComponentResponseDto.fromAdmin(
      await this.components.update(templeId, componentId, dto, actor),
    );
  }

  @Delete('components/:componentId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TempleDevelopmentManage)
  @ApiOperation({ summary: 'Remove a component' })
  @ApiWrappedResponse(null)
  @ResponseMessage('Temple component deleted successfully')
  async deleteComponent(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('componentId', uuidParam('componentId')) componentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.components.delete(templeId, componentId, actor);
    return null;
  }
}
