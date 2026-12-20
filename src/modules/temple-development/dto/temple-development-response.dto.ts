import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { orNull, pickFields } from '../../../common/utils/dto.util';
import { normalizeMoney } from '../../../common/utils/money.util';
import type { MediaUrl } from '../../media/media.types';
import { MediaKind } from '../../media/models/media.model';
import type { TempleComponent } from '../models/temple-component.model';
import type { TempleDesignPrincipleLink } from '../models/temple-design-principle-link.model';
import type { TempleMilestone } from '../models/temple-milestone.model';
import type { TempleUpdate } from '../models/temple-update.model';
import type { TempleDesignPrinciple } from '../models/temple-design-principle.model';
import {
  DesignPrincipleStatus,
  MilestoneStatus,
  TempleComponentCategory,
  TempleComponentStatus,
  TempleUpdateCategory,
} from '../temple-development.enums';
import type {
  PublicTempleFinance,
  TempleFinancialSummary,
} from '../services/temple-finance.service';
import type { LegacyProject } from '../models/legacy-project.model';
import {
  LegacyProjectStatus,
  LegacyProjectType,
} from '../temple-development.enums';

export class DesignPrincipleResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'TRADITIONAL_ARCHITECTURE' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: DesignPrincipleStatus }) status: DesignPrincipleStatus;
  @ApiProperty() displayOrder: number;

  static fromModel(
    principle: TempleDesignPrinciple,
  ): DesignPrincipleResponseDto {
    return Object.assign(
      new DesignPrincipleResponseDto(),
      pickFields(principle, [
        'id',
        'code',
        'title',
        'description',
        'status',
        'displayOrder',
      ]),
    );
  }
}

export class TempleDesignPrincipleLinkResponseDto {
  @ApiProperty({ type: DesignPrincipleResponseDto })
  designPrinciple: DesignPrincipleResponseDto;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'How the temple applies the principle.',
  })
  notes: string | null;

  static fromModel(
    link: TempleDesignPrincipleLink,
  ): TempleDesignPrincipleLinkResponseDto {
    return Object.assign(new TempleDesignPrincipleLinkResponseDto(), {
      designPrinciple: link.designPrinciple
        ? DesignPrincipleResponseDto.fromModel(link.designPrinciple)
        : undefined,
      notes: orNull(link.notes),
    });
  }
}

// --- milestones -------------------------------------------------------------------

/** A milestone as the public sees it. */
export class PublicMilestoneDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  plannedDate: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  actualDate: string | null;
  @ApiProperty({
    enum: MilestoneStatus,
    description: 'PENDING means not started yet.',
  })
  status: MilestoneStatus;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 0,
    maximum: 100,
  })
  completionPercentage: number | null;
  @ApiProperty() displayOrder: number;

  protected static fill(
    dto: PublicMilestoneDto,
    milestone: TempleMilestone,
  ): void {
    Object.assign(dto, {
      ...pickFields(milestone, ['id', 'name', 'status', 'displayOrder']),
      description: orNull(milestone.description),
      plannedDate: orNull(milestone.plannedDate),
      actualDate: orNull(milestone.actualDate),
      completionPercentage: orNull(milestone.completionPercentage),
    });
  }

  static fromModel(milestone: TempleMilestone): PublicMilestoneDto {
    const dto = new PublicMilestoneDto();
    PublicMilestoneDto.fill(dto, milestone);
    return dto;
  }
}

/** Administrative view of a milestone. */
export class MilestoneResponseDto extends PublicMilestoneDto {
  @ApiProperty() isPublic: boolean;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  createdBy: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  updatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static override fromModel(milestone: TempleMilestone): MilestoneResponseDto {
    const dto = new MilestoneResponseDto();
    PublicMilestoneDto.fill(dto, milestone);
    Object.assign(dto, {
      isPublic: milestone.isPublic,
      createdBy: orNull(milestone.createdBy),
      updatedBy: orNull(milestone.updatedBy),
      createdAt: milestone.createdAt,
      updatedAt: milestone.updatedAt,
    });
    return dto;
  }
}

// --- components ----------------------------------------------------------------------

/** One planned piece of the temple's scope (a hall, a gaushala, ...), as the public sees it. */
export class PublicTempleComponentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty({ enum: TempleComponentCategory })
  category: TempleComponentCategory;
  @ApiProperty({ enum: TempleComponentStatus }) status: TempleComponentStatus;
  @ApiProperty() displayOrder: number;

  static fromModel(component: TempleComponent): PublicTempleComponentDto {
    return Object.assign(new PublicTempleComponentDto(), {
      ...pickFields(component, [
        'id',
        'name',
        'category',
        'status',
        'displayOrder',
      ]),
      description: orNull(component.description),
    });
  }
}

export class TempleComponentResponseDto extends PublicTempleComponentDto {
  @ApiProperty({ format: 'uuid' }) templeId: string;
  @ApiProperty() isPublic: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(component: TempleComponent): TempleComponentResponseDto {
    return Object.assign(
      new TempleComponentResponseDto(),
      PublicTempleComponentDto.fromModel(component),
      pickFields(component, ['templeId', 'isPublic', 'createdAt', 'updatedAt']),
    );
  }
}

// --- progress updates ------------------------------------------------------------------

export class TempleUpdateMediaDto {
  @ApiProperty({ format: 'uuid' }) mediaId: string;
  @ApiPropertyOptional({ nullable: true, type: String }) url: string | null;
  @ApiProperty({
    enum: MediaKind,
    description: 'IMAGE or VIDEO.',
  })
  kind: MediaKind;
  @ApiProperty({ example: 'image/jpeg' }) contentType: string;
  @ApiPropertyOptional({ nullable: true, type: String }) title: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) caption: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) altText: string | null;
  @ApiProperty() displayOrder: number;
}

export class TempleUpdateMilestoneDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

/** A progress update as the public sees it. */
export class PublicTempleUpdateDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: TempleUpdateCategory }) category: TempleUpdateCategory;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ format: 'date' }) updateDate: string;
  @ApiPropertyOptional({ nullable: true, type: Number }) progressPercentage:
    number | null;
  @ApiPropertyOptional({
    type: TempleUpdateMilestoneDto,
    nullable: true,
    description:
      'The milestone the update reports on (public responses: only when that milestone is public).',
  })
  milestone: TempleUpdateMilestoneDto | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  publishedAt: Date | null;
  @ApiProperty({ type: [TempleUpdateMediaDto] })
  media: TempleUpdateMediaDto[];

  protected static fill(
    dto: PublicTempleUpdateDto,
    update: TempleUpdate,
    mediaUrl: MediaUrl,
    publicView: boolean,
  ): void {
    const milestone =
      update.milestone && (!publicView || update.milestone.isPublic)
        ? update.milestone
        : null;
    Object.assign(dto, {
      ...pickFields(update, [
        'id',
        'category',
        'title',
        'description',
        'updateDate',
      ]),
      progressPercentage: orNull(update.progressPercentage),
      milestone: milestone
        ? Object.assign(
            new TempleUpdateMilestoneDto(),
            pickFields(milestone, ['id', 'name']),
          )
        : null,
      publishedAt: orNull(update.publishedAt),
      // Documents attached by earlier versions are kept but no longer shown.
      media: (update.mediaItems ?? [])
        .filter((item) => item.media?.kind !== MediaKind.Document)
        .map((item) =>
          Object.assign(new TempleUpdateMediaDto(), {
            mediaId: item.mediaId,
            url: mediaUrl(item.media),
            kind: item.media?.kind,
            contentType: item.media?.contentType,
            title: item.media?.title ?? null,
            caption: orNull(item.caption),
            altText: item.media?.altText ?? null,
            displayOrder: item.displayOrder,
          }),
        ),
    });
  }

  static fromModel(
    update: TempleUpdate,
    mediaUrl: MediaUrl,
  ): PublicTempleUpdateDto {
    const dto = new PublicTempleUpdateDto();
    PublicTempleUpdateDto.fill(dto, update, mediaUrl, true);
    return dto;
  }
}

export class TempleUpdateResponseDto extends PublicTempleUpdateDto {
  @ApiProperty({ format: 'uuid' }) templeId: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  milestoneId: string | null;
  @ApiProperty({ enum: PublicationStatus })
  publicationStatus: PublicationStatus;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  createdBy: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  updatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(
    update: TempleUpdate,
    mediaUrl: MediaUrl,
  ): TempleUpdateResponseDto {
    const dto = new TempleUpdateResponseDto();
    PublicTempleUpdateDto.fill(dto, update, mediaUrl, false);
    Object.assign(dto, {
      ...pickFields(update, [
        'templeId',
        'publicationStatus',
        'createdAt',
        'updatedAt',
      ]),
      milestoneId: orNull(update.milestoneId),
      createdBy: orNull(update.createdBy),
      updatedBy: orNull(update.updatedBy),
    });
    return dto;
  }
}

// --- finance ------------------------------------------------------------------------------

export class TempleSpendCategoryDto {
  @ApiProperty({ example: 'CONSTRUCTION' }) categoryCode: string;
  @ApiProperty() categoryName: string;
  @ApiProperty() expenseCount: number;
  @ApiProperty({ example: '125000.00' }) total: string;
}

/**
 * The assigned budget and all recorded expenses of a temple (administrators).
 * Money values are strings with 2 decimals.
 */
export class TempleFinancialSummaryDto implements TempleFinancialSummary {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiPropertyOptional({ nullable: true, type: String, example: '2500000.00' })
  assignedBudget: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  budgetDescription: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  budgetAssignedOn: string | null;
  @ApiProperty({
    example: '900000.00',
    description: 'Sum of every recorded expense, public or not.',
  })
  totalExpenses: string;
  @ApiProperty() expenseCount: number;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '1600000.00',
    description:
      'assignedBudget minus totalExpenses (negative when over budget); null without a budget.',
  })
  remainingBudget: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '36.00',
    description: 'totalExpenses as a percentage of assignedBudget.',
  })
  percentageSpent: string | null;
  @ApiProperty({ type: [TempleSpendCategoryDto] })
  byCategory: TempleSpendCategoryDto[];

  static from(summary: TempleFinancialSummary): TempleFinancialSummaryDto {
    return Object.assign(new TempleFinancialSummaryDto(), summary);
  }
}

/** An expense the trust chose to show. */
export class TemplePublicExpenseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'date' }) expenseDate: string;
  @ApiProperty() title: string;
  @ApiProperty() categoryName: string;
  @ApiProperty({ example: '25000.00' }) amount: string;
}

/** The money information of a temple that the trust chose to show. */
export class PublicTempleFinanceDto implements PublicTempleFinance {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '2500000.00',
    description: 'Null unless the budget is public.',
  })
  assignedBudget: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  budgetDescription: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  budgetAssignedOn: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '1600000.00',
    description: 'Null unless the trust chose to show what remains.',
  })
  remainingBudget: string | null;
  @ApiProperty({
    type: [TemplePublicExpenseDto],
    description:
      'Only expenses chosen to be public; newest first, at most 100.',
  })
  expenses: TemplePublicExpenseDto[];
  @ApiProperty({ description: 'How many expenses are public in total.' })
  expenseCount: number;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '800000.00',
    description:
      'Sum of the public expenses only (not all spending); null when none is public.',
  })
  expenseTotal: string | null;

  static from(summary: PublicTempleFinance): PublicTempleFinanceDto {
    return Object.assign(new PublicTempleFinanceDto(), summary);
  }
}

// --- former projects ---------------------------------------------------------------------------

/**
 * A record of the former Projects module, kept read-only. A project merged
 * into a temple shows which; an unmerged one waits for an administrator to
 * attach it (POST /admin/legacy-projects/:id/attach).
 */
export class LegacyProjectResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty({ enum: LegacyProjectType }) projectType: LegacyProjectType;
  @ApiProperty({ enum: LegacyProjectStatus }) status: LegacyProjectStatus;
  @ApiProperty({ example: 'PUBLISHED' }) publicationStatus: string;
  @ApiPropertyOptional({ nullable: true, type: String }) shortDescription:
    string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  templeId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) templeName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  mergedIntoTempleAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String }) mergeNote:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, example: '5000000.00' })
  estimatedBudget: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, example: '4500000.00' })
  approvedBudget: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;

  static fromModel(project: LegacyProject): LegacyProjectResponseDto {
    return Object.assign(new LegacyProjectResponseDto(), {
      ...pickFields(project, [
        'id',
        'name',
        'slug',
        'projectType',
        'status',
        'publicationStatus',
        'createdAt',
      ]),
      shortDescription: orNull(project.shortDescription),
      templeId: orNull(project.templeId),
      templeName: project.temple?.name ?? null,
      mergedIntoTempleAt: orNull(project.mergedIntoTempleAt),
      mergeNote: orNull(project.mergeNote),
      estimatedBudget: project.estimatedBudget
        ? normalizeMoney(project.estimatedBudget)
        : null,
      approvedBudget: project.approvedBudget
        ? normalizeMoney(project.approvedBudget)
        : null,
    });
  }
}

/** Where an old /projects/:slug link now goes. */
export class LegacyProjectRedirectDto {
  @ApiProperty() projectSlug: string;
  @ApiProperty({ description: 'The temple page that holds this project now.' })
  templeSlug: string;
}
