import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  UniqueConstraintError,
  type Includeable,
  type Transaction,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PermissionCode } from '../../../common/enums/permission.enum';
import {
  AuthorizationException,
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import {
  MediaService,
  PUBLIC_IMAGE_OR_VIDEO,
} from '../../media/services/media.service';
import { ruleViolation } from '../../temple-development/temple-development.rules';
import type {
  AddTempleMediaDto,
  UpdateTempleMediaDto,
} from '../dto/temple-details.dto';
import { Temple } from '../models/temple.model';
import { TempleFacility } from '../models/temple-facility.model';
import { TempleMedia } from '../models/temple-media.model';
import { TemplePolicy } from '../models/temple-policy.model';
import { TempleMediaType } from '../temples.enums';

const MEDIA_INCLUDE: Includeable = {
  model: Media,
  attributes: ['id', 'storageKey', 'kind', 'contentType', 'title', 'altText'],
};

const ORDER: Array<[string, string]> = [
  ['displayOrder', 'ASC'],
  ['createdAt', 'ASC'],
];

/** Either may manage the gallery: temple editors, and those who run the work. */
const GALLERY_PERMISSIONS = [
  PermissionCode.TemplesManage,
  PermissionCode.TempleProgressManage,
];

/** The rows in use; the others are records of earlier versions. */
const IN_GALLERY = {
  mediaType: TempleMediaType.Gallery,
  landParcelId: null,
} as const;

interface Target {
  templeFacilityId: string | null;
  templePolicyId: string | null;
}

/**
 * The one gallery of a temple: every photo and video of the temple itself, its
 * facilities and its visitor rules. An administrator uploads to the media
 * library, adds the file here, and can reorder, caption, hide or remove it.
 * Files stay in the media library; every change is audited against the temple.
 *
 * The route guard only requires temples.read, so this service checks the
 * permission (GALLERY_PERMISSIONS).
 */
@Injectable()
export class TempleMediaService {
  constructor(
    @InjectModel(Temple) private readonly templeModel: typeof Temple,
    @InjectModel(TempleMedia)
    private readonly templeMediaModel: typeof TempleMedia,
    @InjectModel(TempleFacility)
    private readonly templeFacilityModel: typeof TempleFacility,
    @InjectModel(TemplePolicy)
    private readonly policyModel: typeof TemplePolicy,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  /** Every item, public or not. */
  async list(templeId: string): Promise<TempleMedia[]> {
    await this.assertTemple(templeId);
    return this.templeMediaModel.findAll({
      where: { templeId, ...IN_GALLERY },
      include: [MEDIA_INCLUDE],
      order: ORDER,
    });
  }

  /** The items the trust chose to show. */
  listPublic(templeId: string): Promise<TempleMedia[]> {
    return this.templeMediaModel.findAll({
      where: { templeId, isPublic: true, ...IN_GALLERY },
      include: [MEDIA_INCLUDE],
      order: ORDER,
    });
  }

  async add(
    templeId: string,
    dto: AddTempleMediaDto,
    actor: AuthenticatedUser,
  ): Promise<TempleMedia> {
    this.assertMayManage(actor);
    const target: Target = {
      templeFacilityId: dto.templeFacilityId ?? null,
      templePolicyId: dto.templePolicyId ?? null,
    };
    try {
      const id = await this.transactions.run(async (transaction) => {
        await this.assertTemple(templeId, transaction);
        await this.assertTarget(templeId, target, transaction);
        await this.media.assertUsable(
          dto.mediaId,
          PUBLIC_IMAGE_OR_VIDEO,
          transaction,
        );
        const siblings = { templeId, ...target, ...IN_GALLERY };
        if (
          (await this.templeMediaModel.count({
            where: { ...siblings, mediaId: dto.mediaId },
            transaction,
          })) > 0
        )
          throw this.duplicate();
        const last = await this.templeMediaModel.max<
          number | null,
          TempleMedia
        >('displayOrder', { where: siblings, transaction });
        const item = await this.templeMediaModel.create(
          {
            templeId,
            mediaId: dto.mediaId,
            ...target,
            caption: dto.caption ?? null,
            displayOrder: dto.displayOrder ?? (last ?? 0) + 1,
            ...(dto.isPublic === undefined ? {} : { isPublic: dto.isPublic }),
          },
          { transaction },
        );
        await this.record(
          'temple.media_added',
          templeId,
          { mediaId: dto.mediaId, isPublic: item.isPublic },
          {
            templeMediaId: item.id,
            ...Object.fromEntries(
              Object.entries(target).filter(([, value]) => value),
            ),
          },
          actor,
          transaction,
        );
        return item.id;
      });
      return await this.get(templeId, id);
    } catch (error) {
      throw this.translate(error);
    }
  }

  async update(
    templeId: string,
    itemId: string,
    dto: UpdateTempleMediaDto,
    actor: AuthenticatedUser,
  ): Promise<TempleMedia> {
    this.assertMayManage(actor);
    try {
      await this.transactions.run(async (transaction) => {
        const item = await this.lock(templeId, itemId, transaction);
        const changes = pickDefined(dto);
        const target: Target = {
          templeFacilityId:
            changes.templeFacilityId === undefined
              ? (item.templeFacilityId ?? null)
              : changes.templeFacilityId,
          templePolicyId:
            changes.templePolicyId === undefined
              ? (item.templePolicyId ?? null)
              : changes.templePolicyId,
        };
        await this.assertTarget(templeId, target, transaction);
        const diff = diffFields(item.get({ plain: true }), changes);
        if (Object.keys(diff).length === 0) return;
        item.set(changes);
        await item.save({ transaction });
        await this.record(
          diff.isPublic && Object.keys(diff).length === 1
            ? 'temple.media_visibility_changed'
            : 'temple.media_updated',
          templeId,
          diff,
          { templeMediaId: itemId },
          actor,
          transaction,
        );
      });
    } catch (error) {
      throw this.translate(error);
    }
    return this.get(templeId, itemId);
  }

  /** Puts the temple's own gallery in the given order (every item, once). */
  async reorder(
    templeId: string,
    itemIds: string[],
    actor: AuthenticatedUser,
  ): Promise<TempleMedia[]> {
    this.assertMayManage(actor);
    await this.transactions.run(async (transaction) => {
      const items = await this.templeMediaModel.findAll({
        where: {
          templeId,
          templeFacilityId: null,
          templePolicyId: null,
          ...IN_GALLERY,
        },
        order: ORDER,
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const known = new Map(items.map((item) => [item.id, item]));
      if (
        itemIds.length !== items.length ||
        itemIds.some((id) => !known.has(id))
      ) {
        throw ruleViolation(
          'Give every item of the temple gallery exactly once (reload it if it changed)',
        );
      }
      for (const [index, id] of itemIds.entries())
        await known.get(id)!.update({ displayOrder: index }, { transaction });
      await this.record(
        'temple.media_reordered',
        templeId,
        { order: { from: items.map((item) => item.id), to: itemIds } },
        {},
        actor,
        transaction,
      );
    });
    return this.list(templeId);
  }

  /** Detaches the item from the temple; the file stays in the media library. */
  async remove(
    templeId: string,
    itemId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    this.assertMayManage(actor);
    await this.transactions.run(async (transaction) => {
      const item = await this.lock(templeId, itemId, transaction);
      await item.destroy({ transaction });
      await this.record(
        'temple.media_removed',
        templeId,
        { mediaId: item.mediaId },
        { templeMediaId: itemId },
        actor,
        transaction,
      );
    });
  }

  // --- helpers ---------------------------------------------------------------------

  private async get(templeId: string, id: string): Promise<TempleMedia> {
    const item = await this.templeMediaModel.findOne({
      where: { id, templeId, ...IN_GALLERY },
      include: [MEDIA_INCLUDE],
    });
    if (!item) throw this.notFound();
    return item;
  }

  private async lock(
    templeId: string,
    id: string,
    transaction: Transaction,
  ): Promise<TempleMedia> {
    const item = await this.templeMediaModel.findOne({
      where: { id, templeId, ...IN_GALLERY },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!item) throw this.notFound();
    return item;
  }

  private assertMayManage(actor: AuthenticatedUser): void {
    if (!GALLERY_PERMISSIONS.some((code) => actor.permissions.includes(code))) {
      throw new AuthorizationException(
        `The gallery needs the ${GALLERY_PERMISSIONS.join(' or ')} permission`,
      );
    }
  }

  /** At most one target, and it must belong to this temple. */
  private async assertTarget(
    templeId: string,
    target: Target,
    transaction: Transaction,
  ): Promise<void> {
    if (target.templeFacilityId && target.templePolicyId) {
      throw ruleViolation(
        'A gallery item is about the temple itself, one facility or one rule, not several',
      );
    }
    const checks: Array<
      [string | null, { count: (options: object) => Promise<number> }, string]
    > = [
      [target.templeFacilityId, this.templeFacilityModel, 'Temple facility'],
      [target.templePolicyId, this.policyModel, 'Temple policy'],
    ];
    for (const [id, model, label] of checks) {
      if (
        id &&
        (await model.count({ where: { id, templeId }, transaction })) === 0
      ) {
        throw new ResourceNotFoundException(
          `${label} not found on this temple`,
        );
      }
    }
  }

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

  private async record(
    action: string,
    templeId: string,
    changes: Record<string, unknown>,
    metadata: Record<string, unknown>,
    actor: AuthenticatedUser,
    transaction: Transaction,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        entityType: 'Temple',
        entityId: templeId,
        changes,
        metadata,
        actor,
      },
      transaction,
    );
  }

  private translate(error: unknown): unknown {
    return error instanceof UniqueConstraintError ? this.duplicate() : error;
  }

  private duplicate(): ResourceConflictException {
    return new ResourceConflictException(
      'This file is already shown there',
      ErrorCode.Conflict,
    );
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Temple media item not found');
  }
}
