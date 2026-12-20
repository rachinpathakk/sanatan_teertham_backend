import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { PUBLIC_FORM_THROTTLE } from '../../../common/constants/throttle.constants';
import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import {
  DonationCheckoutDto,
  DonationStatusDto,
} from '../dto/donation-response.dto';
import {
  CreateOnlineDonationDto,
  VerifyDonationPaymentDto,
} from '../dto/donation.dto';
import { DonationPaymentsService } from '../services/donation-payments.service';

/**
 * Public online donations. The browser never decides that a payment
 * succeeded: it only passes on what the checkout returned, and the server
 * checks the signature and fetches the payment from the gateway. Responses
 * carry no donor details.
 */
@ApiTags('Donations')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'donations', version: '1' })
export class DonationsPublicController {
  constructor(private readonly payments: DonationPaymentsService) {}

  @Post()
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'Start an online donation',
    description:
      'Records a PENDING donation and creates a gateway order. Open the checkout with the returned values, ' +
      'then send its result to POST /donations/{id}/verify. The donor name and email are optional; no account is ' +
      'needed. Donations go to one common pool and are never linked to a temple.',
  })
  @ApiWrappedResponse(DonationCheckoutDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  @ResponseMessage('Donation created; complete the payment to confirm it')
  async create(
    @Body() dto: CreateOnlineDonationDto,
  ): Promise<DonationCheckoutDto> {
    const { donation, checkout } = await this.payments.createOnline(dto);
    return DonationCheckoutDto.of(donation, checkout);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'Verify the checkout result of an online donation',
    description:
      'Checks the checkout signature, then fetches the payment from the gateway. The donation becomes SUCCESS ' +
      'only when the gateway reports the payment as captured for the exact amount. ' +
      'An authorised but not yet captured payment leaves it PENDING until the gateway webhook confirms it.',
  })
  @ApiWrappedResponse(DonationStatusDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  @ResponseMessage('Payment verified')
  async verify(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: VerifyDonationPaymentDto,
  ): Promise<DonationStatusDto> {
    return DonationStatusDto.fromModel(
      await this.payments.verifyCheckout(id, dto),
    );
  }

  @Get(':id/status')
  @ApiOperation({ summary: 'Status of a donation (no donor details)' })
  @ApiWrappedResponse(DonationStatusDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Donation status retrieved successfully')
  async status(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<DonationStatusDto> {
    return DonationStatusDto.fromModel(await this.payments.getStatus(id));
  }
}
