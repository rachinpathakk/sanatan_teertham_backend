import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { Transaction } from 'sequelize';

import { ResourceNotFoundException } from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type {
  CreateTempleComponentDto,
  UpdateTempleComponentDto,
} from '../dto/temple-development.dto';
import { TempleComponent } from '../models/temple-component.model';
import { TemplesService } from '../../temples/services/temples.service';

const ENTITY = 'Temple';

/** The planned development scope of a temple: structures, facilities and activities. */
@Injectable()
export class TempleComponentsService {
  constructor(
    @InjectModel(TempleComponent)
    private readonly componentModel: typeof TempleComponent,
    private readonly temples: TemplesService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  async list(templeId: string): Promise<TempleComponent[]> {
    await this.temples.assertFound(templeId);
    return this.componentModel.findAll({
      where: { templeId },
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  /** Public components of a temple, in display order. */
  listPublic(templeId: string): Promise<TempleComponent[]> {
    return this.componentModel.findAll({
      where: { templeId, isPublic: true },
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  async create(
    templeId: string,
    dto: CreateTempleComponentDto,
    actor: AuthenticatedUser,
  ): Promise<TempleComponent> {
    return this.transactions.run(async (transaction) => {
      await this.temples.assertFound(templeId, transaction);
      const component = await this.componentModel.create(
        { ...plainFields(dto), templeId },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'temple.component_added',
          entityType: ENTITY,
          entityId: templeId,
          changes: {
            name: component.name,
            category: component.category,
            status: component.status,
          },
          metadata: { componentId: component.id },
          actor,
        },
        transaction,
      );
      return component;
    });
  }

  async update(
    templeId: string,
    componentId: string,
    dto: UpdateTempleComponentDto,
    actor: AuthenticatedUser,
  ): Promise<TempleComponent> {
    return this.transactions.run(async (transaction) => {
      const component = await this.lock(templeId, componentId, transaction);
      const changes = pickDefined(dto);
      const diff = diffFields(component.get({ plain: true }), changes);
      if (Object.keys(diff).length > 0) {
        component.set(changes);
        await component.save({ transaction });
        await this.audit.record(
          {
            action: 'temple.component_updated',
            entityType: ENTITY,
            entityId: templeId,
            changes: diff,
            metadata: { componentId },
            actor,
          },
          transaction,
        );
      }
      return component;
    });
  }

  async delete(
    templeId: string,
    componentId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const component = await this.lock(templeId, componentId, transaction);
      await component.destroy({ transaction });
      await this.audit.record(
        {
          action: 'temple.component_deleted',
          entityType: ENTITY,
          entityId: templeId,
          changes: { name: component.name, category: component.category },
          metadata: { componentId },
          actor,
        },
        transaction,
      );
    });
  }

  private async lock(
    templeId: string,
    id: string,
    transaction: Transaction,
  ): Promise<TempleComponent> {
    const component = await this.componentModel.findOne({
      where: { id, templeId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!component)
      throw new ResourceNotFoundException('Temple component not found');
    return component;
  }
}
