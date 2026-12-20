import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import {
  AttachLegacyProjectDto,
  ListLegacyProjectsQueryDto,
} from '../dto/legacy-project.dto';
import { LegacyProjectResponseDto } from '../dto/temple-development-response.dto';
import { LegacyProjectsService } from '../services/legacy-projects.service';

/**
 * The records of the former Projects module, read-only, and the one action
 * left on them: attaching a project the migration could not place to its
 * temple. New development work is recorded on the temple itself.
 */
@ApiTags('Admin: Temple development')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/legacy-projects', version: '1' })
export class LegacyProjectsAdminController {
  constructor(private readonly legacyProjects: LegacyProjectsService) {}

  @Get()
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({
    summary: 'Former projects (history)',
    description:
      'merged=false lists the projects still waiting to be attached to a temple.',
  })
  @ApiWrappedResponse(LegacyProjectResponseDto, { isArray: true })
  @ResponseMessage('Former projects retrieved successfully')
  async list(
    @Query() query: ListLegacyProjectsQueryDto,
  ): Promise<LegacyProjectResponseDto[]> {
    return (await this.legacyProjects.list(query)).map((project) =>
      LegacyProjectResponseDto.fromModel(project),
    );
  }

  @Post(':id/attach')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(
    PermissionCode.TempleDevelopmentManage,
    PermissionCode.TemplesManage,
  )
  @ApiOperation({
    summary: 'Attach a former project to its temple',
    description:
      "Moves the project's land, milestones, updates, scope, design principles, media and expenses to the temple, " +
      'and fills plan fields and the budget the temple does not have yet. The statuses are not changed. ' +
      '409 when the project is already part of a temple or names another one. Audited as temple.legacy_project_merged.',
  })
  @ApiWrappedResponse(LegacyProjectResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Project attached to the temple successfully')
  async attach(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: AttachLegacyProjectDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<LegacyProjectResponseDto> {
    return LegacyProjectResponseDto.fromModel(
      await this.legacyProjects.attach(id, dto, actor),
    );
  }
}
