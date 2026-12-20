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
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import {
  CreateDesignPrincipleDto,
  ListDesignPrinciplesQueryDto,
  UpdateDesignPrincipleDto,
} from '../dto/design-principle.dto';
import { DesignPrincipleResponseDto } from '../dto/temple-development-response.dto';
import { DesignPrinciplesService } from '../services/design-principles.service';

@ApiTags('Admin: Design principles')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/design-principles', version: '1' })
export class DesignPrinciplesAdminController {
  constructor(private readonly principles: DesignPrinciplesService) {}

  @Get()
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({ summary: 'List temple design principles, inactive included' })
  @ApiWrappedResponse(DesignPrincipleResponseDto, { isArray: true })
  @ResponseMessage('Design principles retrieved successfully')
  async list(
    @Query() query: ListDesignPrinciplesQueryDto,
  ): Promise<DesignPrincipleResponseDto[]> {
    return (await this.principles.list(query)).map((principle) =>
      DesignPrincipleResponseDto.fromModel(principle),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.DesignPrinciplesManage)
  @ApiOperation({ summary: 'Add a design principle' })
  @ApiWrappedResponse(DesignPrincipleResponseDto, {
    status: HttpStatus.CREATED,
  })
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Design principle created successfully')
  async create(
    @Body() dto: CreateDesignPrincipleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<DesignPrincipleResponseDto> {
    return DesignPrincipleResponseDto.fromModel(
      await this.principles.create(dto, actor),
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.DesignPrinciplesManage)
  @ApiOperation({
    summary: 'Update or deactivate a design principle (the code never changes)',
  })
  @ApiWrappedResponse(DesignPrincipleResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Design principle updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateDesignPrincipleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<DesignPrincipleResponseDto> {
    return DesignPrincipleResponseDto.fromModel(
      await this.principles.update(id, dto, actor),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.DesignPrinciplesManage)
  @ApiOperation({ summary: 'Delete a design principle that no temple uses' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Design principle deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.principles.delete(id, actor);
    return null;
  }
}

@ApiTags('Public: Temples')
@Controller({ path: 'design-principles', version: '1' })
export class DesignPrinciplesPublicController {
  constructor(private readonly principles: DesignPrinciplesService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "The organisation's active temple design principles",
  })
  @ApiWrappedResponse(DesignPrincipleResponseDto, { isArray: true })
  @ResponseMessage('Design principles retrieved successfully')
  async list(): Promise<DesignPrincipleResponseDto[]> {
    return (await this.principles.listActive()).map((principle) =>
      DesignPrincipleResponseDto.fromModel(principle),
    );
  }
}
