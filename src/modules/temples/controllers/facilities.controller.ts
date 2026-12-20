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
  CreateFacilityDto,
  ListFacilitiesQueryDto,
  UpdateFacilityDto,
} from '../dto/temple-details.dto';
import { FacilityResponseDto } from '../dto/temple-response.dto';
import { FacilitiesService } from '../services/facilities.service';

@ApiTags('Admin: Facility catalogue')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/facilities', version: '1' })
export class FacilitiesAdminController {
  constructor(private readonly facilities: FacilitiesService) {}

  @Get()
  @RequirePermissions(PermissionCode.TemplesRead)
  @ApiOperation({
    summary: 'List the facility catalogue, inactive entries included',
  })
  @ApiWrappedResponse(FacilityResponseDto, { isArray: true })
  @ResponseMessage('Facilities retrieved successfully')
  async list(
    @Query() query: ListFacilitiesQueryDto,
  ): Promise<FacilityResponseDto[]> {
    return (await this.facilities.list(query)).map((facility) =>
      FacilityResponseDto.fromModel(facility),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.FacilitiesManage)
  @ApiOperation({ summary: 'Add a facility to the catalogue' })
  @ApiWrappedResponse(FacilityResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Facility created successfully')
  async create(
    @Body() dto: CreateFacilityDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<FacilityResponseDto> {
    return FacilityResponseDto.fromModel(
      await this.facilities.create(dto, actor),
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.FacilitiesManage)
  @ApiOperation({
    summary:
      'Update or deactivate a catalogue facility (the code never changes)',
  })
  @ApiWrappedResponse(FacilityResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Facility updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateFacilityDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<FacilityResponseDto> {
    return FacilityResponseDto.fromModel(
      await this.facilities.update(id, dto, actor),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.FacilitiesManage)
  @ApiOperation({ summary: 'Delete a catalogue facility that no temple uses' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Facility deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.facilities.delete(id, actor);
    return null;
  }
}

@ApiTags('Public: Temples')
@Controller({ path: 'facilities', version: '1' })
export class FacilitiesPublicController {
  constructor(private readonly facilities: FacilitiesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'The active facility catalogue (for filters)' })
  @ApiWrappedResponse(FacilityResponseDto, { isArray: true })
  @ResponseMessage('Facilities retrieved successfully')
  async list(): Promise<FacilityResponseDto[]> {
    return (await this.facilities.list({ isActive: true })).map((facility) =>
      FacilityResponseDto.fromModel(facility),
    );
  }
}
