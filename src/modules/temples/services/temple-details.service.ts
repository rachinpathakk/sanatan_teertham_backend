import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  UniqueConstraintError,
  type Attributes,
  type ModelStatic,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  AddTempleFacilityDto,
  CreateTemplePolicyDto,
  CreateTempleScheduleDto,
  UpdateTempleFacilityDto,
  UpdateTemplePolicyDto,
  UpdateTempleScheduleDto,
} from '../dto/temple-details.dto';
import { Facility } from '../models/facility.model';
import { Temple } from '../models/temple.model';
import { TempleFacility } from '../models/temple-facility.model';
import { TemplePolicy } from '../models/temple-policy.model';
import { TempleSchedule } from '../models/temple-schedule.model';
import { RecurrenceType } from '../temples.enums';

/** Stores times as HH:mm:ss so comparisons and ordering are consistent. */
function normaliseTime<T extends string | null | undefined>(value: T): T {
  return (
    typeof value === 'string' && value.length === 5 ? `${value}:00` : value
  ) as T;
}

function ruleViolation(message: string): AppException {
  return new AppException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ErrorCode.BusinessRuleViolation,
    message,
  );
}

/**
 * What a temple offers and how it runs: catalogue facilities with their
 * availability, visitor policies and recurring weekly/daily schedules. Every
 * change is audited against the temple.
 */
@Injectable()
export class TempleDetailsService {
  constructor(
    @InjectModel(Temple) private readonly templeModel: typeof Temple,
    @InjectModel(Facility) private readonly facilityModel: typeof Facility,
    @InjectModel(TempleFacility)
    private readonly templeFacilityModel: typeof TempleFacility,
    @InjectModel(TemplePolicy)
    private readonly policyModel: typeof TemplePolicy,
    @InjectModel(TempleSchedule)
    private readonly scheduleModel: typeof TempleSchedule,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  // --- facilities ----------------------------------------------------------------

  async listFacilities(templeId: string): Promise<TempleFacility[]> {
    await this.assertTemple(templeId);
    return this.templeFacilityModel.findAll({
      where: { templeId },
      include: [Facility],
      order: [
        ['facility', 'category', 'ASC'],
        ['facility', 'displayOrder', 'ASC'],
      ],
    });
  }

  async addFacility(
    templeId: string,
    dto: AddTempleFacilityDto,
    actor: AuthenticatedUser,
  ): Promise<TempleFacility> {
    try {
      const id = await this.transactions.run(async (transaction) => {
        await this.assertTemple(templeId, transaction);
        const facility = await this.facilityModel.findByPk(dto.facilityId, {
          transaction,
        });
        if (!facility || !facility.isActive) {
          throw ruleViolation(
            'The facility does not exist in the catalogue or is inactive',
          );
        }
        const link = await this.templeFacilityModel.create(
          { ...plainFields(dto), templeId },
          { transaction },
        );
        await this.audit.record(
          {
            action: 'temple.facility_added',
            entityType: 'Temple',
            entityId: templeId,
            changes: {
              facility: facility.code,
              availabilityStatus: link.availabilityStatus,
            },
            actor,
          },
          transaction,
        );
        return link.id;
      });
      return this.getFacilityLink(templeId, id);
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw new ResourceConflictException(
          'This facility is already listed for the temple',
          ErrorCode.Conflict,
        );
      }
      throw error;
    }
  }

  async updateFacility(
    templeId: string,
    linkId: string,
    dto: UpdateTempleFacilityDto,
    actor: AuthenticatedUser,
  ): Promise<TempleFacility> {
    await this.transactions.run(async (transaction) => {
      const link = await this.lockChild(
        this.templeFacilityModel,
        templeId,
        linkId,
        transaction,
        'Temple facility',
      );
      const changes = pickDefined(dto);
      const diff = diffFields(link.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      link.set(changes);
      await link.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.facility_updated',
          entityType: 'Temple',
          entityId: templeId,
          changes: diff,
          metadata: { templeFacilityId: linkId },
          actor,
        },
        transaction,
      );
    });
    return this.getFacilityLink(templeId, linkId);
  }

  async removeFacility(
    templeId: string,
    linkId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const link = await this.lockChild(
        this.templeFacilityModel,
        templeId,
        linkId,
        transaction,
        'Temple facility',
      );
      await link.destroy({ transaction });
      await this.audit.record(
        {
          action: 'temple.facility_removed',
          entityType: 'Temple',
          entityId: templeId,
          changes: { facilityId: link.facilityId },
          actor,
        },
        transaction,
      );
    });
  }

  private async getFacilityLink(
    templeId: string,
    linkId: string,
  ): Promise<TempleFacility> {
    const link = await this.templeFacilityModel.findOne({
      where: { id: linkId, templeId },
      include: [Facility],
    });
    if (!link) throw new ResourceNotFoundException('Temple facility not found');
    return link;
  }

  // --- policies ------------------------------------------------------------------

  async listPolicies(templeId: string): Promise<TemplePolicy[]> {
    await this.assertTemple(templeId);
    return this.policyModel.findAll({
      where: { templeId },
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  async createPolicy(
    templeId: string,
    dto: CreateTemplePolicyDto,
    actor: AuthenticatedUser,
  ): Promise<TemplePolicy> {
    return this.transactions.run(async (transaction) => {
      await this.assertTemple(templeId, transaction);
      const policy = await this.policyModel.create(
        { ...plainFields(dto), templeId },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.policy_created',
          entityType: 'Temple',
          entityId: templeId,
          changes: { title: policy.title, status: policy.status },
          metadata: { policyId: policy.id },
          actor,
        },
        transaction,
      );
      return policy;
    });
  }

  async updatePolicy(
    templeId: string,
    policyId: string,
    dto: UpdateTemplePolicyDto,
    actor: AuthenticatedUser,
  ): Promise<TemplePolicy> {
    return this.transactions.run(async (transaction) => {
      const policy = await this.lockChild(
        this.policyModel,
        templeId,
        policyId,
        transaction,
        'Temple policy',
      );
      const changes = pickDefined(dto);
      const diff = diffFields(policy.get({ plain: true }), changes);
      if (Object.keys(diff).length > 0) {
        policy.set(changes);
        await policy.save({ transaction });
        await this.audit.record(
          {
            action: 'temple.policy_updated',
            entityType: 'Temple',
            entityId: templeId,
            changes: diff,
            metadata: { policyId },
            actor,
          },
          transaction,
        );
      }
      return policy;
    });
  }

  async deletePolicy(
    templeId: string,
    policyId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const policy = await this.lockChild(
        this.policyModel,
        templeId,
        policyId,
        transaction,
        'Temple policy',
      );
      await policy.destroy({ transaction });
      await this.audit.record(
        {
          action: 'temple.policy_deleted',
          entityType: 'Temple',
          entityId: templeId,
          changes: { title: policy.title },
          metadata: { policyId },
          actor,
        },
        transaction,
      );
    });
  }

  // --- schedules -----------------------------------------------------------------

  async listSchedules(templeId: string): Promise<TempleSchedule[]> {
    await this.assertTemple(templeId);
    return this.scheduleModel.findAll({
      where: { templeId },
      include: [{ model: Facility, attributes: ['id', 'name'] }],
      order: [
        ['dayOfWeek', 'ASC'],
        ['startTime', 'ASC'],
      ],
    });
  }

  async createSchedule(
    templeId: string,
    dto: CreateTempleScheduleDto,
    actor: AuthenticatedUser,
  ): Promise<TempleSchedule> {
    const values = {
      ...plainFields(dto),
      startTime: normaliseTime(dto.startTime),
      endTime: normaliseTime(dto.endTime),
      dayOfWeek:
        dto.recurrenceType === RecurrenceType.Daily ? null : dto.dayOfWeek,
    };
    this.assertScheduleRules(values);
    const id = await this.transactions.run(async (transaction) => {
      await this.assertTemple(templeId, transaction);
      await this.assertScheduleFacility(
        templeId,
        values.facilityId,
        transaction,
      );
      const schedule = await this.scheduleModel.create(
        { ...values, templeId },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.schedule_created',
          entityType: 'Temple',
          entityId: templeId,
          changes: {
            title: schedule.title,
            recurrenceType: schedule.recurrenceType,
          },
          metadata: { scheduleId: schedule.id },
          actor,
        },
        transaction,
      );
      return schedule.id;
    });
    return this.getSchedule(templeId, id);
  }

  async updateSchedule(
    templeId: string,
    scheduleId: string,
    dto: UpdateTempleScheduleDto,
    actor: AuthenticatedUser,
  ): Promise<TempleSchedule> {
    await this.transactions.run(async (transaction) => {
      const schedule = await this.lockChild(
        this.scheduleModel,
        templeId,
        scheduleId,
        transaction,
        'Temple schedule',
      );
      const changes = pickDefined({
        ...plainFields(dto),
        startTime: normaliseTime(dto.startTime),
        endTime: normaliseTime(dto.endTime),
      });
      if (changes.recurrenceType === RecurrenceType.Daily) {
        changes.dayOfWeek = null;
      }
      this.assertScheduleRules({
        recurrenceType: changes.recurrenceType ?? schedule.recurrenceType,
        dayOfWeek:
          changes.dayOfWeek === undefined
            ? schedule.dayOfWeek
            : changes.dayOfWeek,
        startTime: changes.startTime ?? schedule.startTime,
        endTime:
          changes.endTime === undefined ? schedule.endTime : changes.endTime,
        validFrom:
          changes.validFrom === undefined
            ? schedule.validFrom
            : changes.validFrom,
        validUntil:
          changes.validUntil === undefined
            ? schedule.validUntil
            : changes.validUntil,
      });
      if (changes.facilityId) {
        await this.assertScheduleFacility(
          templeId,
          changes.facilityId,
          transaction,
        );
      }
      const diff = diffFields(schedule.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      schedule.set(changes);
      await schedule.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.schedule_updated',
          entityType: 'Temple',
          entityId: templeId,
          changes: diff,
          metadata: { scheduleId },
          actor,
        },
        transaction,
      );
    });
    return this.getSchedule(templeId, scheduleId);
  }

  async deleteSchedule(
    templeId: string,
    scheduleId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const schedule = await this.lockChild(
        this.scheduleModel,
        templeId,
        scheduleId,
        transaction,
        'Temple schedule',
      );
      await schedule.destroy({ transaction });
      await this.audit.record(
        {
          action: 'temple.schedule_deleted',
          entityType: 'Temple',
          entityId: templeId,
          changes: { title: schedule.title },
          metadata: { scheduleId },
          actor,
        },
        transaction,
      );
    });
  }

  private async getSchedule(
    templeId: string,
    scheduleId: string,
  ): Promise<TempleSchedule> {
    const schedule = await this.scheduleModel.findOne({
      where: { id: scheduleId, templeId },
      include: [{ model: Facility, attributes: ['id', 'name'] }],
    });
    if (!schedule)
      throw new ResourceNotFoundException('Temple schedule not found');
    return schedule;
  }

  /** Mirrors the table's CHECK constraints with readable messages. */
  private assertScheduleRules(schedule: {
    recurrenceType: RecurrenceType;
    dayOfWeek?: number | null;
    startTime: string;
    endTime?: string | null;
    validFrom?: string | null;
    validUntil?: string | null;
  }): void {
    if (
      schedule.recurrenceType === RecurrenceType.Weekly &&
      !schedule.dayOfWeek
    ) {
      throw ruleViolation(
        'dayOfWeek (1 = Monday … 7 = Sunday) is required for a WEEKLY schedule',
      );
    }
    if (schedule.endTime && schedule.endTime <= schedule.startTime) {
      throw ruleViolation('endTime must be after startTime');
    }
    if (
      schedule.validFrom &&
      schedule.validUntil &&
      schedule.validUntil < schedule.validFrom
    ) {
      throw ruleViolation('validUntil must not be before validFrom');
    }
  }

  /** A schedule's facility must be one the temple lists. */
  private async assertScheduleFacility(
    templeId: string,
    facilityId: string | null | undefined,
    transaction: Transaction,
  ): Promise<void> {
    if (!facilityId) return;
    const listed = await this.templeFacilityModel.count({
      where: { templeId, facilityId },
      transaction,
    });
    if (listed === 0) {
      throw ruleViolation(
        'The facility is not listed for this temple; add it to the temple first',
      );
    }
  }

  // --- helpers -----------------------------------------------------------------

  private async assertTemple(
    templeId: string,
    transaction?: Transaction,
  ): Promise<void> {
    if (
      (await this.templeModel.count({
        where: { id: templeId },
        transaction,
      })) === 0
    ) {
      throw new ResourceNotFoundException('Temple not found');
    }
  }

  private async lockChild<
    M extends TempleFacility | TemplePolicy | TempleSchedule,
  >(
    model: ModelStatic<M>,
    templeId: string,
    id: string,
    transaction: Transaction,
    label: string,
  ): Promise<M> {
    const where = { id, templeId } as WhereOptions<Attributes<M>>;
    const row = (await model.findOne({
      where,
      transaction,
      lock: transaction.LOCK.UPDATE,
    })) as M | null;
    if (!row) throw new ResourceNotFoundException(`${label} not found`);
    return row;
  }
}
