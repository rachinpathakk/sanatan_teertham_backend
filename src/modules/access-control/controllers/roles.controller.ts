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
  CreateRoleDto,
  SetRolePermissionsDto,
  UpdateRoleDto,
} from '../dto/request/role.dto';
import {
  PermissionResponseDto,
  RoleResponseDto,
} from '../dto/response/role-response.dto';
import { RolesService } from '../services/roles.service';

@ApiTags('Admin: Roles and permissions')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin', version: '1' })
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get('permissions')
  @RequirePermissions(PermissionCode.RolesRead)
  @ApiOperation({ summary: 'List the permission catalogue' })
  @ApiWrappedResponse(PermissionResponseDto, { isArray: true })
  @ResponseMessage('Permissions retrieved successfully')
  async listPermissions(): Promise<PermissionResponseDto[]> {
    return (await this.rolesService.listPermissions()).map((permission) =>
      PermissionResponseDto.fromModel(permission),
    );
  }

  @Get('roles')
  @RequirePermissions(PermissionCode.RolesRead)
  @ApiOperation({ summary: 'List roles with their permissions' })
  @ApiWrappedResponse(RoleResponseDto, { isArray: true })
  @ResponseMessage('Roles retrieved successfully')
  async list(): Promise<RoleResponseDto[]> {
    return (await this.rolesService.list()).map((role) =>
      RoleResponseDto.fromModel(role),
    );
  }

  @Get('roles/:id')
  @RequirePermissions(PermissionCode.RolesRead)
  @ApiOperation({ summary: 'Get a role with its permissions' })
  @ApiWrappedResponse(RoleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Role retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<RoleResponseDto> {
    return RoleResponseDto.fromModel(await this.rolesService.getById(id));
  }

  @Post('roles')
  @RequirePermissions(PermissionCode.RolesManage)
  @ApiOperation({ summary: 'Create a custom role' })
  @ApiWrappedResponse(RoleResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Role created successfully')
  async create(
    @Body() dto: CreateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    return RoleResponseDto.fromModel(
      await this.rolesService.create(dto, actor),
    );
  }

  @Patch('roles/:id')
  @RequirePermissions(PermissionCode.RolesManage)
  @ApiOperation({
    summary: "Update a role's name or description (the code never changes)",
  })
  @ApiWrappedResponse(RoleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Role updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    return RoleResponseDto.fromModel(
      await this.rolesService.update(id, dto, actor),
    );
  }

  @Put('roles/:id/permissions')
  @RequirePermissions(PermissionCode.RolesManage)
  @ApiOperation({
    summary: "Replace a role's permissions",
    description:
      'Only a SUPER_ADMIN may change the SUPER_ADMIN role, which always keeps user and role administration.',
  })
  @ApiWrappedResponse(RoleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Role permissions updated successfully')
  async setPermissions(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: SetRolePermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    return RoleResponseDto.fromModel(
      await this.rolesService.setPermissions(id, dto.permissions, actor),
    );
  }

  @Delete('roles/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.RolesManage)
  @ApiOperation({ summary: 'Delete a custom role that nobody holds' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Role deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.rolesService.delete(id, actor);
    return null;
  }
}
