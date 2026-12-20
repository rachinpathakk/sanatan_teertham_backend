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
  CreateMilestoneDto,
  ReorderMilestonesDto,
  SetTempleDesignPrinciplesDto,
  UpdateMilestoneDto,
} from '../dto/temple-development.dto';
import {
  MilestoneResponseDto,
  TempleDesignPrincipleLinkResponseDto,
} from '../dto/temple-development-response.dto';
import { TempleDevelopmentDetailsService } from '../services/temple-development-details.service';

@ApiTags('Admin: Temple development')
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.TOO_MANY_REQUESTS,
  HttpStatus.NOT_FOUND,
)
@Controller({ path: 'admin/temples/:templeId', version: '1' })
export class TempleMilestonesAdminController {
  constructor(private readonly details: TempleDevelopmentDetailsService) {}

  // --- milestones -----------------------------------------------------------------

  @Get('milestones')
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({ summary: "List the temple's milestones" })
  @ApiWrappedResponse(MilestoneResponseDto, { isArray: true })
  @ResponseMessage('Milestones retrieved successfully')
  async listMilestones(
    @Param('templeId', uuidParam('templeId')) templeId: string,
  ): Promise<MilestoneResponseDto[]> {
    return (await this.details.listMilestones(templeId)).map((milestone) =>
      MilestoneResponseDto.fromModel(milestone),
    );
  }

  @Post('milestones')
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({
    summary: 'Add a milestone',
    description: 'COMPLETED requires an actualDate that is not in the future.',
  })
  @ApiWrappedResponse(MilestoneResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Milestone created successfully')
  async createMilestone(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: CreateMilestoneDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MilestoneResponseDto> {
    return MilestoneResponseDto.fromModel(
      await this.details.createMilestone(templeId, dto, actor),
    );
  }

  @Patch('milestones/:milestoneId')
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({ summary: 'Update a milestone' })
  @ApiWrappedResponse(MilestoneResponseDto)
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Milestone updated successfully')
  async updateMilestone(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('milestoneId', uuidParam('milestoneId')) milestoneId: string,
    @Body() dto: UpdateMilestoneDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MilestoneResponseDto> {
    return MilestoneResponseDto.fromModel(
      await this.details.updateMilestone(templeId, milestoneId, dto, actor),
    );
  }

  @Put('milestones/order')
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({
    summary: 'Reorder the milestones',
    description:
      'List every milestone id of the temple once, in the new order. Audited.',
  })
  @ApiWrappedResponse(MilestoneResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Milestones reordered successfully')
  async reorderMilestones(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: ReorderMilestonesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MilestoneResponseDto[]> {
    return (await this.details.reorderMilestones(templeId, dto, actor)).map(
      (m) => MilestoneResponseDto.fromModel(m),
    );
  }

  @Delete('milestones/:milestoneId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TempleProgressManage)
  @ApiOperation({ summary: 'Delete a milestone' })
  @ApiWrappedResponse(null)
  @ResponseMessage('Milestone deleted successfully')
  async deleteMilestone(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Param('milestoneId', uuidParam('milestoneId')) milestoneId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.details.deleteMilestone(templeId, milestoneId, actor);
    return null;
  }

  // --- design principles ----------------------------------------------------------

  @Get('design-principles')
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({ summary: 'Design principles the temple follows' })
  @ApiWrappedResponse(TempleDesignPrincipleLinkResponseDto, { isArray: true })
  @ResponseMessage('Temple design principles retrieved successfully')
  async listDesignPrinciples(
    @Param('templeId', uuidParam('templeId')) templeId: string,
  ): Promise<TempleDesignPrincipleLinkResponseDto[]> {
    return (await this.details.listDesignPrinciples(templeId)).map((link) =>
      TempleDesignPrincipleLinkResponseDto.fromModel(link),
    );
  }

  @Put('design-principles')
  @RequirePermissions(PermissionCode.TempleDevelopmentManage)
  @ApiOperation({ summary: "Replace the temple's design principles" })
  @ApiWrappedResponse(TempleDesignPrincipleLinkResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Temple design principles updated successfully')
  async setDesignPrinciples(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: SetTempleDesignPrinciplesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleDesignPrincipleLinkResponseDto[]> {
    return (await this.details.setDesignPrinciples(templeId, dto, actor)).map(
      (link) => TempleDesignPrincipleLinkResponseDto.fromModel(link),
    );
  }
}
