import { HttpStatus, Inject, Injectable } from '@nestjs/common';

import { ErrorCode } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { dateOnlyInTimeZone } from '../../../common/utils/date.util';
import { diffFields } from '../../../common/utils/object.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import {
  assertNotInFuture,
  ruleViolation,
} from '../../temple-development/temple-development.rules';
import type {
  ChangeDevelopmentStatusDto,
  ChangeVisitorStatusDto,
} from '../dto/temple.dto';
import type { Temple } from '../models/temple.model';
import {
  CLOSED_STATUSES,
  DevelopmentStatus,
  type OperationalStatus,
} from '../temples.enums';
import { closureFields, statusExplanation } from './temple-status.rules';
import { TemplesService } from './temples.service';

const ENTITY = 'Temple';

/**
 * A temple's two independent statuses, each changed on its own and audited:
 *   - the development status (temple_progress.manage): any status can follow
 *     any other, whichever is true now, with a public explanation (required
 *     while on hold or under renovation). The audit log keeps the earlier ones;
 *   - the visitor availability (temples.change_status), with the closure
 *     reason the public is shown.
 * Completing the building does not open the temple, and closing it does not
 * change its development status.
 */
@Injectable()
export class TempleStatusService {
  constructor(
    private readonly temples: TemplesService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  /**
   * Sets the development status and its public explanation, or corrects the
   * explanation of the current status. The effective date defaults to today;
   * for COMPLETED, a given one is the completion date, and leaving COMPLETED
   * clears it. The visitor status is never touched.
   */
  async changeDevelopmentStatus(
    id: string,
    dto: ChangeDevelopmentStatusDto,
    actor: AuthenticatedUser,
  ): Promise<Temple> {
    const explanation = statusExplanation(dto.status, dto, this.today());
    await this.transactions.run(async (transaction) => {
      const temple = await this.temples.lock(id, transaction);
      const same = temple.developmentStatus === dto.status;
      const next = {
        developmentStatus: dto.status,
        ...explanation,
        statusEffectiveDate:
          explanation.statusEffectiveDate ??
          (same && temple.statusEffectiveDate
            ? temple.statusEffectiveDate
            : this.today()),
        actualCompletionDate:
          dto.status !== DevelopmentStatus.Completed
            ? null
            : (explanation.statusEffectiveDate ??
              (same ? (temple.actualCompletionDate ?? null) : null)),
      };
      const diff = diffFields(temple.get({ plain: true }), next);
      if (Object.keys(diff).length === 0)
        throw this.unchanged(`The temple is already ${dto.status}`);
      temple.set({ ...next, updatedBy: actor.id });
      await temple.save({ transaction });
      await this.audit.record(
        {
          action: same
            ? 'temple.development_status_explained'
            : 'temple.development_status_changed',
          entityType: ENTITY,
          entityId: id,
          changes: diff,
          actor,
        },
        transaction,
      );
    });
    return this.temples.getAdmin(id);
  }

  /**
   * Changes whether visitors can come, or updates the closure details of a
   * closed temple. A closed status needs a reason; closedSince defaults to
   * today. The development status is never touched.
   */
  async changeVisitorStatus(
    id: string,
    dto: ChangeVisitorStatusDto,
    actor: AuthenticatedUser,
  ): Promise<Temple> {
    const closed = CLOSED_STATUSES.includes(dto.status);
    const closure = closureFields(dto.status, {
      closureReason: dto.closureReason,
      closedSince: dto.closedSince,
      expectedReopeningDate: dto.expectedReopeningDate,
    });
    await this.transactions.run(async (transaction) => {
      const temple = await this.temples.lock(id, transaction);
      const from: OperationalStatus = temple.operationalStatus;
      if (closed && !closure.closedSince) {
        // Keep the original date when only the details of a closure change.
        closure.closedSince =
          from === dto.status && temple.closedSince
            ? temple.closedSince
            : this.today();
      }
      if (closure.closedSince) {
        assertNotInFuture(closure.closedSince, this.today(), 'closedSince');
        if (
          closure.expectedReopeningDate &&
          closure.expectedReopeningDate < closure.closedSince
        ) {
          throw ruleViolation(
            'expectedReopeningDate must not be before closedSince',
          );
        }
      }
      const next = { operationalStatus: dto.status, ...closure };
      const diff = diffFields(temple.get({ plain: true }), next);
      if (Object.keys(diff).length === 0) {
        throw this.unchanged(`The temple is already ${dto.status}`);
      }
      temple.set({ ...next, updatedBy: actor.id });
      await temple.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.visitor_status_changed',
          entityType: ENTITY,
          entityId: id,
          changes: diff,
          metadata: dto.note ? { note: dto.note } : undefined,
          actor,
        },
        transaction,
      );
    });
    return this.temples.getAdmin(id);
  }

  private unchanged(message: string): AppException {
    return new AppException(
      HttpStatus.CONFLICT,
      ErrorCode.InvalidStateTransition,
      message,
    );
  }

  private today(): string {
    return dateOnlyInTimeZone(new Date(), this.organisation.timezone);
  }
}
