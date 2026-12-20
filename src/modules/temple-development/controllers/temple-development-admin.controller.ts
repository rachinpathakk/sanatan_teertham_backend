import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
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
  SetTempleBudgetDto,
  UpdateDevelopmentPlanDto,
} from '../../temples/dto/temple.dto';
import { TempleResponseDto } from '../../temples/dto/temple-response.dto';
import { TemplesService } from '../../temples/services/temples.service';
import { TempleFinancialSummaryDto } from '../dto/temple-development-response.dto';
import { TempleDevelopmentService } from '../services/temple-development.service';

/** A temple's development plan, budget and spending, as parts of the temple record. */
@ApiTags('Admin: Temple development')
@ApiErrorResponses(
  HttpStatus.BAD_REQUEST,
  HttpStatus.TOO_MANY_REQUESTS,
  HttpStatus.NOT_FOUND,
)
@Controller({ path: 'admin/temples/:templeId', version: '1' })
export class TempleDevelopmentAdminController {
  constructor(
    private readonly development: TempleDevelopmentService,
    private readonly temples: TemplesService,
  ) {}

  @Patch('development-plan')
  @RequirePermissions(PermissionCode.TempleDevelopmentManage)
  @ApiOperation({
    summary: "Update the temple's development plan",
    description:
      'Vision, mission, purpose, objectives, planned development and construction details, planned start and ' +
      'expected completion dates, development manager and internal notes. Omitted fields stay; null clears. ' +
      'Audited as temple.plan_updated.',
  })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Development plan updated successfully')
  async updatePlan(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: UpdateDevelopmentPlanDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.development.updatePlan(templeId, dto, actor),
      this.temples.mediaUrl,
    );
  }

  @Put('budget')
  @RequirePermissions(PermissionCode.TempleBudgetsManage)
  @ApiOperation({
    summary: "Set the temple's budget and what the public sees of its money",
    description:
      'The total the trust assigned, an optional description and the date; and whether the budget, what remains of it and ' +
      'the public expenses are shown (omitted values are cleared or switched off). There is no request or approval ' +
      'step. Donations are never allocated to temples. Audited as temple.budget_changed.',
  })
  @ApiWrappedResponse(TempleResponseDto)
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Temple budget updated successfully')
  async setBudget(
    @Param('templeId', uuidParam('templeId')) templeId: string,
    @Body() dto: SetTempleBudgetDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TempleResponseDto> {
    return TempleResponseDto.fromAdmin(
      await this.development.setBudget(templeId, dto, actor),
      this.temples.mediaUrl,
    );
  }

  @Get('financial-summary')
  @RequirePermissions(PermissionCode.TempleDevelopmentRead)
  @ApiOperation({
    summary:
      'Assigned budget, total expenses and remaining budget (always complete, public or not)',
  })
  @ApiWrappedResponse(TempleFinancialSummaryDto)
  @ResponseMessage('Temple financial summary retrieved successfully')
  async financialSummary(
    @Param('templeId', uuidParam('templeId')) templeId: string,
  ): Promise<TempleFinancialSummaryDto> {
    return TempleFinancialSummaryDto.from(
      await this.development.adminFinancialSummary(templeId),
    );
  }
}
