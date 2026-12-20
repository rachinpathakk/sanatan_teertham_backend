import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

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
import { SetUserRolesDto } from '../../access-control/dto/request/role.dto';
import {
  CreateUserDto,
  UpdateUserStatusDto,
} from '../dto/request/create-user.dto';
import { ListUsersQueryDto } from '../dto/request/list-users-query.dto';
import {
  CurrentUserResponseDto,
  UserResponseDto,
} from '../dto/response/user-response.dto';
import { UsersService } from '../services/users.service';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({
    summary: "Get the authenticated user's profile, roles and permissions",
  })
  @ApiWrappedResponse(CurrentUserResponseDto)
  @ResponseMessage('Profile retrieved successfully')
  async me(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CurrentUserResponseDto> {
    return CurrentUserResponseDto.fromAccess(
      await this.usersService.getById(user.id),
      user,
    );
  }

  @Get()
  @RequirePermissions(PermissionCode.UsersRead)
  @ApiOperation({
    summary:
      'List users (paginated), optionally by role, status or search text',
  })
  @ApiPaginatedResponse(UserResponseDto)
  @ApiErrorResponses(HttpStatus.BAD_REQUEST)
  @ResponseMessage('Users retrieved successfully')
  async list(
    @Query() query: ListUsersQueryDto,
  ): Promise<PaginatedResult<UserResponseDto>> {
    const page = await this.usersService.list(query);
    return page.map((user) => UserResponseDto.fromModel(user));
  }

  @Post()
  @RequirePermissions(PermissionCode.UsersManage)
  @ApiOperation({
    summary: 'Create a staff account',
    description:
      'Giving roles at creation also requires users.assign_roles; only a SUPER_ADMIN can grant SUPER_ADMIN.',
  })
  @ApiWrappedResponse(UserResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('User created successfully')
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    return UserResponseDto.fromModel(
      await this.usersService.createStaff(dto, actor),
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.UsersRead)
  @ApiOperation({ summary: 'Get a user by id' })
  @ApiWrappedResponse(UserResponseDto)
  @ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  @ResponseMessage('User retrieved successfully')
  async getById(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<UserResponseDto> {
    return UserResponseDto.fromModel(await this.usersService.getById(id));
  }

  @Patch(':id/status')
  @RequirePermissions(PermissionCode.UsersManage)
  @ApiOperation({
    summary: 'Activate or deactivate an account',
    description:
      'Takes effect on the next request. You cannot change your own status.',
  })
  @ApiWrappedResponse(UserResponseDto)
  @ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  @ResponseMessage('User status updated successfully')
  async setStatus(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    return UserResponseDto.fromModel(
      await this.usersService.setActive(id, dto.isActive, actor),
    );
  }

  @Put(':id/roles')
  @RequirePermissions(PermissionCode.UsersAssignRoles)
  @ApiOperation({
    summary: "Replace a user's roles",
    description:
      'You cannot change your own roles. Only a SUPER_ADMIN can grant or revoke SUPER_ADMIN.',
  })
  @ApiWrappedResponse(UserResponseDto)
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('User roles updated successfully')
  async setRoles(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: SetUserRolesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    return UserResponseDto.fromModel(
      await this.usersService.setRoles(id, dto.roles, actor),
    );
  }
}
