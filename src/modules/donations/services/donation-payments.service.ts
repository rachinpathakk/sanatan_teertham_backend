import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Transaction } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import {
  normalizeMoney,
  toMinorUnits,
  toMinorUnitsBig,
} from '../../../common/utils/money.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import {
  DocumentNumberService,
  DocumentNumberType,
} from '../../../database/document-number.service';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  CheckoutDetails,
  GatewayOrder,
  GatewayPayment,
  PaymentGateway,
} from '../../payments/gateway/payment-gateway.interface';
import {
  PAYMENT_GATEWAY,
  PaymentGatewayName,
  PaymentTransactionStatus,
  type PaymentWebhookEventType,
} from '../../payments/payments.constants';
import {
  failureReason,
  paymentMismatch,
  safeGatewayMetadata,
  truncate,
  type PaymentOutcome,
  type PaymentSource,
} from '../../payments/payment.util';
import {
  PaymentWebhookService,
  type PaymentOrderHandler,
} from '../../payments/services/payment-webhook.service';
import { DonationPaymentMethod, DonationStatus } from '../donations.enums';
import type {
  CreateOnlineDonationDto,
  VerifyDonationPaymentDto,
} from '../dto/donation.dto';
import { Donation } from '../models/donation.model';
import { DonationPaymentTransaction } from '../models/donation-payment-transaction.model';

const ENTITY = 'Donation';
const MIN_ONLINE_AMOUNT_MINOR = 100n;

/**
 * Online donations through the payment gateway.
 *
 * Money is recorded as received only when the gateway itself says so:
 *   - checkout: the browser sends the order id, payment id and checkout
 *     signature; the signature is checked with the key secret, then the
 *     payment is FETCHED from the gateway and its status, order, amount and
 *     currency are compared with the donation;
 *   - webhook: the gateway's signed notification (see PaymentWebhookService).
 * Both paths end in applyPayment(), which locks the donation row, is
 * idempotent per gateway payment id. Anything that does not match is kept for
 * staff review instead of being counted.
 */
@Injectable()
export class DonationPaymentsService
  implements OnModuleInit, PaymentOrderHandler
{
  readonly kind = 'donation';
  private readonly logger = new Logger(DonationPaymentsService.name);

  constructor(
    @InjectModel(Donation) private readonly donationModel: typeof Donation,
    @InjectModel(DonationPaymentTransaction)
    private readonly paymentModel: typeof DonationPaymentTransaction,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly webhooks: PaymentWebhookService,
    private readonly numbers: DocumentNumberService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  onModuleInit(): void {
    this.webhooks.register(this);
  }

  /**
   * Records a PENDING donation and creates the gateway order for it. The
   * order is created outside any database transaction (no HTTP inside
   * transactions); if it fails, the donation is marked FAILED.
   */
  async createOnline(
    dto: CreateOnlineDonationDto,
  ): Promise<{ donation: Donation; checkout: CheckoutDetails }> {
    this.assertGatewayReady();
    const currency = this.acceptedCurrency(dto.currency);
    if (toMinorUnitsBig(dto.amount) < MIN_ONLINE_AMOUNT_MINOR) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'The minimum online donation is 1.00',
      );
    }
    const amount = normalizeMoney(dto.amount);

    const donation = await this.transactions.run(async (transaction) => {
      const donationNumber = await this.numbers.next(
        DocumentNumberType.Donation,
        transaction,
      );
      const created = await this.donationModel.create(
        {
          donationNumber,
          donorName: dto.donorName || null,
          donorEmail: dto.donorEmail || null,
          amount,
          currency,
          status: DonationStatus.Pending,
          paymentMethod: DonationPaymentMethod.Online,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'donation.created',
          entityType: ENTITY,
          entityId: created.id,
          changes: {
            donationNumber,
            amount,
            currency,
            paymentMethod: DonationPaymentMethod.Online,
          },
        },
        transaction,
      );
      return created;
    });

    let order: GatewayOrder;
    try {
      order = await this.gateway.createOrder({
        amountMinor: toMinorUnits(amount),
        currency,
        receipt: donation.donationNumber,
        notes: { kind: this.kind, donationNumber: donation.donationNumber },
      });
    } catch (error) {
      await this.recordOrderFailure(donation);
      throw error;
    }

    await this.paymentModel.create({
      donationId: donation.id,
      gateway: PaymentGatewayName.Razorpay,
      gatewayOrderId: order.id,
      amount,
      currency,
      status: PaymentTransactionStatus.Created,
    });
    return {
      donation,
      checkout: {
        gateway: this.gateway.name,
        keyId: this.gateway.publicKeyId(),
        orderId: order.id,
        amountMinor: order.amountMinor,
        currency,
      },
    };
  }

  /** Verifies a checkout result server-side (signature + gateway fetch) and applies it. */
  async verifyCheckout(
    donationId: string,
    dto: VerifyDonationPaymentDto,
  ): Promise<Donation> {
    this.assertGatewayReady();
    if ((await this.donationModel.count({ where: { id: donationId } })) === 0) {
      throw new ResourceNotFoundException('Donation not found');
    }
    const order = await this.paymentModel.findOne({
      where: {
        donationId,
        gateway: PaymentGatewayName.Razorpay,
        gatewayOrderId: dto.gatewayOrderId,
      },
      attributes: ['id'],
    });
    if (!order) {
      throw this.verificationFailed(
        'The payment does not belong to this donation',
      );
    }
    if (
      !this.gateway.verifyCheckoutSignature(
        dto.gatewayOrderId,
        dto.gatewayPaymentId,
        dto.signature,
      )
    ) {
      this.logger.warn(
        { donationId },
        'Rejected a donation checkout with an invalid signature',
      );
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PaymentSignatureInvalid,
        'The payment signature is not valid',
      );
    }
    // The source of truth: the gateway's own record of the payment.
    const payment = await this.gateway.fetchPayment(dto.gatewayPaymentId);
    if (payment.orderId !== dto.gatewayOrderId) {
      this.logger.warn(
        { donationId },
        'Rejected a donation checkout whose payment belongs to another order',
      );
      throw this.verificationFailed(
        'The payment does not belong to this donation',
      );
    }
    const outcome = await this.transactions.run((transaction) =>
      this.applyPayment(
        donationId,
        dto.gatewayOrderId,
        payment,
        'checkout',
        transaction,
      ),
    );
    if (outcome === 'requires_review') {
      throw this.verificationFailed(
        'The payment could not be matched to the donation; it has been flagged for review',
      );
    }
    return this.getStatus(donationId);
  }

  /** Public status (no donor details). */
  async getStatus(donationId: string): Promise<Donation> {
    const donation = await this.donationModel.findByPk(donationId);
    if (!donation) throw new ResourceNotFoundException('Donation not found');
    return donation;
  }

  /** PaymentOrderHandler: a verified webhook for one of our orders. */
  async handleWebhookPayment(
    _event: PaymentWebhookEventType,
    payment: GatewayPayment,
    transaction: Transaction,
  ): Promise<string | null> {
    if (!payment.orderId) return null;
    const order = await this.paymentModel.findOne({
      where: {
        gateway: PaymentGatewayName.Razorpay,
        gatewayOrderId: payment.orderId,
      },
      attributes: ['donationId'],
      transaction,
    });
    if (!order) return null;
    return this.applyPayment(
      order.donationId,
      payment.orderId,
      payment,
      'webhook',
      transaction,
    );
  }

  /**
   * Applies the gateway's record of a payment to a donation, inside
   * `transaction`. Locks the donation first (both the checkout and the
   * webhook path do), so concurrent deliveries are serialised.
   */
  async applyPayment(
    donationId: string,
    orderId: string,
    payment: GatewayPayment,
    source: PaymentSource,
    transaction: Transaction,
  ): Promise<PaymentOutcome> {
    if (payment.orderId !== orderId) {
      // Callers look the order up from the payment (webhook) or check it first
      // (checkout); never attach a payment of another order to this donation.
      throw this.verificationFailed(
        'The payment does not belong to this donation',
      );
    }
    const donation = await this.donationModel.findByPk(donationId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!donation) throw new ResourceNotFoundException('Donation not found');
    const attempts = await this.paymentModel.findAll({
      where: { donationId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    const own = attempts.find(
      (attempt) =>
        attempt.gateway === PaymentGatewayName.Razorpay &&
        attempt.gatewayPaymentId === payment.id,
    );
    if (own?.status === PaymentTransactionStatus.Success)
      return 'already_confirmed';
    if (own?.status === PaymentTransactionStatus.RequiresReview)
      return 'requires_review';

    const unusedOrderRow = attempts.find(
      (attempt) =>
        attempt.gateway === PaymentGatewayName.Razorpay &&
        attempt.gatewayOrderId === orderId &&
        !attempt.gatewayPaymentId,
    );
    const attempt =
      own ??
      unusedOrderRow ??
      this.paymentModel.build({
        donationId,
        gateway: PaymentGatewayName.Razorpay,
        gatewayOrderId: orderId,
        amount: donation.amount,
        currency: donation.currency,
        status: PaymentTransactionStatus.Created,
      });
    attempt.gatewayPaymentId = payment.id;
    attempt.gatewayMetadata = safeGatewayMetadata(payment);

    const mismatch = paymentMismatch(donation, payment);
    switch (payment.status) {
      case 'captured': {
        if (mismatch)
          return this.flagForReview(
            donation,
            attempt,
            mismatch,
            source,
            transaction,
          );
        if (donation.status === DonationStatus.Success) {
          return this.flagForReview(
            donation,
            attempt,
            'DUPLICATE_PAYMENT: the donation was already paid by another payment',
            source,
            transaction,
          );
        }
        const now = new Date();
        attempt.status = PaymentTransactionStatus.Success;
        attempt.verifiedAt = now;
        attempt.failureReason = null;
        await attempt.save({ transaction });
        const from = donation.status;
        donation.status = DonationStatus.Success;
        donation.receivedAt = now;
        await donation.save({ transaction });
        await this.audit.record(
          {
            action: 'donation.payment_confirmed',
            entityType: ENTITY,
            entityId: donation.id,
            changes: { status: { from, to: DonationStatus.Success } },
            metadata: { source, gatewayPaymentId: payment.id },
          },
          transaction,
        );
        return 'confirmed';
      }
      case 'authorized': {
        if (mismatch)
          return this.flagForReview(
            donation,
            attempt,
            mismatch,
            source,
            transaction,
          );
        // Authorised money is not yet captured: nothing is counted until it is.
        if (attempt.status === PaymentTransactionStatus.Created)
          attempt.status = PaymentTransactionStatus.Authorized;
        await attempt.save({ transaction });
        return 'authorized';
      }
      case 'failed': {
        attempt.status = PaymentTransactionStatus.Failed;
        attempt.failureReason = failureReason(payment);
        await attempt.save({ transaction });
        if (donation.status === DonationStatus.Pending) {
          donation.status = DonationStatus.Failed;
          await donation.save({ transaction });
          await this.audit.record(
            {
              action: 'donation.payment_failed',
              entityType: ENTITY,
              entityId: donation.id,
              changes: {
                status: {
                  from: DonationStatus.Pending,
                  to: DonationStatus.Failed,
                },
              },
              metadata: {
                source,
                gatewayPaymentId: payment.id,
                errorCode: payment.errorCode,
              },
            },
            transaction,
          );
        }
        return 'failed';
      }
      case 'refunded':
        return this.flagForReview(
          donation,
          attempt,
          'REFUNDED_AT_GATEWAY: refunds are not recorded by this system',
          source,
          transaction,
        );
      default:
        return 'ignored';
    }
  }

  // --- helpers -----------------------------------------------------------------

  private async flagForReview(
    donation: Donation,
    attempt: DonationPaymentTransaction,
    reason: string,
    source: PaymentSource,
    transaction: Transaction,
  ): Promise<PaymentOutcome> {
    attempt.status = PaymentTransactionStatus.RequiresReview;
    attempt.failureReason = truncate(reason, 500);
    await attempt.save({ transaction });
    await this.audit.record(
      {
        action: 'donation.payment_review_required',
        entityType: ENTITY,
        entityId: donation.id,
        metadata: {
          source,
          gatewayPaymentId: attempt.gatewayPaymentId,
          reason,
        },
      },
      transaction,
    );
    this.logger.warn(
      { donationId: donation.id, reason: reason.split(':')[0] },
      'Donation payment needs review',
    );
    return 'requires_review';
  }

  private async recordOrderFailure(donation: Donation): Promise<void> {
    await this.transactions.run(async (transaction) => {
      await this.paymentModel.create(
        {
          donationId: donation.id,
          gateway: PaymentGatewayName.Razorpay,
          amount: donation.amount,
          currency: donation.currency,
          status: PaymentTransactionStatus.Failed,
          failureReason: 'The gateway order could not be created',
        },
        { transaction },
      );
      await this.donationModel.update(
        { status: DonationStatus.Failed },
        {
          where: { id: donation.id, status: DonationStatus.Pending },
          transaction,
        },
      );
      await this.audit.record(
        {
          action: 'donation.payment_failed',
          entityType: ENTITY,
          entityId: donation.id,
          changes: {
            status: { from: DonationStatus.Pending, to: DonationStatus.Failed },
          },
          metadata: { reason: 'ORDER_CREATION_FAILED' },
        },
        transaction,
      );
    });
  }

  private assertGatewayReady(): void {
    if (!this.gateway.isConfigured()) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.PaymentsNotConfigured,
        'Online donations are not available at the moment',
      );
    }
  }

  /** Only the organisation currency is accepted, so totals never mix currencies. */
  acceptedCurrency(currency: string | undefined): string {
    const accepted = this.organisation.currency;
    if (currency && currency !== accepted) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.CurrencyNotSupported,
        `Donations are accepted in ${accepted} only`,
      );
    }
    return accepted;
  }

  private verificationFailed(message: string): AppException {
    return new AppException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCode.PaymentVerificationFailed,
      message,
    );
  }
}
