import { HttpStatus, Injectable, type StreamableFile } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import type { StoredUpload } from '@nestjs/storage';
import type { Request, Response } from 'express';
import {
  Op,
  type Includeable,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { plainFields } from '../../../common/utils/dto.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { Media, MediaVisibility } from '../../media/models/media.model';
import { MediaService } from '../../media/services/media.service';
import type {
  ListTrustDocumentsQueryDto,
  UpdateTrustDocumentDto,
  UploadTrustDocumentDto,
} from '../dto/trust-document.dto';
import { TrustDocumentStatus } from '../governance.enums';
import { TrustDocument } from '../models/trust-document.model';
import { Trustee } from '../models/trustee.model';
import { TrusteesService } from './trustees.service';

const ENTITY = 'TrustDocument';

const INCLUDE: Includeable[] = [
  { model: Trustee, attributes: ['id', 'fullName'] },
  {
    model: Media,
    attributes: ['id', 'originalFilename', 'contentType', 'sizeBytes'],
  },
];

/**
 * Official trust documents. Files are stored on the private disk, downloads
 * go through a permission-checked endpoint and are audited, and documents are
 * archived rather than deleted.
 */
@Injectable()
export class TrustDocumentsService {
  constructor(
    @InjectModel(TrustDocument)
    private readonly documentModel: typeof TrustDocument,
    private readonly trustees: TrusteesService,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  async list(
    query: ListTrustDocumentsQueryDto,
  ): Promise<PaginatedResult<TrustDocument>> {
    const where: WhereOptions<TrustDocument> = {};
    if (query.documentType) where.documentType = query.documentType;
    if (query.status) where.status = query.status;
    if (query.trusteeId) where.trusteeId = query.trusteeId;
    if (query.validUntilBefore)
      where.validUntil = { [Op.lte]: query.validUntilBefore };
    const { rows, count } = await this.documentModel.findAndCountAll({
      where: andWhere<TrustDocument>(
        where,
        searchWhere<TrustDocument>(['title', 'referenceNumber'], query.search),
      ),
      include: INCLUDE,
      offset: query.offset,
      limit: query.limit,
      order: [
        ['createdAt', query.sortOrder],
        ['id', query.sortOrder],
      ],
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  async get(id: string, transaction?: Transaction): Promise<TrustDocument> {
    const document = await this.documentModel.findByPk(id, {
      include: INCLUDE,
      transaction,
    });
    if (!document) throw this.notFound();
    return document;
  }

  /** Records an uploaded file (already on the private disk) with its metadata, atomically. */
  async upload(
    file: StoredUpload | undefined,
    dto: UploadTrustDocumentDto,
    actor: AuthenticatedUser,
  ): Promise<TrustDocument> {
    this.assertValidity(dto.issuedOn, dto.validUntil);
    const id = await this.transactions.run(async (transaction) => {
      if (dto.trusteeId)
        await this.trustees.assertExists(dto.trusteeId, transaction);
      const media = await this.media.registerUpload(
        file,
        MediaVisibility.Private,
        { title: dto.title },
        actor,
        transaction,
      );
      const document = await this.documentModel.create(
        {
          ...plainFields(dto),
          mediaId: media.id,
          status: TrustDocumentStatus.Active,
          uploadedBy: actor.id,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'trust_document.uploaded',
          entityType: ENTITY,
          entityId: document.id,
          changes: {
            title: document.title,
            documentType: document.documentType,
          },
          metadata: {
            contentType: media.contentType,
            sizeBytes: media.sizeBytes,
          },
          actor,
        },
        transaction,
      );
      return document.id;
    });
    return this.get(id);
  }

  async update(
    id: string,
    dto: UpdateTrustDocumentDto,
    actor: AuthenticatedUser,
  ): Promise<TrustDocument> {
    await this.transactions.run(async (transaction) => {
      const document = await this.lock(id, transaction);
      const changes = pickDefined(dto);
      this.assertValidity(
        changes.issuedOn === undefined ? document.issuedOn : changes.issuedOn,
        changes.validUntil === undefined
          ? document.validUntil
          : changes.validUntil,
      );
      if (changes.trusteeId)
        await this.trustees.assertExists(changes.trusteeId, transaction);
      const diff = diffFields(document.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      document.set(changes);
      await document.save({ transaction });
      await this.audit.record(
        {
          action: 'trust_document.updated',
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

  async setStatus(
    id: string,
    status: TrustDocumentStatus,
    actor: AuthenticatedUser,
  ): Promise<TrustDocument> {
    await this.transactions.run(async (transaction) => {
      const document = await this.lock(id, transaction);
      if (document.status === status) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.InvalidStateTransition,
          `The document is already ${status}`,
        );
      }
      const from = document.status;
      document.status = status;
      await document.save({ transaction });
      await this.audit.record(
        {
          action:
            status === TrustDocumentStatus.Archived
              ? 'trust_document.archived'
              : 'trust_document.restored',
          entityType: ENTITY,
          entityId: id,
          changes: { status: { from, to: status } },
          actor,
        },
        transaction,
      );
    });
    return this.get(id);
  }

  /** Streams the file as an attachment and records who downloaded it. */
  async download(
    id: string,
    actor: AuthenticatedUser,
    req: Request,
    res: Response,
  ): Promise<StreamableFile | undefined> {
    const document = await this.documentModel.findByPk(id, {
      include: [{ model: Media }],
    });
    if (!document?.file) throw this.notFound();
    const stream = await this.media.serve(
      document.file,
      req,
      res,
      'attachment',
    );
    await this.audit.record({
      action: 'trust_document.downloaded',
      entityType: ENTITY,
      entityId: id,
      metadata: { title: document.title },
      actor,
    });
    return stream;
  }

  private assertValidity(
    issuedOn: string | null | undefined,
    validUntil: string | null | undefined,
  ): void {
    if (issuedOn && validUntil && validUntil < issuedOn) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.BusinessRuleViolation,
        'validUntil must not be before issuedOn',
      );
    }
  }

  private async lock(
    id: string,
    transaction: Transaction,
  ): Promise<TrustDocument> {
    const document = await this.documentModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!document) throw this.notFound();
    return document;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Trust document not found');
  }
}
