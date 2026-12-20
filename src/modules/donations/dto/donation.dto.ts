import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  IsMoneyAmount,
  Trim,
  TrimLowercase,
  TrimUppercase,
} from '../../../common/validators/validation.decorators';
import { VerifyGatewayPaymentDto } from '../../payments/dto/verify-payment.dto';
import {
  DonationPaymentMethod,
  DonationStatus,
  OFFLINE_PAYMENT_METHODS,
  type OfflinePaymentMethod,
} from '../donations.enums';

/** Largest single donation accepted through the API. */
export const MAX_DONATION_AMOUNT = '10000000.00';

/** Who gave: both optional, and kept on the donation itself. */
export class DonorFieldsDto {
  @ApiPropertyOptional({
    maxLength: 200,
    nullable: true,
    type: String,
    description: 'Optional. Never shown publicly.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  donorName?: string | null;

  @ApiPropertyOptional({
    maxLength: 254,
    nullable: true,
    type: String,
    description: 'Optional. Never shown publicly.',
  })
  @IsOptional()
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  donorEmail?: string | null;
}

export class CreateOnlineDonationDto extends DonorFieldsDto {
  @ApiProperty({
    example: '1001.00',
    description: 'In the organisation currency; at least 1.00.',
    type: String,
  })
  @IsMoneyAmount({ max: MAX_DONATION_AMOUNT })
  amount: string;

  @ApiPropertyOptional({
    example: 'INR',
    description: 'Must be the organisation currency (default).',
  })
  @IsOptional()
  @TrimUppercase()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;
}

/** The values the gateway's checkout returns to the browser after payment. */
export class VerifyDonationPaymentDto extends VerifyGatewayPaymentDto {}

export class CreateOfflineDonationDto extends DonorFieldsDto {
  @ApiProperty({ example: '5000.00', type: String })
  @IsMoneyAmount({ max: MAX_DONATION_AMOUNT })
  amount: string;

  @ApiPropertyOptional({
    example: 'INR',
    description: 'Must be the organisation currency (default).',
  })
  @IsOptional()
  @TrimUppercase()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @ApiProperty({ enum: OFFLINE_PAYMENT_METHODS })
  @IsIn(OFFLINE_PAYMENT_METHODS)
  paymentMethod: OfflinePaymentMethod;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'When the donation was made (default now); not in the future.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  donationDate?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Cheque number, bank or UPI transaction reference.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  reference?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ConfirmOfflineDonationDto {
  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'When the money was received (e.g. cheque cleared); default now; not in the future.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedAt?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Bank, UPI or cheque reference (replaces the recorded one).',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  reference?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Kept in the audit log.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class FailOfflineDonationDto {
  @ApiProperty({ maxLength: 500, example: 'Cheque returned unpaid' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

/** Only the donor's details and the staff notes can change; amount, currency, status and dates are financial facts. */
export class UpdateDonationDto extends DonorFieldsDto {
  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 2000 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

const DONATION_SORT_FIELDS = [
  'donationDate',
  'receivedAt',
  'amount',
  'createdAt',
] as const;

export class ListDonationsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: DonationStatus })
  @IsOptional()
  @IsEnum(DonationStatus)
  status?: DonationStatus;

  @ApiPropertyOptional({ enum: DonationPaymentMethod })
  @IsOptional()
  @IsEnum(DonationPaymentMethod)
  paymentMethod?: DonationPaymentMethod;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'receivedAt from (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'receivedAt to (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedTo?: string;

  @ApiPropertyOptional({ enum: DONATION_SORT_FIELDS, default: 'donationDate' })
  @IsOptional()
  @IsIn(DONATION_SORT_FIELDS)
  sortBy: (typeof DONATION_SORT_FIELDS)[number] = 'donationDate';
}
