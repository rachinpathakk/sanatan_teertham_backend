import { Inject, Injectable } from '@nestjs/common';

import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { dateOnlyInTimeZone } from '../../../common/utils/date.util';
import { normalizeMoney } from '../../../common/utils/money.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { TransactionManager } from '../../../database/transaction.manager';
import { AccessControlService } from '../../access-control/services/access-control.service';
import { AuditService } from '../../audit/services/audit.service';
import type {
  SetTempleBudgetDto,
  UpdateDevelopmentPlanDto,
} from '../../temples/dto/temple.dto';
import type { Temple } from '../../temples/models/temple.model';
import { TemplesService } from '../../temples/services/temples.service';
import {
  assertDateOrder,
  assertNotInFuture,
  ruleViolation,
} from '../temple-development.rules';
import {
  TempleFinanceService,
  type PublicTempleFinance,
  type TempleFinancialSummary,
} from './temple-finance.service';

const ENTITY = 'Temple';

/**
 * A temple's development plan and budget and its financial summary. The plan (vision, purpose, planned development, dates, manager)
 * needs temple_development.manage; the budget temple_budgets.manage.
 */
@Injectable()
export class TempleDevelopmentService {
  constructor(
    private readonly temples: TemplesService,
    private readonly finance: TempleFinanceService,
    private readonly accessControl: AccessControlService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  /** Changes the development plan; omitted fields stay, null clears. Audited as temple.plan_updated. */
  async updatePlan(
    id: string,
    dto: UpdateDevelopmentPlanDto,
    actor: AuthenticatedUser,
  ): Promise<Temple> {
    if (dto.developmentManagerId)
      await this.assertDevelopmentManager(dto.developmentManagerId);
    await this.transactions.run(async (transaction) => {
      const temple = await this.temples.lock(id, transaction);
      const changes = pickDefined(dto);
      assertDateOrder(
        changes.plannedStartDate === undefined
          ? temple.plannedStartDate
          : changes.plannedStartDate,
        changes.expectedCompletionDate === undefined
          ? temple.expectedCompletionDate
          : changes.expectedCompletionDate,
      );
      const diff = diffFields(temple.get({ plain: true }), changes, {
        redact: ['internalNotes'],
      });
      if (Object.keys(diff).length === 0) return;
      temple.set({ ...changes, updatedBy: actor.id });
      await temple.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.plan_updated',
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
   * Replaces the budget the trust assigned and what the public sees of the
   * temple's money. Audited as temple.budget_changed, which keeps the earlier
   * amounts.
   */
  async setBudget(
    id: string,
    dto: SetTempleBudgetDto,
    actor: AuthenticatedUser,
  ): Promise<Temple> {
    const assigned = dto.assignedBudget ?? null;
    if (dto.budgetAssignedOn && !assigned)
      throw ruleViolation('budgetAssignedOn needs an assignedBudget');
    assertNotInFuture(dto.budgetAssignedOn, this.today(), 'budgetAssignedOn');
    if (dto.remainingBudgetPublic && !dto.budgetPublic)
      throw ruleViolation(
        'remainingBudgetPublic needs budgetPublic: what remains says little without the budget',
      );
    const next = {
      approvedBudget: assigned === null ? null : normalizeMoney(assigned),
      budgetApprovedOn:
        assigned === null ? null : (dto.budgetAssignedOn ?? this.today()),
      budgetNotes: dto.budgetDescription || null,
      budgetPublic: dto.budgetPublic ?? false,
      remainingBudgetPublic: dto.remainingBudgetPublic ?? false,
      expensesPublic: dto.expensesPublic ?? false,
    };
    await this.transactions.run(async (transaction) => {
      const temple = await this.temples.lock(id, transaction);
      const current = temple.get({ plain: true });
      const before = {
        ...current,
        approvedBudget: current.approvedBudget
          ? normalizeMoney(current.approvedBudget)
          : null,
      };
      const diff = diffFields(before, next);
      if (Object.keys(diff).length === 0) return;
      temple.set({
        ...next,
        // An old estimate still needs its currency (CHECK constraint).
        budgetCurrency:
          next.approvedBudget || temple.estimatedBudget
            ? this.organisation.currency
            : null,
        updatedBy: actor.id,
      });
      await temple.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.budget_changed',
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

  async adminFinancialSummary(id: string): Promise<TempleFinancialSummary> {
    return this.finance.summary(await this.temples.getAdmin(id));
  }

  /** What the trust shows of the money of a temple already loaded as published. */
  publicFinanceOf(temple: Temple): Promise<PublicTempleFinance | null> {
    return this.finance.publicSummary(temple);
  }

  /** The development manager must be an active user who can manage the temple's progress. */
  private async assertDevelopmentManager(userId: string): Promise<void> {
    const principal = await this.accessControl.loadPrincipal(userId);
    if (
      !principal?.isActive ||
      !principal.permissions.includes(PermissionCode.TempleProgressManage)
    ) {
      throw ruleViolation(
        `The development manager must be an active user with the ${PermissionCode.TempleProgressManage} permission`,
      );
    }
  }

  private today(): string {
    return dateOnlyInTimeZone(new Date(), this.organisation.timezone);
  }
}
