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
  CreateDesignPrincipleDto,
  ListDesignPrinciplesQueryDto,
  UpdateDesignPrincipleDto,
} from '../dto/design-principle.dto';
import { TempleDesignPrinciple } from '../models/temple-design-principle.model';
import { DesignPrincipleStatus } from '../temple-development.enums';

const ENTITY = 'TempleDesignPrinciple';

/** The organisation's reusable temple design principles. Codes never change. */
@Injectable()
export class DesignPrinciplesService {
  constructor(
    @InjectModel(TempleDesignPrinciple)
    private readonly principleModel: typeof TempleDesignPrinciple,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  list(query: ListDesignPrinciplesQueryDto): Promise<TempleDesignPrinciple[]> {
    const where: WhereOptions<TempleDesignPrinciple> = {};
    if (query.status) where.status = query.status;
    return this.principleModel.findAll({
      where,
      order: [
        ['displayOrder', 'ASC'],
        ['title', 'ASC'],
      ],
    });
  }

  listActive(): Promise<TempleDesignPrinciple[]> {
    return this.list({ status: DesignPrincipleStatus.Active });
  }

  async create(
    dto: CreateDesignPrincipleDto,
    actor: AuthenticatedUser,
  ): Promise<TempleDesignPrinciple> {
    try {
      return await this.transactions.run(async (transaction) => {
        const principle = await this.principleModel.create(plainFields(dto), {
          transaction,
        });
        await this.audit.record(
          {
            action: 'design_principle.created',
            entityType: ENTITY,
            entityId: principle.id,
            changes: { code: principle.code, title: principle.title },
            actor,
          },
          transaction,
        );
        return principle;
      });
    } catch (error) {
      throw this.translate(error);
    }
  }

  async update(
    id: string,
    dto: UpdateDesignPrincipleDto,
    actor: AuthenticatedUser,
  ): Promise<TempleDesignPrinciple> {
    return this.transactions.run(async (transaction) => {
      const principle = await this.principleModel.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!principle) throw this.notFound();
      const changes = pickDefined(dto);
      const diff = diffFields(principle.get({ plain: true }), changes);
      if (Object.keys(diff).length > 0) {
        principle.set(changes);
        await principle.save({ transaction });
        await this.audit.record(
          {
            action: 'design_principle.updated',
            entityType: ENTITY,
            entityId: id,
            changes: diff,
            actor,
          },
          transaction,
        );
      }
      return principle;
    });
  }

  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    try {
      await this.transactions.run(async (transaction) => {
        const principle = await this.principleModel.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!principle) throw this.notFound();
        await principle.destroy({ transaction });
        await this.audit.record(
          {
            action: 'design_principle.deleted',
            entityType: ENTITY,
            entityId: id,
            changes: { code: principle.code },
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
        'A design principle with this code already exists',
        ErrorCode.CodeAlreadyExists,
      );
    }
    if (error instanceof ForeignKeyConstraintError) {
      return new ResourceConflictException(
        'The design principle is linked to temples; set it INACTIVE instead',
        ErrorCode.ResourceInUse,
      );
    }
    return error;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Design principle not found');
  }
}
