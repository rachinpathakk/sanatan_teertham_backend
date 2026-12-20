import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull, pickFields } from '../../../common/utils/dto.util';
import type { CheckoutDetails } from '../../payments/gateway/payment-gateway.interface';
import {
  PaymentGatewayName,
  PaymentTransactionStatus,
} from '../../payments/payments.constants';
import { DonationPaymentMethod, DonationStatus } from '../donations.enums';
import type { Donation } from '../models/donation.model';
import type { DonationPaymentTransaction } from '../models/donation-payment-transaction.model';

export class CheckoutDetailsDto implements CheckoutDetails {
  @ApiProperty({ example: 'RAZORPAY' }) gateway: string;
  @ApiProperty({ description: 'Public key id for the checkout script.' })
  keyId: string;
  @ApiProperty({ example: 'order_Pz8b1EXAMPLE' }) orderId: string;
  @ApiProperty({
    example: 100100,
    description: 'Amount in minor units (paise).',
  })
  amountMinor: number;
  @ApiProperty({ example: 'INR' }) currency: string;
}

/** Public view of a donation's state: no donor details. */
export class DonationStatusDto {
  @ApiProperty({ format: 'uuid' }) donationId: string;
  @ApiProperty({ example: 'DON-2026-000042' }) donationNumber: string;
  @ApiProperty({ enum: DonationStatus }) status: DonationStatus;
  @ApiProperty({ example: '1001.00' }) amount: string;
  @ApiProperty({ example: 'INR' }) currency: string;

  static fromModel(donation: Donation): DonationStatusDto {
    return Object.assign(new DonationStatusDto(), {
      donationId: donation.id,
      donationNumber: donation.donationNumber,
      status: donation.status,
      amount: donation.amount,
      currency: donation.currency,
    });
  }
}

export class DonationCheckoutDto extends DonationStatusDto {
  @ApiProperty({
    type: CheckoutDetailsDto,
    description: "Open the gateway's checkout with these values.",
  })
  checkout: CheckoutDetailsDto;

  static of(
    donation: Donation,
    checkout: CheckoutDetails,
  ): DonationCheckoutDto {
    return Object.assign(
      new DonationCheckoutDto(),
      DonationStatusDto.fromModel(donation),
      {
        checkout: Object.assign(new CheckoutDetailsDto(), checkout),
      },
    );
  }
}

export class DonationTransactionResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: PaymentGatewayName }) gateway: PaymentGatewayName;
  @ApiPropertyOptional({ nullable: true, type: String }) gatewayOrderId:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) gatewayPaymentId:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) gatewayReference:
    string | null;
  @ApiProperty() amount: string;
  @ApiProperty() currency: string;
  @ApiProperty({ enum: PaymentTransactionStatus })
  status: PaymentTransactionStatus;
  @ApiPropertyOptional({ nullable: true, type: String }) failureReason:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  verifiedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Object })
  gatewayMetadata: Record<string, unknown> | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromModel(
    row: DonationPaymentTransaction,
  ): DonationTransactionResponseDto {
    return Object.assign(new DonationTransactionResponseDto(), {
      ...pickFields(row, [
        'id',
        'gateway',
        'amount',
        'currency',
        'status',
        'createdAt',
        'updatedAt',
      ]),
      gatewayOrderId: orNull(row.gatewayOrderId),
      gatewayPaymentId: orNull(row.gatewayPaymentId),
      gatewayReference: orNull(row.gatewayReference),
      failureReason: orNull(row.failureReason),
      verifiedAt: orNull(row.verifiedAt),
      gatewayMetadata: orNull(row.gatewayMetadata),
    });
  }
}

/** The reference staff look a payment up by: the successful attempt's, else the latest one's. */
function referenceOf(
  transactions: DonationPaymentTransaction[] | undefined,
): string | null {
  const row =
    transactions?.find(
      (attempt) => attempt.status === PaymentTransactionStatus.Success,
    ) ?? transactions?.at(-1);
  return (
    row?.gatewayPaymentId ??
    row?.gatewayReference ??
    row?.gatewayOrderId ??
    null
  );
}

export class DonationTotalDto {
  @ApiProperty({ example: 12 }) count: number;
  @ApiProperty({ example: '150000.00' }) total: string;
}

/** Totals per payment status. Only `successful` is money received. */
export class DonationTotalsDto {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({ type: DonationTotalDto }) successful: DonationTotalDto;
  @ApiProperty({ type: DonationTotalDto }) pending: DonationTotalDto;
  @ApiProperty({ type: DonationTotalDto }) failed: DonationTotalDto;
}

export class DonationResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'DON-2026-000042' }) donationNumber: string;
  @ApiProperty({ example: '1001.00' }) amount: string;
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({ enum: DonationStatus }) status: DonationStatus;
  @ApiProperty({ enum: DonationPaymentMethod })
  paymentMethod: DonationPaymentMethod;
  @ApiProperty({ format: 'date-time' }) donationDate: Date;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  receivedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String }) notes: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) donorName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) donorEmail:
    string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      "The gateway's payment id (or order id before payment), or the bank, UPI or cheque reference.",
  })
  transactionReference: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  recordedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
  @ApiPropertyOptional({
    type: [DonationTransactionResponseDto],
    description: 'Payment attempts, oldest first.',
  })
  transactions?: DonationTransactionResponseDto[];

  static fromModel(donation: Donation): DonationResponseDto {
    return Object.assign(new DonationResponseDto(), {
      ...pickFields(donation, [
        'id',
        'donationNumber',
        'amount',
        'currency',
        'status',
        'paymentMethod',
        'donationDate',
        'createdAt',
        'updatedAt',
      ]),
      receivedAt: orNull(donation.receivedAt),
      notes: orNull(donation.notes),
      donorName: orNull(donation.donorName),
      donorEmail: orNull(donation.donorEmail),
      transactionReference: referenceOf(donation.transactions),
      recordedBy: orNull(donation.recordedBy),
      transactions: donation.transactions?.map((row) =>
        DonationTransactionResponseDto.fromModel(row),
      ),
    });
  }
}
