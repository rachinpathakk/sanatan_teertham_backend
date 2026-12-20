import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { PaymentWebhookController } from './controllers/payment-webhook.controller';
import { RazorpayGateway } from './gateway/razorpay.gateway';
import { PaymentWebhookEvent } from './models/payment-webhook-event.model';
import { PAYMENT_GATEWAY } from './payments.constants';
import { PaymentWebhookService } from './services/payment-webhook.service';

/**
 * The payment gateway (Razorpay) and its webhook endpoint. Donations and event
 * registrations use the gateway and register themselves as handlers for the
 * orders they create.
 */
@Module({
  imports: [SequelizeModule.forFeature([PaymentWebhookEvent])],
  controllers: [PaymentWebhookController],
  providers: [
    RazorpayGateway,
    { provide: PAYMENT_GATEWAY, useExisting: RazorpayGateway },
    PaymentWebhookService,
  ],
  exports: [PAYMENT_GATEWAY, PaymentWebhookService],
})
export class PaymentsModule {}
