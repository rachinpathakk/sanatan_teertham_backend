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
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  PublicTrusteeDto,
  TrusteeResponseDto,
  TrusteeTermResponseDto,
} from '../dto/governance-response.dto';
import {
  CreateTrusteeDto,
  CreateTrusteeTermDto,
  ListTrusteesQueryDto,
  UpdateTrusteeDto,
  UpdateTrusteeTermDto,
} from '../dto/trustee.dto';
import { TrusteesService } from '../services/trustees.service';

@ApiTags('Admin: Governance')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/trustees', version: '1' })
export class TrusteesAdminController {
  constructor(private readonly trustees: TrusteesService) {}

  @Get()
  @RequirePermissions(PermissionCode.TrusteesRead)
  @ApiOperation({ summary: 'List trustees (with private contact details)' })
  @ApiPaginatedResponse(TrusteeResponseDto)
  @ResponseMessage('Trustees retrieved successfully')
  async list(
    @Query() query: ListTrusteesQueryDto,
  ): Promise<PaginatedResult<TrusteeResponseDto>> {
    return (await this.trustees.list(query)).map((trustee) =>
      TrusteeResponseDto.fromAdmin(trustee, this.trustees.mediaUrl),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.TrusteesManage)
  @ApiOperation({ summary: 'Add a trustee (not a login account)' })
  @ApiWrappedResponse(TrusteeResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Trustee created successfully')
  async create(
    @Body() dto: CreateTrusteeDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrusteeResponseDto> {
    return TrusteeResponseDto.fromAdmin(
      await this.trustees.create(dto, actor),
      this.trustees.mediaUrl,
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.TrusteesRead)
  @ApiOperation({ summary: 'Get a trustee' })
  @ApiWrappedResponse(TrusteeResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Trustee retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TrusteeResponseDto> {
    return TrusteeResponseDto.fromAdmin(
      await this.trustees.get(id),
      this.trustees.mediaUrl,
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.TrusteesManage)
  @ApiOperation({
    summary: 'Update a trustee, or deactivate one with status INACTIVE',
  })
  @ApiWrappedResponse(TrusteeResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Trustee updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateTrusteeDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrusteeResponseDto> {
    return TrusteeResponseDto.fromAdmin(
      await this.trustees.update(id, dto, actor),
      this.trustees.mediaUrl,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TrusteesManage)
  @ApiOperation({
    summary:
      'Delete a trustee created by mistake (no terms or documents on record)',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Trustee deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.trustees.delete(id, actor);
    return null;
  }

  @Get(':id/terms')
  @RequirePermissions(PermissionCode.TrusteesRead)
  @ApiOperation({ summary: "The trustee's terms of office, latest first" })
  @ApiWrappedResponse(TrusteeTermResponseDto, { isArray: true })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Terms of office retrieved successfully')
  async listTerms(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TrusteeTermResponseDto[]> {
    return (await this.trustees.listTerms(id)).map((term) =>
      TrusteeTermResponseDto.fromModel(term),
    );
  }

  @Post(':id/terms')
  @RequirePermissions(PermissionCode.TrusteesManage)
  @ApiOperation({
    summary: 'Record a term of office',
    description: 'Terms of one trustee may not overlap.',
  })
  @ApiWrappedResponse(TrusteeTermResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Term of office recorded successfully')
  async createTerm(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: CreateTrusteeTermDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrusteeTermResponseDto> {
    return TrusteeTermResponseDto.fromModel(
      await this.trustees.createTerm(id, dto, actor),
    );
  }

  @Patch(':id/terms/:termId')
  @RequirePermissions(PermissionCode.TrusteesManage)
  @ApiOperation({
    summary: 'Correct or close a term of office (terms are never deleted)',
  })
  @ApiWrappedResponse(TrusteeTermResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Term of office updated successfully')
  async updateTerm(
    @Param('id', uuidParam('id')) id: string,
    @Param('termId', uuidParam('termId')) termId: string,
    @Body() dto: UpdateTrusteeTermDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrusteeTermResponseDto> {
    return TrusteeTermResponseDto.fromModel(
      await this.trustees.updateTerm(id, termId, dto, actor),
    );
  }
}

@ApiTags('Public: Trust')
@Controller({ path: 'trustees', version: '1' })
export class TrusteesPublicController {
  constructor(private readonly trustees: TrusteesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Active trustees (no contact details)' })
  @ApiWrappedResponse(PublicTrusteeDto, { isArray: true })
  @ResponseMessage('Trustees retrieved successfully')
  async list(): Promise<PublicTrusteeDto[]> {
    return (await this.trustees.listPublic()).map((trustee) =>
      PublicTrusteeDto.fromModel(trustee, this.trustees.mediaUrl),
    );
  }
}
