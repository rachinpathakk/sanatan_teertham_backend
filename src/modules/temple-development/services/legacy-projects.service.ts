import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type WhereOptions } from 'sequelize';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  AppException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import { Temple } from '../../temples/models/temple.model';
import { TemplesService } from '../../temples/services/temples.service';
import type {
  AttachLegacyProjectDto,
  ListLegacyProjectsQueryDto,
} from '../dto/legacy-project.dto';
import { LegacyProject } from '../models/legacy-project.model';

/** Tables whose rows belonged to a project and now belong to its temple. */
const CHILD_TABLES = [
  'land_parcels',
  'temple_milestones',
  'temple_updates',
  'temple_components',
] as const;

/** Plan fields a temple takes from an attached project when it has none. */
const PLAN_FIELDS: ReadonlyArray<[string, string]> = [
  ['short_description', 'short_description'],
  ['vision', 'vision'],
  ['mission', 'mission'],
  ['purpose', 'purpose'],
  ['objectives', 'objectives'],
  ['development_plan', 'description'],
  ['planned_start_date', 'planned_start_date'],
  ['expected_completion_date', 'expected_completion_date'],
  ['development_manager_id', 'project_manager_id'],
];

const MERGE_NOTE =
  'Attached to its temple by an administrator: land, milestones, updates, scope, design principles, media and expenses now belong to the temple.';

/**
 * The records of the former Projects module, kept read-only as history.
 * Projects whose temple was clear were merged by the migration; any other
 * project waits here until an administrator attaches it to a temple. Nothing
 * is created, guessed or deleted.
 */
@Injectable()
export class LegacyProjectsService {
  constructor(
    @InjectModel(LegacyProject)
    private readonly projectModel: typeof LegacyProject,
    private readonly temples: TemplesService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  list(query: ListLegacyProjectsQueryDto): Promise<LegacyProject[]> {
    const where: WhereOptions<LegacyProject> = {};
    if (query.merged === true) where.mergedIntoTempleAt = { [Op.ne]: null };
    if (query.merged === false) where.mergedIntoTempleAt = { [Op.is]: null };
    if (query.templeId) where.templeId = query.templeId;
    return this.projectModel.findAll({
      where,
      include: [{ model: Temple, attributes: ['id', 'name', 'slug'] }],
      order: [
        ['mergedIntoTempleAt', 'ASC NULLS FIRST'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  /**
   * Attaches a project that the migration could not place to a temple, the
   * way the migration merged the others: its land, milestones, updates,
   * scope, design principles (unless the temple already follows them), media
   * and expenses move to the temple; plan fields and the budget fill only
   * what the temple does not have yet. The temple's statuses are not changed.
   */
  async attach(
    id: string,
    dto: AttachLegacyProjectDto,
    actor: AuthenticatedUser,
  ): Promise<LegacyProject> {
    await this.transactions.run(async (transaction) => {
      const project = await this.projectModel.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!project) throw this.notFound();
      if (project.mergedIntoTempleAt) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.InvalidStateTransition,
          'This project is already part of a temple',
        );
      }
      if (project.templeId && project.templeId !== dto.templeId) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.InvalidStateTransition,
          'This project already names another temple; attach it to that temple',
        );
      }
      await this.temples.lock(dto.templeId, transaction);
      const sequelize = this.projectModel.sequelize!;
      const run = (sql: string): Promise<unknown> =>
        sequelize.query(sql, {
          replacements: { projectId: id, templeId: dto.templeId },
          transaction,
        });

      for (const [templeColumn, projectColumn] of PLAN_FIELDS) {
        await run(
          `UPDATE temples t SET ${templeColumn} = p.${projectColumn}
             FROM projects p
            WHERE p.id = :projectId AND t.id = :templeId
              AND t.${templeColumn} IS NULL AND p.${projectColumn} IS NOT NULL`,
        );
      }
      await run(
        `UPDATE temples t SET
           estimated_budget = p.estimated_budget, approved_budget = p.approved_budget,
           budget_currency = p.budget_currency, budget_approved_on = p.budget_approved_on,
           budget_notes = p.budget_notes, budget_public = p.budget_public
          FROM projects p
         WHERE p.id = :projectId AND t.id = :templeId
           AND (p.estimated_budget IS NOT NULL OR p.approved_budget IS NOT NULL)
           AND t.estimated_budget IS NULL AND t.approved_budget IS NULL`,
      );
      for (const table of CHILD_TABLES) {
        await run(
          `UPDATE "${table}" SET temple_id = :templeId
            WHERE legacy_project_id = :projectId AND temple_id IS NULL`,
        );
      }
      await run(
        `UPDATE temple_design_principle_links l SET temple_id = :templeId
          WHERE l.legacy_project_id = :projectId AND l.temple_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM temple_design_principle_links k
                             WHERE k.temple_id = :templeId
                               AND k.design_principle_id = l.design_principle_id)`,
      );
      await run(
        // Photos and videos join the one gallery; land photos start hidden.
        `INSERT INTO temple_media (temple_id, milestone_id, land_parcel_id, media_id, media_type, legacy_media_type,
                                   caption, display_order, is_public, legacy_project_media_id,
                                   created_at, updated_at)
         SELECT :templeId, pm.milestone_id, pm.land_parcel_id, pm.media_id,
                CASE WHEN pm.media_type = 'DOCUMENT' OR pm.land_parcel_id IS NOT NULL
                     THEN pm.media_type ELSE 'GALLERY' END,
                pm.media_type, pm.caption, pm.display_order,
                pm.is_public AND pm.media_type <> 'LAND' AND pm.land_parcel_id IS NULL, pm.id, pm.created_at, pm.updated_at
           FROM project_media pm
          WHERE pm.project_id = :projectId
         ON CONFLICT DO NOTHING`,
      );
      await run(
        `UPDATE expenses SET temple_id = :templeId
          WHERE legacy_project_id = :projectId AND temple_id IS NULL`,
      );
      project.set({
        templeId: dto.templeId,
        mergedIntoTempleAt: new Date(),
        mergeNote: MERGE_NOTE,
      });
      await project.save({ transaction });
      await this.audit.record(
        {
          action: 'temple.legacy_project_merged',
          entityType: 'Temple',
          entityId: dto.templeId,
          changes: {
            project: {
              name: project.name,
              slug: project.slug,
              projectType: project.projectType,
              status: project.status,
              publicationStatus: project.publicationStatus,
            },
          },
          metadata: {
            legacyProjectId: id,
            createdTemple: false,
            ...(dto.note ? { note: dto.note } : {}),
          },
          actor,
        },
        transaction,
      );
    });
    const project = await this.projectModel.findByPk(id, {
      include: [{ model: Temple, attributes: ['id', 'name', 'slug'] }],
    });
    if (!project) throw this.notFound();
    return project;
  }

  /**
   * Where an old public /projects/:slug link goes now: the temple page of a
   * project that was public and is part of a public temple. 404 otherwise.
   */
  async publicRedirect(
    slug: string,
  ): Promise<{ projectSlug: string; templeSlug: string }> {
    const project = await this.projectModel.findOne({
      where: {
        slug,
        publicationStatus: PublicationStatus.Published,
        mergedIntoTempleAt: { [Op.ne]: null },
      },
      include: [
        {
          model: Temple,
          attributes: ['slug'],
          required: true,
          where: { publicationStatus: PublicationStatus.Published },
        },
      ],
    });
    if (!project?.temple) throw this.notFound();
    return { projectSlug: project.slug, templeSlug: project.temple.slug };
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Project not found');
  }
}
