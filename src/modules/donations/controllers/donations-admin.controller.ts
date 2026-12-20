import {
  Body,
  Controller,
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
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  DonationResponseDto,
  DonationTotalsDto,
} from '../dto/donation-response.dto';
import {
  ConfirmOfflineDonationDto,
  CreateOfflineDonationDto,
  FailOfflineDonationDto,
  ListDonationsQueryDto,
  UpdateDonationDto,
} from '../dto/donation.dto';
import { DonationsService } from '../services/donations.service';

@ApiTags('Admin: Donations')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/donations', version: '1' })
export class DonationsAdminController {
  constructor(private readonly donations: DonationsService) {}

  @Get()
  @RequirePermissions(PermissionCode.DonationsRead)
  @ApiOperation({ summary: 'List donations (with donor details)' })
  @ApiPaginatedResponse(DonationResponseDto)
  @ResponseMessage('Donations retrieved successfully')
  async list(
    @Query() query: ListDonationsQueryDto,
  ): Promise<PaginatedResult<DonationResponseDto>> {
    return (await this.donations.list(query)).map((donation) =>
      DonationResponseDto.fromModel(donation),
    );
  }

  @Get('totals')
  @RequirePermissions(PermissionCode.DonationsRead)
  @ApiOperation({
    summary: 'Successful, pending and failed donations: how many and how much',
    description: 'Only successful donations are money received.',
  })
  @ApiWrappedResponse(DonationTotalsDto)
  @ResponseMessage('Donation totals retrieved successfully')
  totals(): Promise<DonationTotalsDto> {
    return this.donations.totals();
  }

  @Post('offline')
  @RequirePermissions(PermissionCode.DonationsManage)
  @ApiOperation({
    summary: 'Record an offline donation (cash, cheque, bank transfer, UPI)',
    description:
      'Recorded as PENDING; it counts as received only after POST /admin/donations/{id}/confirm.',
  })
  @ApiWrappedResponse(DonationResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Offline donation recorded successfully')
  async createOffline(
    @Body() dto: CreateOfflineDonationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<DonationResponseDto> {
    return DonationResponseDto.fromModel(
      await this.donations.createOffline(dto, actor),
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.DonationsRead)
  @ApiOperation({
    summary: 'Get a donation with its payment attempts',
  })
  @ApiWrappedResponse(DonationResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Donation retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<DonationResponseDto> {
    return DonationResponseDto.fromModel(await this.donations.get(id));
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.DonationsManage)
  @ApiOperation({
    summary: "Correct the donor's name or email, or the staff notes",
    description:
      'Amount, currency, status, dates and payment method are financial facts and cannot be edited.',
  })
  @ApiWrappedResponse(DonationResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Donation updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateDonationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<DonationResponseDto> {
    return DonationResponseDto.fromModel(
      await this.donations.update(id, dto, actor),
    );
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.DonationsManage)
  @ApiOperation({
    summary: 'Confirm that the money of an offline donation was received',
    description:
      'PENDING offline donations only. Online donations are confirmed by the gateway only.',
  })
  @ApiWrappedResponse(DonationResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Donation confirmed')
  async confirm(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ConfirmOfflineDonationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<DonationResponseDto> {
    return DonationResponseDto.fromModel(
      await this.donations.confirmOffline(id, dto, actor),
    );
  }

  @Post(':id/fail')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.DonationsManage)
  @ApiOperation({
    summary:
      'Mark a PENDING offline donation as FAILED (e.g. a returned cheque)',
  })
  @ApiWrappedResponse(DonationResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Donation marked as failed')
  async fail(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: FailOfflineDonationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<DonationResponseDto> {
    return DonationResponseDto.fromModel(
      await this.donations.failOffline(id, dto, actor),
    );
  }
}
