import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { ApiErrorResponses } from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { SkipResponseWrap } from '../../../common/decorators/response.decorators';
import {
  PaymentWebhookService,
  type WebhookResult,
} from '../services/payment-webhook.service';

@ApiTags('Webhooks')
@Controller({ path: 'webhooks', version: '1' })
export class PaymentWebhookController {
  constructor(private readonly webhooks: PaymentWebhookService) {}

  /**
   * Razorpay webhook endpoint. Configure it in the Razorpay dashboard for the
   * payment.authorized, payment.captured, payment.failed and order.paid events,
   * with the secret set as RAZORPAY_WEBHOOK_SECRET.
   */
  @Public()
  @Post('razorpay')
  @HttpCode(HttpStatus.OK)
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Razorpay payment webhook (called by Razorpay, not by clients)',
    description:
      'The X-Razorpay-Signature header must be the HMAC-SHA256 of the raw body with the webhook secret. ' +
      'Deliveries are de-duplicated by X-Razorpay-Event-Id.',
  })
  @ApiHeader({ name: 'X-Razorpay-Signature', required: true })
  @ApiHeader({ name: 'X-Razorpay-Event-Id', required: false })
  @ApiOkResponse({ description: 'Received (processed, ignored or duplicate).' })
  @ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.SERVICE_UNAVAILABLE)
  async razorpay(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
  ): Promise<{ received: true } & WebhookResult> {
    const result = await this.webhooks.handle(req.rawBody, signature, eventId);
    return { received: true, ...result };
  }
}
