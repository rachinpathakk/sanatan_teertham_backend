import { HttpStatus, Inject, Injectable, StreamableFile } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  serveFile,
  Storage,
  StorageFileNotFoundError,
  type StoredUpload,
} from '@nestjs/storage';
import type { Request, Response } from 'express';
import {
  ForeignKeyConstraintError,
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
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import { appConfig, type AppConfig } from '../../../config/app.config';
import {
  storageConfig,
  type StorageConfig,
} from '../../../config/storage.config';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { ListMediaQueryDto, UpdateMediaDto } from '../dto/media.dto';
import { PRIVATE_DISK, PUBLIC_DISK } from '../media.constants';
import type { MediaUrl } from '../media.types';
import { Media, MediaKind, MediaVisibility } from '../models/media.model';

export interface MediaRequirement {
  visibility: MediaVisibility;
  /** One kind, or any of several. Omit to accept every kind. */
  kind?: MediaKind | MediaKind[];
}

/** A public website image, the most common requirement for references. */
export const PUBLIC_IMAGE: MediaRequirement = {
  visibility: MediaVisibility.Public,
  kind: MediaKind.Image,
};

/** A public website video. */
export const PUBLIC_VIDEO: MediaRequirement = {
  visibility: MediaVisibility.Public,
  kind: MediaKind.Video,
};

/** A public image or video (galleries). */
export const PUBLIC_IMAGE_OR_VIDEO: MediaRequirement = {
  visibility: MediaVisibility.Public,
  kind: [MediaKind.Image, MediaKind.Video],
};

/** A public PDF document (e.g. an approved temple plan). */
export const PUBLIC_DOCUMENT: MediaRequirement = {
  visibility: MediaVisibility.Public,
  kind: MediaKind.Document,
};

/** Any public file: image, video or document (temple progress updates). */
export const PUBLIC_ANY: MediaRequirement = {
  visibility: MediaVisibility.Public,
};

function kindOf(contentType: string): MediaKind {
  if (contentType.startsWith('image/')) return MediaKind.Image;
  if (contentType.startsWith('video/')) return MediaKind.Video;
  return MediaKind.Document;
}

function cleanFilename(name: string): string {
  // Keep the name for downloads, without path parts or control characters.
  const base = name.split(/[\\/]/).pop() ?? '';
  // oxlint-disable-next-line no-control-regex -- removing control characters is the purpose
  const cleaned = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim();
  return (cleaned || 'file').slice(0, 255);
}

/**
 * The media library and file serving. Files are stored by the upload
 * interceptors (see upload.decorators.ts); this service records them, checks
 * references, serves them and deletes them.
 */
@Injectable()
export class MediaService {
  constructor(
    @InjectModel(Media) private readonly mediaModel: typeof Media,
    private readonly storage: Storage,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(appConfig.KEY) private readonly app: AppConfig,
    @Inject(storageConfig.KEY) private readonly storageSettings: StorageConfig,
  ) {}

  /**
   * Records a stored upload. Call it inside the transaction that creates the
   * owning record, so both commit together.
   */
  async registerUpload(
    file: StoredUpload | undefined,
    visibility: MediaVisibility,
    details: { title?: string | null; altText?: string | null },
    actor: AuthenticatedUser,
    transaction?: Transaction,
  ): Promise<Media> {
    if (!file) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.FileRequired,
        'A file is required in the multipart field "file"',
      );
    }
    return this.mediaModel.create(
      {
        visibility,
        kind: kindOf(file.contentType),
        storageKey: file.key,
        originalFilename: cleanFilename(file.originalname),
        contentType: file.contentType,
        sizeBytes: file.size,
        title: details.title ?? null,
        altText: details.altText ?? null,
        uploadedBy: actor.id,
      },
      { transaction },
    );
  }

  /** Uploads a website image or video into the library. */
  async createLibraryFile(
    file: StoredUpload | undefined,
    details: { title?: string | null; altText?: string | null },
    actor: AuthenticatedUser,
  ): Promise<Media> {
    return this.transactions.run(async (transaction) => {
      const media = await this.registerUpload(
        file,
        MediaVisibility.Public,
        details,
        actor,
        transaction,
      );
      await this.audit.record(
        {
          action: 'media.uploaded',
          entityType: 'Media',
          entityId: media.id,
          changes: {
            contentType: media.contentType,
            sizeBytes: media.sizeBytes,
          },
          actor,
        },
        transaction,
      );
      return media;
    });
  }

  /** Throws 422 MEDIA_NOT_USABLE unless `id` is a media file of the required kind. */
  async assertUsable(
    id: string | null | undefined,
    requirement: MediaRequirement,
    transaction?: Transaction,
  ): Promise<void> {
    if (!id) return;
    const media = await this.mediaModel.findByPk(id, {
      attributes: ['id', 'visibility', 'kind'],
      transaction,
    });
    const kinds =
      requirement.kind === undefined
        ? undefined
        : ([] as MediaKind[]).concat(requirement.kind);
    const ok =
      media !== null &&
      media.visibility === requirement.visibility &&
      (kinds === undefined || kinds.includes(media.kind));
    if (!ok) {
      const kind = kinds
        ? `${kinds.map((k) => k.toLowerCase()).join(' or ')} `
        : '';
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.MediaNotUsable,
        `Media ${id} does not exist or is not a ${requirement.visibility.toLowerCase()} ${kind}file`,
      );
    }
  }

  async list(query: ListMediaQueryDto): Promise<PaginatedResult<Media>> {
    const where: WhereOptions<Media> = { visibility: MediaVisibility.Public };
    if (query.kind) where.kind = query.kind;
    const { rows, count } = await this.mediaModel.findAndCountAll({
      where: andWhere<Media>(
        where,
        searchWhere<Media>(
          ['title', 'originalFilename', 'altText'],
          query.search,
        ),
      ),
      offset: query.offset,
      limit: query.limit,
      order: [
        ['createdAt', query.sortOrder],
        ['id', query.sortOrder],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  /** A library (public) file. Private files are only reachable through their owners. */
  async getPublic(id: string): Promise<Media> {
    const media = await this.mediaModel.findOne({
      where: { id, visibility: MediaVisibility.Public },
    });
    if (!media) {
      throw new ResourceNotFoundException('Media not found');
    }
    return media;
  }

  async getById(id: string, transaction?: Transaction): Promise<Media> {
    const media = await this.mediaModel.findByPk(id, { transaction });
    if (!media) {
      throw new ResourceNotFoundException('Media not found');
    }
    return media;
  }

  async update(
    id: string,
    dto: UpdateMediaDto,
    actor: AuthenticatedUser,
  ): Promise<Media> {
    return this.transactions.run(async (transaction) => {
      const media = await this.mediaModel.findOne({
        where: { id, visibility: MediaVisibility.Public },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!media) throw new ResourceNotFoundException('Media not found');
      const changes = pickDefined({ title: dto.title, altText: dto.altText });
      const diff = diffFields(media.get({ plain: true }), changes);
      if (Object.keys(diff).length > 0) {
        media.set(changes);
        await media.save({ transaction });
        await this.audit.record(
          {
            action: 'media.updated',
            entityType: 'Media',
            entityId: id,
            changes: diff,
            actor,
          },
          transaction,
        );
      }
      return media;
    });
  }

  /** Deletes a library file that nothing references any more. */
  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    const media = await this.transactions
      .run(async (transaction) => {
        const found = await this.mediaModel.findOne({
          where: { id, visibility: MediaVisibility.Public },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!found) throw new ResourceNotFoundException('Media not found');
        await found.destroy({ transaction });
        await this.audit.record(
          {
            action: 'media.deleted',
            entityType: 'Media',
            entityId: id,
            changes: { originalFilename: found.originalFilename },
            actor,
          },
          transaction,
        );
        return found;
      })
      .catch((error: unknown) => {
        if (error instanceof ForeignKeyConstraintError) {
          throw new ResourceConflictException(
            'The file is still used by a temple, event, page or other record',
            ErrorCode.ResourceInUse,
          );
        }
        throw error;
      });
    await this.deleteStoredFile(media.visibility, media.storageKey);
  }

  /** Best-effort removal of a stored file whose record is gone. */
  async deleteStoredFile(
    visibility: MediaVisibility,
    key: string,
  ): Promise<void> {
    await this.diskFor(visibility)
      .delete(key)
      .catch(() => undefined);
  }

  /**
   * Streams a file (supports Range requests and conditional GETs). Public files
   * may be cached and embedded cross-origin; private files are never cached.
   */
  async serve(
    media: Media,
    req: Request,
    res: Response,
    disposition: 'inline' | 'attachment' = 'inline',
  ): Promise<StreamableFile | undefined> {
    const isPublic = media.visibility === MediaVisibility.Public;
    if (isPublic) {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    }
    try {
      return await serveFile(this.diskFor(media.visibility), media.storageKey, {
        req,
        res,
        disposition,
        filename: media.originalFilename,
        cacheControl: isPublic ? 'public, max-age=86400' : 'private, no-store',
      });
    } catch (error) {
      if (error instanceof StorageFileNotFoundError) {
        throw new ResourceNotFoundException('The file is no longer available');
      }
      throw error;
    }
  }

  /** The public URL of a media file, or null when there is none. */
  readonly urlOf: MediaUrl = (media) => (media ? this.publicUrl(media) : null);

  /** Where a public file can be fetched: the CDN/bucket URL if configured, else the API. */
  publicUrl(media: Pick<Media, 'id' | 'storageKey'>): string {
    if (this.storageSettings.publicBaseUrl) {
      return this.storage.disk(PUBLIC_DISK).url(media.storageKey);
    }
    return `/${this.app.apiPrefix}/v1/media/${media.id}/file`;
  }

  private diskFor(visibility: MediaVisibility) {
    return this.storage.disk(
      visibility === MediaVisibility.Public ? PUBLIC_DISK : PRIVATE_DISK,
    );
  }
}
