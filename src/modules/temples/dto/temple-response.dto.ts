import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { orNull, pickFields } from '../../../common/utils/dto.util';
import type { MediaUrl } from '../../media/media.types';
import { normalizeMoney } from '../../../common/utils/money.util';
import type { TempleComponent } from '../../temple-development/models/temple-component.model';
import type { TempleDesignPrincipleLink } from '../../temple-development/models/temple-design-principle-link.model';
import type { TempleMilestone } from '../../temple-development/models/temple-milestone.model';
import type { Facility } from '../models/facility.model';
import type { Temple } from '../models/temple.model';
import type { TempleFacility } from '../models/temple-facility.model';
import type { TempleMedia } from '../models/temple-media.model';
import type { TemplePolicy } from '../models/temple-policy.model';
import type { TempleSchedule } from '../models/temple-schedule.model';
import {
  ActivityType,
  FacilityAvailability,
  FacilityCategory,
  PolicyCategory,
  PolicyStatus,
  RecurrenceType,
  ScheduleStatus,
  DevelopmentStatus,
  OperationalStatus,
} from '../temples.enums';
import {
  PublicMilestoneDto,
  PublicTempleComponentDto,
  PublicTempleUpdateDto,
  TempleDesignPrincipleLinkResponseDto,
  PublicTempleFinanceDto,
} from '../../temple-development/dto/temple-development-response.dto';
import { TempleMediaItemDto } from './temple-media-item.dto';

export {
  TempleMediaItemDto,
  TempleMediaResponseDto,
} from './temple-media-item.dto';

export class FacilityResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'GAUSHALA' }) code: string;
  @ApiProperty({ example: 'Gaushala' }) name: string;
  @ApiProperty({ enum: FacilityCategory }) category: FacilityCategory;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty() displayOrder: number;

  static fromModel(facility: Facility): FacilityResponseDto {
    return Object.assign(new FacilityResponseDto(), {
      ...pickFields(facility, [
        'id',
        'code',
        'name',
        'category',
        'isActive',
        'displayOrder',
      ]),
      description: orNull(facility.description),
    });
  }
}

export class TempleFacilityResponseDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Id of the temple-facility link.',
  })
  id: string;
  @ApiProperty({ type: FacilityResponseDto }) facility: FacilityResponseDto;
  @ApiProperty({ enum: FacilityAvailability })
  availabilityStatus: FacilityAvailability;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) operatingHours:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) capacity:
    number | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  startDate: string | null;

  static fromModel(link: TempleFacility): TempleFacilityResponseDto {
    return Object.assign(new TempleFacilityResponseDto(), {
      id: link.id,
      facility: link.facility
        ? FacilityResponseDto.fromModel(link.facility)
        : undefined,
      availabilityStatus: link.availabilityStatus,
      description: orNull(link.description),
      operatingHours: orNull(link.operatingHours),
      capacity: orNull(link.capacity),
      startDate: orNull(link.startDate),
    });
  }
}

export class TemplePolicyResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: PolicyCategory }) policyCategory: PolicyCategory;
  @ApiProperty({ enum: PolicyStatus }) status: PolicyStatus;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  effectiveFrom: string | null;
  @ApiProperty() displayOrder: number;

  static fromModel(policy: TemplePolicy): TemplePolicyResponseDto {
    return Object.assign(new TemplePolicyResponseDto(), {
      ...pickFields(policy, [
        'id',
        'title',
        'description',
        'policyCategory',
        'status',
        'displayOrder',
      ]),
      effectiveFrom: orNull(policy.effectiveFrom),
    });
  }
}

export class TempleScheduleResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty({ enum: ActivityType }) activityType: ActivityType;
  @ApiProperty({ enum: RecurrenceType }) recurrenceType: RecurrenceType;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'ISO weekday, 1 = Monday.',
  })
  dayOfWeek: number | null;
  @ApiProperty({ example: '18:30:00' }) startTime: string;
  @ApiPropertyOptional({ nullable: true, type: String }) endTime: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  facilityId: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) facilityName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  validFrom: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  validUntil: string | null;
  @ApiProperty({ enum: ScheduleStatus }) status: ScheduleStatus;

  static fromModel(schedule: TempleSchedule): TempleScheduleResponseDto {
    return Object.assign(new TempleScheduleResponseDto(), {
      ...pickFields(schedule, [
        'id',
        'title',
        'activityType',
        'recurrenceType',
        'startTime',
        'status',
      ]),
      description: orNull(schedule.description),
      dayOfWeek: orNull(schedule.dayOfWeek),
      endTime: orNull(schedule.endTime),
      facilityId: orNull(schedule.facilityId),
      facilityName: schedule.facility?.name ?? null,
      validFrom: orNull(schedule.validFrom),
      validUntil: orNull(schedule.validUntil),
    });
  }
}

function toNumber(value: string | number | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/** Fields shared by the public and administrative temple representations. */
export class TempleSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiPropertyOptional({ nullable: true, type: String }) shortDescription:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Null while the temple has no address yet (planned temples).',
  })
  addressLine1: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) addressLine2:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) city: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) district:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) state: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) country: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) postalCode:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) latitude:
    number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) longitude:
    number | null;
  @ApiProperty({
    enum: DevelopmentStatus,
    description: 'How far the building work is.',
  })
  developmentStatus: DevelopmentStatus;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'What is happening now, for visitors (always given while ON_HOLD or UNDER_RENOVATION, except on records of earlier versions).',
  })
  statusDescription: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  statusEffectiveDate: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date',
    description: 'When the current status is expected to end, if known.',
  })
  statusExpectedDate: string | null;
  @ApiProperty({
    enum: OperationalStatus,
    description:
      'Whether visitors can come now. Independent of developmentStatus: a COMPLETED temple is not necessarily OPEN.',
  })
  operationalStatus: OperationalStatus;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Why the temple is closed (closed statuses only).',
  })
  closureReason: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  closedSince: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date',
    description: 'TEMPORARILY_CLOSED only.',
  })
  expectedReopeningDate: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  expectedCompletionDate: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  actualCompletionDate: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) contactPhone:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) contactEmail:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) mainImageUrl:
    string | null;

  protected static fill(
    dto: TempleSummaryDto,
    temple: Temple,
    mediaUrl: MediaUrl,
  ): void {
    Object.assign(dto, {
      ...pickFields(temple, [
        'id',
        'name',
        'slug',
        'developmentStatus',
        'operationalStatus',
      ]),
      shortDescription: orNull(temple.shortDescription),
      statusDescription: orNull(temple.statusDescription),
      statusEffectiveDate: orNull(temple.statusEffectiveDate),
      statusExpectedDate: orNull(temple.statusExpectedDate),
      description: orNull(temple.description),
      addressLine1: orNull(temple.addressLine1),
      addressLine2: orNull(temple.addressLine2),
      city: orNull(temple.city),
      district: orNull(temple.district),
      state: orNull(temple.state),
      country: orNull(temple.country),
      postalCode: orNull(temple.postalCode),
      latitude: toNumber(temple.latitude),
      longitude: toNumber(temple.longitude),
      closureReason: orNull(temple.closureReason),
      closedSince: orNull(temple.closedSince),
      expectedReopeningDate: orNull(temple.expectedReopeningDate),
      expectedCompletionDate: orNull(temple.expectedCompletionDate),
      actualCompletionDate: orNull(temple.actualCompletionDate),
      contactPhone: orNull(temple.contactPhone),
      contactEmail: orNull(temple.contactEmail),
      mainImageUrl: mediaUrl(temple.mainImage),
    });
  }

  static fromModel(temple: Temple, mediaUrl: MediaUrl): TempleSummaryDto {
    const dto = new TempleSummaryDto();
    TempleSummaryDto.fill(dto, temple, mediaUrl);
    return dto;
  }
}

export class PublicTempleFacilityDto extends TempleFacilityResponseDto {
  @ApiProperty({ type: [TempleMediaItemDto] }) media: TempleMediaItemDto[];
}

export class PublicTemplePolicyDto extends TemplePolicyResponseDto {
  @ApiProperty({ type: [TempleMediaItemDto] }) media: TempleMediaItemDto[];
}

/** The development parts of a public temple page, loaded with the temple. */
export interface PublicTempleDevelopment {
  milestones: TempleMilestone[];
  components: TempleComponent[];
  designPrincipleLinks: TempleDesignPrincipleLink[];
  progressPercentage: number | null;
  recentUpdates?: PublicTempleUpdateDto[];
  financialSummary?: PublicTempleFinanceDto | null;
}

/**
 * A published temple: its visitor information (gallery, facilities, active
 * policies and schedules) and its development journey (plan, public
 * milestones, scope and design principles), the latest progress updates and
 * the money information the trust chose to show. All updates: GET /temples/:slug/updates.
 */
export class PublicTempleDetailDto extends TempleSummaryDto {
  @ApiPropertyOptional({ nullable: true, type: String }) vision: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) mission: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) purpose: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) objectives:
    string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Planned development and construction details.',
  })
  developmentPlan: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  plannedStartDate: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'The latest progress reported in a published update.',
  })
  progressPercentage: number | null;
  @ApiProperty({
    type: [TempleMediaItemDto],
    description: 'Photos and videos of the temple itself, in display order.',
  })
  gallery: TempleMediaItemDto[];
  @ApiProperty({ type: [PublicTempleFacilityDto] })
  facilities: PublicTempleFacilityDto[];
  @ApiProperty({ type: [PublicTemplePolicyDto] })
  policies: PublicTemplePolicyDto[];
  @ApiProperty({ type: [TempleScheduleResponseDto] })
  schedules: TempleScheduleResponseDto[];
  @ApiProperty({
    type: [PublicMilestoneDto],
    description: 'Public milestones.',
  })
  milestones: PublicMilestoneDto[];
  @ApiProperty({ type: [PublicTempleComponentDto] })
  components: PublicTempleComponentDto[];
  @ApiProperty({ type: [TempleDesignPrincipleLinkResponseDto] })
  designPrinciples: TempleDesignPrincipleLinkResponseDto[];
  @ApiProperty({
    type: [PublicTempleUpdateDto],
    description: 'The 5 latest published progress updates.',
  })
  recentUpdates: PublicTempleUpdateDto[];
  @ApiPropertyOptional({
    type: PublicTempleFinanceDto,
    nullable: true,
    description:
      'Only what the trust chose to show; null when that is nothing.',
  })
  financialSummary: PublicTempleFinanceDto | null;

  /**
   * `media`: the temple's public gallery items; each goes to the temple's own
   * gallery, a facility or a policy.
   */
  static fromDetail(
    temple: Temple,
    mediaUrl: MediaUrl,
    media: TempleMedia[] = [],
    development?: PublicTempleDevelopment,
  ): PublicTempleDetailDto {
    const dto = new PublicTempleDetailDto();
    TempleSummaryDto.fill(dto, temple, mediaUrl);
    Object.assign(dto, {
      vision: orNull(temple.vision),
      mission: orNull(temple.mission),
      purpose: orNull(temple.purpose),
      objectives: orNull(temple.objectives),
      developmentPlan: orNull(temple.developmentPlan),
      plannedStartDate: orNull(temple.plannedStartDate),
      progressPercentage: development?.progressPercentage ?? null,
    });
    const itemsFor = (
      match: (item: TempleMedia) => boolean,
    ): TempleMediaItemDto[] =>
      media
        .filter(match)
        .map((item) => TempleMediaItemDto.fromModel(item, mediaUrl));
    dto.gallery = itemsFor(
      (item) => !item.templeFacilityId && !item.templePolicyId,
    );
    dto.facilities = (temple.templeFacilities ?? []).map((link) =>
      Object.assign(
        new PublicTempleFacilityDto(),
        TempleFacilityResponseDto.fromModel(link),
        { media: itemsFor((item) => item.templeFacilityId === link.id) },
      ),
    );
    dto.policies = (temple.policies ?? []).map((policy) =>
      Object.assign(
        new PublicTemplePolicyDto(),
        TemplePolicyResponseDto.fromModel(policy),
        { media: itemsFor((item) => item.templePolicyId === policy.id) },
      ),
    );
    dto.schedules = (temple.schedules ?? []).map((schedule) =>
      TempleScheduleResponseDto.fromModel(schedule),
    );
    dto.milestones = (development?.milestones ?? []).map((milestone) =>
      PublicMilestoneDto.fromModel(milestone),
    );
    dto.components = (development?.components ?? []).map((component) =>
      PublicTempleComponentDto.fromModel(component),
    );
    dto.designPrinciples = (development?.designPrincipleLinks ?? [])
      .filter((link) => link.designPrinciple)
      .map((link) => TempleDesignPrincipleLinkResponseDto.fromModel(link));
    dto.recentUpdates = development?.recentUpdates ?? [];
    dto.financialSummary = development?.financialSummary ?? null;
    return dto;
  }
}

export class TempleUserDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true, type: String }) firstName:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) lastName:
    string | null;
}

/**
 * Administrative view of a temple: the whole record, plan, budget and
 * internal notes included. Facilities, policies, schedules, milestones,
 * updates, scope and media have their own endpoints.
 */
export class TempleResponseDto extends TempleSummaryDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  mainImageMediaId: string | null;
  @ApiProperty() displayOrder: number;
  @ApiPropertyOptional({ nullable: true, type: String }) vision: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) mission: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) purpose: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) objectives:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  developmentPlan: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  plannedStartDate: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  developmentManagerId: string | null;
  @ApiPropertyOptional({ type: TempleUserDto, nullable: true })
  developmentManager: TempleUserDto | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  internalNotes: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '2500000.00',
    description: 'The budget the trust assigned.',
  })
  assignedBudget: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, example: 'INR' })
  budgetCurrency: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  budgetAssignedOn: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  budgetDescription: string | null;
  @ApiProperty({ description: 'The assigned budget is shown publicly.' })
  budgetPublic: boolean;
  @ApiProperty({ description: 'What remains of it is shown publicly.' })
  remainingBudgetPublic: boolean;
  @ApiProperty({
    description: 'The expenses marked isPublic are shown publicly.',
  })
  expensesPublic: boolean;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'The single status the temple had before development and visitor status were separated (PLANNED, UNDER_CONSTRUCTION, ACTIVE, UNDER_RENOVATION, CLOSED). History only.',
  })
  legacyStatus: string | null;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'The former project this temple was created from when temples and projects were merged.',
  })
  createdFromProjectId: string | null;
  @ApiProperty({ enum: PublicationStatus })
  publicationStatus: PublicationStatus;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  publishedAt: Date | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  createdBy: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  updatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(temple: Temple, mediaUrl: MediaUrl): TempleResponseDto {
    const dto = new TempleResponseDto();
    TempleSummaryDto.fill(dto, temple, mediaUrl);
    const manager = temple.developmentManager;
    Object.assign(dto, {
      mainImageMediaId: orNull(temple.mainImageMediaId),
      displayOrder: temple.displayOrder,
      vision: orNull(temple.vision),
      mission: orNull(temple.mission),
      purpose: orNull(temple.purpose),
      objectives: orNull(temple.objectives),
      developmentPlan: orNull(temple.developmentPlan),
      plannedStartDate: orNull(temple.plannedStartDate),
      developmentManagerId: orNull(temple.developmentManagerId),
      developmentManager: manager
        ? Object.assign(new TempleUserDto(), {
            id: manager.id,
            email: manager.email,
            firstName: orNull(manager.firstName),
            lastName: orNull(manager.lastName),
          })
        : null,
      internalNotes: orNull(temple.internalNotes),
      assignedBudget: temple.approvedBudget
        ? normalizeMoney(temple.approvedBudget)
        : null,
      budgetCurrency: orNull(temple.budgetCurrency),
      budgetAssignedOn: orNull(temple.budgetApprovedOn),
      budgetDescription: orNull(temple.budgetNotes),
      budgetPublic: temple.budgetPublic,
      remainingBudgetPublic: temple.remainingBudgetPublic,
      expensesPublic: temple.expensesPublic,
      legacyStatus: orNull(temple.legacyStatus),
      createdFromProjectId: orNull(temple.createdFromProjectId),
      publicationStatus: temple.publicationStatus,
      publishedAt: orNull(temple.publishedAt),
      createdBy: orNull(temple.createdBy),
      updatedBy: orNull(temple.updatedBy),
      createdAt: temple.createdAt,
      updatedAt: temple.updatedAt,
    });
    return dto;
  }
}
