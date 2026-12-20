import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { PaymentsModule } from '../payments/payments.module';
import { DonationsAdminController } from './controllers/donations-admin.controller';
import { DonationsPublicController } from './controllers/donations-public.controller';
import { Donation } from './models/donation.model';
import { DonationPaymentTransaction } from './models/donation-payment-transaction.model';
import { DonationPaymentsService } from './services/donation-payments.service';
import { DonationsService } from './services/donations.service';

/**
 * Donations into one common pool: online donations through the payment gateway
 * and offline donations recorded by staff. No donor accounts, no receipts and
 * no link to temples or expenses.
 */
@Module({
  imports: [
    SequelizeModule.forFeature([Donation, DonationPaymentTransaction]),
    PaymentsModule,
  ],
  controllers: [DonationsPublicController, DonationsAdminController],
  providers: [DonationPaymentsService, DonationsService],
})
export class DonationsModule {}
