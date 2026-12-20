import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction } from 'sequelize';

import { ResourceNotFoundException } from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { dateOnlyInTimeZone } from '../../../common/utils/date.util';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  CreateMilestoneDto,
  ReorderMilestonesDto,
  SetTempleDesignPrinciplesDto,
  UpdateMilestoneDto,
} from '../dto/temple-development.dto';
import { TempleDesignPrincipleLink } from '../models/temple-design-principle-link.model';
import { TempleMilestone } from '../models/temple-milestone.model';
import { TempleDesignPrinciple } from '../models/temple-design-principle.model';
import {
  DesignPrincipleStatus,
  MilestoneStatus,
} from '../temple-development.enums';
import { assertNotInFuture, ruleViolation } from '../temple-development.rules';
import { TemplesService } from '../../temples/services/temples.service';

const ENTITY = 'Temple';

const MILESTONE_ORDER: Array<[string, string]> = [
  ['displayOrder', 'ASC'],
  ['plannedDate', 'ASC NULLS LAST'],
  ['createdAt', 'ASC'],
];

/**
 * A temple's milestones and the design principles it follows. Changes
 * are audited against the temple.
 */
@Injectable()
export class TempleDevelopmentDetailsService {
  constructor(
    @InjectModel(TempleMilestone)
    private readonly milestoneModel: typeof TempleMilestone,
    @InjectModel(TempleDesignPrincipleLink)
    private readonly linkModel: typeof TempleDesignPrincipleLink,
    @InjectModel(TempleDesignPrinciple)
    private readonly principleModel: typeof TempleDesignPrinciple,
    private readonly temples: TemplesService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  // --- milestones ---------------------------------------------------------------

  async listMilestones(templeId: string): Promise<TempleMilestone[]> {
    await this.temples.assertFound(templeId);
    return this.milestoneModel.findAll({
      where: { templeId },
      order: MILESTONE_ORDER,
    });
  }

  /** Public milestones of a (published) temple, in display order. */
  listPublicMilestones(templeId: string): Promise<TempleMilestone[]> {
    return this.milestoneModel.findAll({
      where: { templeId, isPublic: true },
      order: MILESTONE_ORDER,
    });
  }

  /**
   * Sets the display order of every milestone at once: the list must name
   * each of the temple's milestones exactly once.
   */
  async reorderMilestones(
    templeId: string,
    dto: ReorderMilestonesDto,
    actor: AuthenticatedUser,
  ): Promise<TempleMilestone[]> {
    await this.transactions.run(async (transaction) => {
      await this.temples.lock(templeId, transaction);
      const milestones = await this.milestoneModel.findAll({
        where: { templeId },
        order: MILESTONE_ORDER,
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const known = new Set(milestones.map((m) => m.id));
      if (
        dto.milestoneIds.length !== known.size ||
        dto.milestoneIds.some((id) => !known.has(id))
      ) {
        throw ruleViolation(
          'milestoneIds must list every milestone of the temple exactly once',
        );
      }
      const before = milestones.map((m) => m.id);
      const byId = new Map(milestones.map((m) => [m.id, m]));
      for (const [index, id] of dto.milestoneIds.entries()) {
        const milestone = byId.get(id)!;
        if (milestone.displayOrder !== index) {
          milestone.set({ displayOrder: index, updatedBy: actor.id });
          await milestone.save({ transaction });
        }
      }
      await this.audit.record(
        {
          action: 'temple.milestones_reordered',
          entityType: ENTITY,
          entityId: templeId,
          changes: { order: { from: before, to: dto.milestoneIds } },
          actor,
        },
        transaction,
      );
    });
    return this.listMilestones(templeId);
  }

  async createMilestone(
    templeId: string,
    dto: CreateMilestoneDto,
    actor: AuthenticatedUser,
  ): Promise<TempleMilestone> {
    this.assertMilestone(dto.status ?? MilestoneStatus.Pending, dto.actualDate);
    return this.transactions.run(async (transaction) => {
      await this.temples.assertFound(templeId, transaction);
      const milestone = await this.milestoneModel.create(
        {
          ...plainFields(dto),
          templeId,
          createdBy: actor.id,
          updatedBy: actor.id,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.milestone_added',
          entityType: ENTITY,
          entityId: templeId,
          changes: { name: milestone.name, status: milestone.status },
          metadata: { milestoneId: milestone.id },
          actor,
        },
        transaction,
      );
      return milestone;
    });
  }

  async updateMilestone(
    templeId: string,
    milestoneId: string,
    dto: UpdateMilestoneDto,
    actor: AuthenticatedUser,
  ): Promise<TempleMilestone> {
    return this.transactions.run(async (transaction) => {
      const milestone = await this.lockMilestone(
        templeId,
        milestoneId,
        transaction,
      );
      const changes = pickDefined(dto);
      this.assertMilestone(
        changes.status ?? milestone.status,
        changes.actualDate === undefined
          ? milestone.actualDate
          : changes.actualDate,
      );
      const diff = diffFields(milestone.get({ plain: true }), changes);
      if (Object.keys(diff).length > 0) {
        milestone.set({ ...changes, updatedBy: actor.id });
        await milestone.save({ transaction });
        await this.audit.record(
          {
            action: diff.isPublic
              ? 'temple.milestone_visibility_changed'
              : 'temple.milestone_updated',
            entityType: ENTITY,
            entityId: templeId,
            changes: diff,
            metadata: { milestoneId },
            actor,
          },
          transaction,
        );
      }
      return milestone;
    });
  }

  async deleteMilestone(
    templeId: string,
    milestoneId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const milestone = await this.lockMilestone(
        templeId,
        milestoneId,
        transaction,
      );
      await milestone.destroy({ transaction });
      await this.audit.record(
        {
          action: 'temple.milestone_deleted',
          entityType: ENTITY,
          entityId: templeId,
          changes: { name: milestone.name, status: milestone.status },
          metadata: { milestoneId },
          actor,
        },
        transaction,
      );
    });
  }

  // --- design principles ----------------------------------------------------------

  async listDesignPrinciples(
    templeId: string,
  ): Promise<TempleDesignPrincipleLink[]> {
    await this.temples.assertFound(templeId);
    return this.findLinks(templeId);
  }

  /**
   * Replaces the temple's design principles. Newly linked principles must be
   * ACTIVE; links to principles deactivated since can be kept.
   */
  async setDesignPrinciples(
    templeId: string,
    dto: SetTempleDesignPrinciplesDto,
    actor: AuthenticatedUser,
  ): Promise<TempleDesignPrincipleLink[]> {
    await this.transactions.run(async (transaction) => {
      await this.temples.lock(templeId, transaction);
      const existing = await this.linkModel.findAll({
        where: { templeId },
        transaction,
      });
      const existingIds = new Set(
        existing.map((link) => link.designPrincipleId),
      );
      const wantedIds = dto.items.map((item) => item.designPrincipleId);

      const principles = await this.principleModel.findAll({
        where: { id: { [Op.in]: wantedIds } },
        attributes: ['id', 'status'],
        transaction,
      });
      const byId = new Map(
        principles.map((principle) => [principle.id, principle]),
      );
      for (const id of wantedIds) {
        const principle = byId.get(id);
        if (!principle)
          throw ruleViolation(`Design principle ${id} does not exist`);
        if (
          !existingIds.has(id) &&
          principle.status !== DesignPrincipleStatus.Active
        ) {
          throw ruleViolation(`Design principle ${id} is inactive`);
        }
      }

      await this.linkModel.destroy({ where: { templeId }, transaction });
      await this.linkModel.bulkCreate(
        dto.items.map((item) => ({
          templeId,
          designPrincipleId: item.designPrincipleId,
          notes: item.notes ?? null,
        })),
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.design_principles_changed',
          entityType: ENTITY,
          entityId: templeId,
          changes: {
            designPrinciples: {
              from: [...existingIds].sort((a, b) => a.localeCompare(b)),
              to: [...wantedIds].sort((a, b) => a.localeCompare(b)),
            },
          },
          actor,
        },
        transaction,
      );
    });
    return this.findLinks(templeId);
  }

  // --- helpers -----------------------------------------------------------------

  private findLinks(templeId: string): Promise<TempleDesignPrincipleLink[]> {
    return this.linkModel.findAll({
      where: { templeId },
      include: [TempleDesignPrinciple],
      order: [['designPrinciple', 'displayOrder', 'ASC']],
    });
  }

  private assertMilestone(
    status: MilestoneStatus,
    actualDate: string | null | undefined,
  ): void {
    if (status === MilestoneStatus.Completed && !actualDate) {
      throw ruleViolation('actualDate is required for a COMPLETED milestone');
    }
    assertNotInFuture(
      actualDate,
      dateOnlyInTimeZone(new Date(), this.organisation.timezone),
      'actualDate',
    );
  }

  private async lockMilestone(
    templeId: string,
    id: string,
    transaction: Transaction,
  ): Promise<TempleMilestone> {
    const milestone = await this.milestoneModel.findOne({
      where: { id, templeId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!milestone) throw new ResourceNotFoundException('Milestone not found');
    return milestone;
  }
}
