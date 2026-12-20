import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  Op,
  type Includeable,
  type OrderItem,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { normalizeMoney } from '../../../common/utils/money.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  andWhere,
  escapeLike,
  rangeWhere,
} from '../../../common/utils/query.util';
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
import {
  PaymentGatewayName,
  PaymentTransactionStatus,
} from '../../payments/payments.constants';
import {
  DonationPaymentMethod,
  DonationStatus,
  OFFLINE_PAYMENT_METHODS,
} from '../donations.enums';
import type {
  ConfirmOfflineDonationDto,
  CreateOfflineDonationDto,
  FailOfflineDonationDto,
  ListDonationsQueryDto,
  UpdateDonationDto,
} from '../dto/donation.dto';
import type { DonationTotalsDto } from '../dto/donation-response.dto';
import { Donation } from '../models/donation.model';
import { DonationPaymentTransaction } from '../models/donation-payment-transaction.model';

const ENTITY = 'Donation';

/** Personal data: audit records say that it changed, not its value. */
const PERSONAL_FIELDS = ['donorName', 'donorEmail'] as const;

const ATTEMPTS_INCLUDE: Includeable = {
  model: DonationPaymentTransaction,
  as: 'transactions',
  separate: true,
  order: [
    ['createdAt', 'ASC'],
    ['id', 'ASC'],
  ],
};

const OFFLINE_METHODS: readonly DonationPaymentMethod[] =
  OFFLINE_PAYMENT_METHODS;

function ruleViolation(message: string): AppException {
  return new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.BusinessRuleViolation,
    message,
  );
}

/**
 * Staff side of donations: the donation register, offline donations (cash,
 * cheque, bank transfer, UPI to the trust's account).
 *
 * Financial facts (amount, currency, status, dates, method) cannot be edited.
 * Online donations change status only through verified gateway data
 * (DonationPaymentsService); offline donations are confirmed or marked failed
 * by staff with donations.manage, each step audited. Nothing is ever deleted.
 */
@Injectable()
export class DonationsService {
  constructor(
    @InjectModel(Donation) private readonly donationModel: typeof Donation,
    @InjectModel(DonationPaymentTransaction)
    private readonly paymentModel: typeof DonationPaymentTransaction,
    private readonly numbers: DocumentNumberService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  // --- donation register ------------------------------------------------------

  async list(query: ListDonationsQueryDto): Promise<PaginatedResult<Donation>> {
    const where: WhereOptions<Donation> = {};
    if (query.status) where.status = query.status;
    if (query.paymentMethod) where.paymentMethod = query.paymentMethod;
    const received = rangeWhere(
      query.receivedFrom ? new Date(query.receivedFrom) : undefined,
      query.receivedTo ? new Date(query.receivedTo) : undefined,
    );
    if (received) where.receivedAt = received;

    const direction =
      query.sortBy === 'receivedAt'
        ? `${query.sortOrder} NULLS LAST`
        : query.sortOrder;
    const order: OrderItem[] = [
      [query.sortBy, direction],
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ];
    const { rows, count } = await this.donationModel.findAndCountAll({
      where: andWhere<Donation>(where, this.searchCondition(query.search)),
      include: [ATTEMPTS_INCLUDE],
      offset: query.offset,
      limit: query.limit,
      order,
      distinct: true,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  /** How many donations, and how much, per payment status. */
  async totals(): Promise<DonationTotalsDto> {
    const rows = (await this.donationModel.findAll({
      attributes: [
        'status',
        [this.donationModel.sequelize!.fn('COUNT', '*'), 'count'],
        [
          this.donationModel.sequelize!.fn(
            'SUM',
            this.donationModel.sequelize!.col('amount'),
          ),
          'total',
        ],
      ],
      group: ['status'],
      raw: true,
    })) as unknown as Array<{
      status: DonationStatus;
      count: string;
      total: string;
    }>;
    const of = (status: DonationStatus): { count: number; total: string } => {
      const row = rows.find((item) => item.status === status);
      return {
        count: Number(row?.count ?? 0),
        total: normalizeMoney(row?.total ?? '0'),
      };
    };
    return {
      currency: this.organisation.currency,
      successful: of(DonationStatus.Success),
      pending: of(DonationStatus.Pending),
      failed: of(DonationStatus.Failed),
    };
  }

  /** Donation with every payment attempt. */
  async get(id: string, transaction?: Transaction): Promise<Donation> {
    const donation = await this.donationModel.findByPk(id, {
      include: [ATTEMPTS_INCLUDE],
      transaction,
    });
    if (!donation) throw new ResourceNotFoundException('Donation not found');
    return donation;
  }

  /** The donor's optional details and the staff notes only. */
  async update(
    id: string,
    dto: UpdateDonationDto,
    actor: AuthenticatedUser,
  ): Promise<Donation> {
    await this.transactions.run(async (transaction) => {
      const donation = await this.lock(id, transaction);
      const changes = pickDefined(dto);
      const diff = diffFields(donation.get({ plain: true }), changes, {
        redact: PERSONAL_FIELDS,
      });
      if (Object.keys(diff).length === 0) return;
      donation.set(changes);
      await donation.save({ transaction });
      await this.audit.record(
        {
          action: 'donation.updated',
          entityType: ENTITY,
          entityId: id,
          changes: diff,
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  // --- offline donations --------------------------------------------------------

  /**
   * Records money given outside the gateway as PENDING. It counts as received
   * only after a separate confirmation (e.g. when the cheque clears).
   */
  async createOffline(
    dto: CreateOfflineDonationDto,
    actor: AuthenticatedUser,
  ): Promise<Donation> {
    const currency = this.acceptedCurrency(dto.currency);
    const now = new Date();
    const donationDate = dto.donationDate ? new Date(dto.donationDate) : now;
    if (donationDate > now)
      throw ruleViolation('donationDate cannot be in the future');
    const amount = normalizeMoney(dto.amount);

    const id = await this.transactions.run(async (transaction) => {
      // Numbered in recording order (the year it was recorded), like online donations.
      const donationNumber = await this.numbers.next(
        DocumentNumberType.Donation,
        transaction,
      );
      const donation = await this.donationModel.create(
        {
          donationNumber,
          donorName: dto.donorName || null,
          donorEmail: dto.donorEmail || null,
          amount,
          currency,
          donationDate,
          status: DonationStatus.Pending,
          paymentMethod: dto.paymentMethod,
          notes: dto.notes ?? null,
          recordedBy: actor.id,
        },
        { transaction },
      );
      await this.paymentModel.create(
        {
          donationId: donation.id,
          gateway: PaymentGatewayName.Offline,
          gatewayReference: dto.reference ?? null,
          amount,
          currency,
          status: PaymentTransactionStatus.Created,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'donation.recorded_offline',
          entityType: ENTITY,
          entityId: donation.id,
          changes: {
            donationNumber,
            amount,
            currency,
            paymentMethod: dto.paymentMethod,
            status: DonationStatus.Pending,
          },
          actor,
        },
        transaction,
      );
      return donation.id;
    });
    return this.get(id);
  }

  /** Confirms that the money of an offline donation was received. */
  async confirmOffline(
    id: string,
    dto: ConfirmOfflineDonationDto,
    actor: AuthenticatedUser,
  ): Promise<Donation> {
    await this.transactions.run(async (transaction) => {
      const donation = await this.lockPendingOffline(
        id,
        transaction,
        'confirmed',
      );
      const now = new Date();
      const receivedAt = dto.receivedAt ? new Date(dto.receivedAt) : now;
      if (receivedAt > now)
        throw ruleViolation('receivedAt cannot be in the future');
      if (receivedAt < donation.donationDate)
        throw ruleViolation('receivedAt cannot be before the donation date');

      const attempt = await this.offlineAttempt(donation, transaction);
      attempt.status = PaymentTransactionStatus.Success;
      attempt.verifiedAt = now;
      if (dto.reference !== undefined) attempt.gatewayReference = dto.reference;
      await attempt.save({ transaction });

      donation.status = DonationStatus.Success;
      donation.receivedAt = receivedAt;
      await donation.save({ transaction });
      await this.audit.record(
        {
          action: 'donation.confirmed',
          entityType: ENTITY,
          entityId: id,
          changes: {
            status: {
              from: DonationStatus.Pending,
              to: DonationStatus.Success,
            },
            receivedAt: { from: null, to: receivedAt.toISOString() },
          },
          metadata: { note: dto.note ?? null },
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  /** Marks an offline donation that never arrived (e.g. a returned cheque) as FAILED. */
  async failOffline(
    id: string,
    dto: FailOfflineDonationDto,
    actor: AuthenticatedUser,
  ): Promise<Donation> {
    await this.transactions.run(async (transaction) => {
      const donation = await this.lockPendingOffline(
        id,
        transaction,
        'marked as failed',
      );
      const attempt = await this.offlineAttempt(donation, transaction);
      attempt.status = PaymentTransactionStatus.Failed;
      attempt.failureReason = dto.reason;
      await attempt.save({ transaction });
      donation.status = DonationStatus.Failed;
      await donation.save({ transaction });
      await this.audit.record(
        {
          action: 'donation.failed',
          entityType: ENTITY,
          entityId: id,
          changes: {
            status: { from: DonationStatus.Pending, to: DonationStatus.Failed },
          },
          metadata: { reason: dto.reason },
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  // --- helpers ------------------------------------------------------------------

  /** Searches the donation number and the donor's name and email. */
  private searchCondition(
    term: string | undefined,
  ): WhereOptions<Donation> | undefined {
    const trimmed = term?.trim();
    if (!trimmed) return undefined;
    const pattern = `%${escapeLike(trimmed)}%`;
    return {
      [Op.or]: [
        { donationNumber: { [Op.iLike]: pattern } },
        { donorName: { [Op.iLike]: pattern } },
        { donorEmail: { [Op.iLike]: pattern } },
      ],
    };
  }

  private async lock(id: string, transaction: Transaction): Promise<Donation> {
    const donation = await this.donationModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!donation) throw new ResourceNotFoundException('Donation not found');
    return donation;
  }

  private async lockPendingOffline(
    id: string,
    transaction: Transaction,
    verb: string,
  ): Promise<Donation> {
    const donation = await this.lock(id, transaction);
    if (!OFFLINE_METHODS.includes(donation.paymentMethod)) {
      throw ruleViolation(
        `Online donations are confirmed only by the payment gateway and cannot be ${verb} manually`,
      );
    }
    if (donation.status !== DonationStatus.Pending) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.InvalidStateTransition,
        `Only a PENDING donation can be ${verb}; this one is ${donation.status}`,
      );
    }
    return donation;
  }

  /** The offline payment row of a donation (created with it). */
  private async offlineAttempt(
    donation: Donation,
    transaction: Transaction,
  ): Promise<DonationPaymentTransaction> {
    const attempt = await this.paymentModel.findOne({
      where: { donationId: donation.id, gateway: PaymentGatewayName.Offline },
      order: [['createdAt', 'DESC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    return (
      attempt ??
      this.paymentModel.build({
        donationId: donation.id,
        gateway: PaymentGatewayName.Offline,
        amount: donation.amount,
        currency: donation.currency,
        status: PaymentTransactionStatus.Created,
      })
    );
  }

  private acceptedCurrency(currency: string | undefined): string {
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
}
