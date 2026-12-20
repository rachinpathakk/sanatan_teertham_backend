import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  ForeignKeyConstraintError,
  UniqueConstraintError,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  CreateFacilityDto,
  ListFacilitiesQueryDto,
  UpdateFacilityDto,
} from '../dto/temple-details.dto';
import { Facility } from '../models/facility.model';

const ENTITY = 'Facility';

/** The facility catalogue. Codes never change; unused facilities can be deleted, others deactivated. */
@Injectable()
export class FacilitiesService {
  constructor(
    @InjectModel(Facility) private readonly facilityModel: typeof Facility,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  list(query: ListFacilitiesQueryDto): Promise<Facility[]> {
    const where: WhereOptions<Facility> = {};
    if (query.category) where.category = query.category;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    return this.facilityModel.findAll({
      where,
      order: [
        ['category', 'ASC'],
        ['displayOrder', 'ASC'],
        ['name', 'ASC'],
      ],
    });
  }

  async create(
    dto: CreateFacilityDto,
    actor: AuthenticatedUser,
  ): Promise<Facility> {
    try {
      return await this.transactions.run(async (transaction) => {
        const facility = await this.facilityModel.create(plainFields(dto), {
          transaction,
        });
        await this.audit.record(
          {
            action: 'facility.created',
            entityType: ENTITY,
            entityId: facility.id,
            changes: {
              code: facility.code,
              name: facility.name,
              category: facility.category,
            },
            actor,
          },
          transaction,
        );
        return facility;
      });
    } catch (error) {
      throw this.translate(error);
    }
  }

  async update(
    id: string,
    dto: UpdateFacilityDto,
    actor: AuthenticatedUser,
  ): Promise<Facility> {
    try {
      return await this.transactions.run(async (transaction) => {
        const facility = await this.facilityModel.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!facility)
          throw new ResourceNotFoundException('Facility not found');
        const changes = pickDefined(dto);
        const diff = diffFields(facility.get({ plain: true }), changes);
        if (Object.keys(diff).length > 0) {
          facility.set(changes);
          await facility.save({ transaction });
          await this.audit.record(
            {
              action: 'facility.updated',
              entityType: ENTITY,
              entityId: id,
              changes: diff,
              actor,
            },
            transaction,
          );
        }
        return facility;
      });
    } catch (error) {
      throw this.translate(error);
    }
  }

  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    try {
      await this.transactions.run(async (transaction) => {
        const facility = await this.facilityModel.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!facility)
          throw new ResourceNotFoundException('Facility not found');
        await facility.destroy({ transaction });
        await this.audit.record(
          {
            action: 'facility.deleted',
            entityType: ENTITY,
            entityId: id,
            changes: { code: facility.code },
            actor,
          },
          transaction,
        );
      });
    } catch (error) {
      throw this.translate(error);
    }
  }

  private translate(error: unknown): unknown {
    if (error instanceof UniqueConstraintError) {
      return new ResourceConflictException(
        'A facility with this code, or this name in the same category, already exists',
        ErrorCode.CodeAlreadyExists,
      );
    }
    if (error instanceof ForeignKeyConstraintError) {
      return new ResourceConflictException(
        'The facility is used by temples or schedules; deactivate it instead',
        ErrorCode.ResourceInUse,
      );
    }
    return error;
  }
}
