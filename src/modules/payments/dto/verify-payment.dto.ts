import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

/** The values the gateway's checkout returns to the browser after a payment. */
export class VerifyGatewayPaymentDto {
  @ApiProperty({
    example: 'order_Pz8b1EXAMPLE',
    description: 'razorpay_order_id',
  })
  @Matches(/^order_[A-Za-z0-9]{6,40}$/, {
    message: 'gatewayOrderId is not a valid order id',
  })
  gatewayOrderId: string;

  @ApiProperty({
    example: 'pay_Pz8c2EXAMPLE',
    description: 'razorpay_payment_id',
  })
  @Matches(/^pay_[A-Za-z0-9]{6,40}$/, {
    message: 'gatewayPaymentId is not a valid payment id',
  })
  gatewayPaymentId: string;

  @ApiProperty({ description: 'razorpay_signature (hex HMAC-SHA256)' })
  @Matches(/^[a-f0-9]{64}$/, {
    message: 'signature must be a 64-character hex string',
  })
  signature: string;
}
