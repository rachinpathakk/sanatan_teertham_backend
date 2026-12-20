import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  literal,
  Op,
  type Includeable,
  type OrderItem,
  type Transaction,
  type WhereOptions,
} from 'sequelize';
import type { Literal } from 'sequelize/types/utils';

import { ErrorCode } from '../../../common/constants/error-codes';
import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import {
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { normalizeMoney } from '../../../common/utils/money.util';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { PaginatedResult } from '../../../common/utils/pagination.util';
import { andWhere, searchWhere } from '../../../common/utils/query.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { generateUniqueSlug } from '../../../database/slug.helper';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import {
  MediaService,
  PUBLIC_IMAGE,
  PUBLIC_IMAGE_OR_VIDEO,
} from '../../media/services/media.service';
import { Temple } from '../../temples/models/temple.model';
import { TemplesService } from '../../temples/services/temples.service';
import type {
  CreateEventDto,
  ListEventsQueryDto,
  PublicListEventsQueryDto,
  UpdateEventDto,
} from '../dto/event.dto';
import {
  EntryType,
  EventKind,
  EventStatus,
  EventTiming,
  EventType,
  GuestType,
  PUBLIC_EVENT_STATUSES,
  RegistrationPaymentStatus,
  RegistrationStatus,
  TicketTypeStatus,
  VenueType,
} from '../events.enums';
import {
  assertEventDates,
  assertEventTransition,
  eventEnd,
  eventRuleViolation,
  galleryTypeOf,
  initialStatus,
  type EventAction,
} from '../events.rules';
import { EventGuest } from '../models/event-guest.model';
import { EventMedia } from '../models/event-media.model';
import { EventRegistration } from '../models/event-registration.model';
import { EventTicketType } from '../models/event-ticket-type.model';
import { EventVenue } from '../models/event-venue.model';
import { Event } from '../models/event.model';
import { EventCapacityService } from './event-capacity.service';

const ENTITY = 'Event';
const MEDIA_ATTRIBUTES = ['id', 'storageKey'];
/** Name of the one ticket type that holds the price of a paid event. */
const TICKET_NAME = 'Entry';

const SUMMARY_INCLUDE: Includeable[] = [
  { model: Media, as: 'featuredImage', attributes: MEDIA_ATTRIBUTES },
  {
    model: EventVenue,
    as: 'venues',
    separate: true,
    order: [
      ['displayOrder', 'ASC'],
      ['createdAt', 'ASC'],
    ],
    include: [
      {
        model: Temple,
        as: 'temple',
        attributes: [
          'id',
          'name',
          'slug',
          'city',
          'state',
          'publicationStatus',
        ],
      },
    ],
  },
  {
    model: EventTicketType,
    as: 'ticketTypes',
    separate: true,
    order: [
      ['displayOrder', 'ASC'],
      ['name', 'ASC'],
    ],
  },
];

const DETAIL_INCLUDE: Includeable[] = [
  ...SUMMARY_INCLUDE,
  {
    model: EventGuest,
    as: 'guests',
    separate: true,
    order: [
      ['displayOrder', 'ASC'],
      ['name', 'ASC'],
    ],
    include: [{ model: Media, as: 'photo', attributes: MEDIA_ATTRIBUTES }],
  },
  {
    model: EventMedia,
    as: 'mediaItems',
    separate: true,
    order: [
      ['displayOrder', 'ASC'],
      ['createdAt', 'ASC'],
    ],
    include: [
      {
        model: Media,
        as: 'media',
        attributes: [...MEDIA_ATTRIBUTES, 'kind', 'altText'],
      },
    ],
  },
];

/** Events that can no longer be edited. */
const CLOSED_STATUSES: readonly EventStatus[] = [
  EventStatus.Completed,
  EventStatus.Cancelled,
];

function toDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : new Date(value);
}

/** Where an event takes place: temples of the trust and/or one other place. */
interface Places {
  templeIds: string[];
  location: { name: string; address: string | null } | null;
}

/**
 * Events (with a date, and optionally registration or a fee) and announcements
 * (news and notices, no date needed), in one module. Both are public as soon
 * as they are created: there are no drafts. The public never sees registrations
 * or personal data.
 *
 * Permissions: events.create / events.update / events.publish (registration
 * and completion) / events.cancel / events.delete.
 */
@Injectable()
export class EventsService {
  constructor(
    @InjectModel(Event) private readonly eventModel: typeof Event,
    @InjectModel(EventRegistration)
    private readonly registrationModel: typeof EventRegistration,
    @InjectModel(EventVenue) private readonly venueModel: typeof EventVenue,
    @InjectModel(EventTicketType)
    private readonly ticketModel: typeof EventTicketType,
    @InjectModel(EventGuest) private readonly guestModel: typeof EventGuest,
    @InjectModel(EventMedia)
    private readonly eventMediaModel: typeof EventMedia,
    @InjectModel(Temple) private readonly templeModel: typeof Temple,
    private readonly temples: TemplesService,
    private readonly capacity: EventCapacityService,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  // --- administration -------------------------------------------------------------

  async listAdmin(query: ListEventsQueryDto): Promise<PaginatedResult<Event>> {
    const where: WhereOptions<Event> = {};
    if (query.status) where.status = query.status;
    if (query.eventType) where.eventType = query.eventType;
    if (query.entryType) where.entryType = query.entryType;
    const direction = `${query.sortOrder} NULLS LAST`;
    return this.findPage(
      andWhere<Event>(where, this.timingWhere(query.when)),
      query,
      [
        query.sortBy === 'date'
          ? [this.dateExpression(), direction]
          : [query.sortBy, direction],
      ],
    );
  }

  async getAdmin(id: string, transaction?: Transaction): Promise<Event> {
    const event = await this.eventModel.findByPk(id, {
      include: DETAIL_INCLUDE,
      transaction,
    });
    if (!event) throw this.notFound();
    return event;
  }

  async create(dto: CreateEventDto, actor: AuthenticatedUser): Promise<Event> {
    const kind = dto.kind ?? EventKind.Event;
    const entryType = dto.entryType ?? EntryType.Free;
    const dates = {
      startDateTime: toDate(dto.startDateTime) ?? null,
      endDateTime: toDate(dto.endDateTime) ?? null,
      registrationStartDate: null,
      registrationEndDate: toDate(dto.registrationEndDate) ?? null,
    };
    this.assertContent(kind, entryType, {
      ...dates,
      shortDescription: dto.shortDescription ?? null,
      description: dto.description ?? null,
    });
    const price = this.priceFor(entryType, dto.price, null);

    const id = await this.transactions.run(async (transaction) => {
      await this.media.assertUsable(
        dto.featuredImageMediaId,
        PUBLIC_IMAGE,
        transaction,
      );
      const event = await this.eventModel.create(
        {
          kind,
          title: dto.title,
          slug: await generateUniqueSlug(
            this.eventModel,
            dto.title,
            transaction,
          ),
          shortDescription: dto.shortDescription || null,
          description: dto.description || null,
          eventType: dto.eventType ?? EventType.Other,
          entryType,
          ...dates,
          maxParticipants:
            entryType === EntryType.Free ? null : (dto.maxParticipants ?? null),
          registrationRequired: entryType !== EntryType.Free,
          featuredImageMediaId: dto.featuredImageMediaId ?? null,
          status: initialStatus(entryType),
          publishedAt: new Date(),
          createdBy: actor.id,
          updatedBy: actor.id,
        },
        { transaction },
      );
      await this.replacePlaces(
        event.id,
        this.placesOf(dto, { templeIds: [], location: null }),
        transaction,
      );
      if (price) await this.setPrice(event.id, price, transaction);
      await this.guestModel.bulkCreate(
        (dto.guests ?? []).map((guest, index) => ({
          eventId: event.id,
          name: guest.name,
          designation: guest.designation,
          guestType: guest.guestType ?? GuestType.SpecialInvitee,
          displayOrder: index,
        })),
        { transaction },
      );
      await this.addGallery(event.id, dto.galleryMediaIds ?? [], transaction);
      await this.audit.record(
        {
          action: 'event.created',
          entityType: ENTITY,
          entityId: event.id,
          changes: {
            kind,
            title: event.title,
            slug: event.slug,
            entryType,
            ...(price ? { price } : {}),
            startDateTime: dates.startDateTime?.toISOString() ?? null,
          },
          actor,
        },
        transaction,
      );
      return event.id;
    });
    return this.getAdmin(id);
  }

  async update(
    id: string,
    dto: UpdateEventDto,
    actor: AuthenticatedUser,
  ): Promise<Event> {
    await this.transactions.run(async (transaction) => {
      const event = await this.lock(id, transaction);
      this.assertEditable(event);
      const {
        templeIds,
        locationName,
        locationAddress,
        price: givenPrice,
        startDateTime,
        endDateTime,
        registrationEndDate,
        ...rest
      } = pickDefined(dto);
      const entryType = rest.entryType ?? event.entryType;
      const changes: Partial<Event> = {
        ...rest,
        ...(startDateTime === undefined
          ? {}
          : { startDateTime: toDate(startDateTime) }),
        ...(endDateTime === undefined
          ? {}
          : { endDateTime: toDate(endDateTime) }),
        ...(registrationEndDate === undefined
          ? {}
          : { registrationEndDate: toDate(registrationEndDate) }),
      };
      const merged = { ...event.get({ plain: true }), ...changes };
      this.assertContent(event.kind, entryType, {
        startDateTime: merged.startDateTime ?? null,
        endDateTime: merged.endDateTime ?? null,
        registrationStartDate: merged.registrationStartDate ?? null,
        registrationEndDate: merged.registrationEndDate ?? null,
        shortDescription: merged.shortDescription ?? null,
        description: merged.description ?? null,
      });

      if (entryType !== event.entryType) {
        if (await this.hasRegistrations(id, transaction))
          throw eventRuleViolation(
            'The entry type cannot change once there are registrations',
          );
        changes.registrationRequired = entryType !== EntryType.Free;
        changes.status = initialStatus(entryType);
        if (entryType === EntryType.Free) changes.maxParticipants = null;
        if (event.entryType === EntryType.Paid)
          await this.ticketModel.destroy({
            where: { eventId: id },
            transaction,
          });
      }
      if (
        changes.maxParticipants !== undefined &&
        changes.maxParticipants !== null &&
        changes.maxParticipants < event.reservedParticipants
      ) {
        throw eventRuleViolation(
          `maxParticipants cannot be below the ${event.reservedParticipants} seats already reserved`,
        );
      }
      if (changes.featuredImageMediaId) {
        await this.media.assertUsable(
          changes.featuredImageMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
      }

      const diff: Record<string, unknown> = diffFields(
        event.get({ plain: true }),
        changes,
      );
      const tickets = await this.activeTickets(id, transaction);
      const price = this.priceFor(
        entryType,
        givenPrice,
        tickets[0]?.price ?? null,
      );
      if (price && givenPrice !== undefined) {
        if (tickets.length > 1)
          throw eventRuleViolation(
            'This event has several ticket types from an earlier version; its price cannot be changed here',
          );
        if (tickets[0]?.price !== price) {
          await this.setPrice(id, price, transaction);
          diff.price = { from: tickets[0]?.price ?? null, to: price };
        }
      }
      if (
        templeIds !== undefined ||
        locationName !== undefined ||
        locationAddress !== undefined
      ) {
        const before = await this.currentPlaces(id, transaction);
        const after = this.placesOf(dto, before);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          await this.replacePlaces(id, after, transaction);
          diff.places = { from: before, to: after };
        }
      }
      if (Object.keys(diff).length === 0) return;
      event.set({ ...changes, updatedBy: actor.id });
      await event.save({ transaction });
      await this.audit.record(
        {
          action: 'event.updated',
          entityType: ENTITY,
          entityId: id,
          changes: diff,
          actor,
        },
        transaction,
      );
    });
    return this.getAdmin(id);
  }

  /** Open or close registration, or mark an event that is over as completed. */
  async changeStatus(
    id: string,
    action: Exclude<EventAction, 'cancel'>,
    actor: AuthenticatedUser,
  ): Promise<Event> {
    await this.transactions.run(async (transaction) => {
      const event = await this.lock(id, transaction);
      this.assertIsEvent(event);
      const from = event.status;
      const to = assertEventTransition(from, action);
      const over = new Date() >= eventEnd(event);
      let released = 0;

      if (action === 'openRegistration') {
        if (event.entryType === EntryType.Free)
          throw eventRuleViolation('A free event takes no registrations');
        if (over) throw eventRuleViolation('The event has already ended');
      }
      if (action === 'complete') {
        if (!over)
          throw eventRuleViolation(
            'An event can be completed only after it has ended',
          );
        released = await this.capacity.cancelActiveRegistrations(
          id,
          [RegistrationStatus.Pending, RegistrationStatus.Waitlisted],
          'The event has ended',
          transaction,
        );
      }

      event.status = to;
      event.updatedBy = actor.id;
      await event.save({ transaction });
      await this.audit.record(
        {
          action: `event.${action.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`,
          entityType: ENTITY,
          entityId: id,
          changes: { status: { from, to } },
          metadata: released > 0 ? { registrationsCancelled: released } : null,
          actor,
        },
        transaction,
      );
    });
    return this.getAdmin(id);
  }

  /**
   * Cancels the event and every active registration. Refunds of paid
   * registrations are outside this system: the audit entry records how many
   * paid registrations were cancelled so staff can follow up.
   */
  async cancel(
    id: string,
    reason: string,
    actor: AuthenticatedUser,
  ): Promise<Event> {
    await this.transactions.run(async (transaction) => {
      const event = await this.lock(id, transaction);
      this.assertIsEvent(event);
      const from = event.status;
      assertEventTransition(from, 'cancel');
      const paidConfirmed = await this.registrationModel.count({
        where: {
          eventId: id,
          registrationStatus: RegistrationStatus.Confirmed,
          paymentStatus: RegistrationPaymentStatus.Paid,
        },
        transaction,
      });
      const cancelled = await this.capacity.cancelActiveRegistrations(
        id,
        [
          RegistrationStatus.Pending,
          RegistrationStatus.Confirmed,
          RegistrationStatus.Waitlisted,
        ],
        `Event cancelled: ${reason}`.slice(0, 500),
        transaction,
      );
      event.status = EventStatus.Cancelled;
      event.cancelledAt = new Date();
      event.cancellationReason = reason;
      event.updatedBy = actor.id;
      await event.save({ transaction });
      await this.audit.record(
        {
          action: 'event.cancelled',
          entityType: ENTITY,
          entityId: id,
          changes: { status: { from, to: EventStatus.Cancelled } },
          metadata: {
            reason,
            registrationsCancelled: cancelled,
            paidRegistrationsToRefund: paidConfirmed,
          },
          actor,
        },
        transaction,
      );
    });
    return this.getAdmin(id);
  }

  /** Deletes an event or announcement nobody registered for. */
  async delete(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const event = await this.lock(id, transaction);
      if (await this.hasRegistrations(id, transaction)) {
        throw new ResourceConflictException(
          'The event has registrations: cancel it instead, which keeps them and their payments',
          ErrorCode.ResourceInUse,
        );
      }
      await event.destroy({ transaction });
      await this.audit.record(
        {
          action: 'event.deleted',
          entityType: ENTITY,
          entityId: id,
          changes: { title: event.title, slug: event.slug, kind: event.kind },
          actor,
        },
        transaction,
      );
    });
  }

  // --- public website ----------------------------------------------------------------

  async listPublic(
    query: PublicListEventsQueryDto,
  ): Promise<PaginatedResult<Event>> {
    const where: WhereOptions<Event> = {
      status: { [Op.in]: [...PUBLIC_EVENT_STATUSES] },
      publishedAt: { [Op.ne]: null },
    };
    if (query.eventType) where.eventType = query.eventType;
    if (query.entryType) {
      where.entryType = query.entryType;
      where.kind = EventKind.Event;
    }
    if (query.templeSlug) {
      const eventIds = await this.eventIdsAtPublishedTemple(query.templeSlug);
      if (eventIds.length === 0)
        return PaginatedResult.of([], 0, query.page, query.limit);
      where.id = { [Op.in]: eventIds };
    }
    const soonestFirst =
      query.when === EventTiming.Upcoming || query.when === EventTiming.Ongoing;
    return this.findPage(
      andWhere<Event>(where, this.timingWhere(query.when)),
      query,
      [[this.dateExpression(), soonestFirst ? 'ASC' : 'DESC']],
      ['title', 'shortDescription'],
    );
  }

  async getPublicBySlug(slug: string): Promise<Event> {
    const event = await this.eventModel.findOne({
      where: {
        slug,
        status: { [Op.in]: [...PUBLIC_EVENT_STATUSES] },
        publishedAt: { [Op.ne]: null },
      },
      include: DETAIL_INCLUDE,
    });
    if (!event) throw this.notFound();
    return event;
  }

  // --- helpers ------------------------------------------------------------------------

  private async findPage(
    where: WhereOptions<Event>,
    query: { search?: string; offset: number; limit: number; page: number },
    order: OrderItem[],
    searchIn: Array<'title' | 'slug' | 'shortDescription'> = ['title', 'slug'],
  ): Promise<PaginatedResult<Event>> {
    const { rows, count } = await this.eventModel.findAndCountAll({
      where: andWhere<Event>(where, searchWhere<Event>(searchIn, query.search)),
      include: SUMMARY_INCLUDE,
      offset: query.offset,
      limit: query.limit,
      order: [...order, ['id', 'ASC']],
      distinct: true,
    });
    return PaginatedResult.of(rows, count, query.page, query.limit);
  }

  /** When it happens; an announcement without a date counts by its publication. */
  private dateExpression(): Literal {
    return literal(
      'COALESCE("Event"."start_date_time", "Event"."published_at")',
    );
  }

  /** An event without an end lasts until the end of its first day. */
  private endExpression(): string {
    const tz = this.eventModel.sequelize!.escape(this.organisation.timezone);
    return `COALESCE("Event"."end_date_time",
      (date_trunc('day', "Event"."start_date_time" AT TIME ZONE ${tz}) + interval '1 day') AT TIME ZONE ${tz})`;
  }

  private timingWhere(timing: EventTiming): WhereOptions<Event> | undefined {
    const start = '"Event"."start_date_time"';
    const completed = `"Event"."status" = 'COMPLETED'`;
    const sql: Record<EventTiming, string | null> = {
      [EventTiming.All]: null,
      [EventTiming.Announcements]: `"Event"."kind" = 'ANNOUNCEMENT'`,
      [EventTiming.Upcoming]: `"Event"."kind" = 'EVENT' AND ${start} > now()`,
      [EventTiming.Ongoing]: `"Event"."kind" = 'EVENT' AND ${start} <= now() AND ${this.endExpression()} > now() AND NOT ${completed}`,
      [EventTiming.Past]: `"Event"."kind" = 'EVENT' AND (${completed} OR ${this.endExpression()} <= now())`,
    };
    const condition = sql[timing];
    return condition
      ? ({ [Op.and]: [literal(`(${condition})`)] } as WhereOptions<Event>)
      : undefined;
  }

  private async eventIdsAtPublishedTemple(
    templeSlug: string,
  ): Promise<string[]> {
    const temple = await this.templeModel.findOne({
      where: {
        slug: templeSlug,
        publicationStatus: PublicationStatus.Published,
      },
      attributes: ['id'],
    });
    if (!temple) return [];
    const venues = await this.venueModel.findAll({
      where: { templeId: temple.id },
      attributes: ['eventId'],
    });
    return [...new Set(venues.map((venue) => venue.eventId))];
  }

  /** What every public record must have, so that nothing unfinished is published. */
  private assertContent(
    kind: EventKind,
    entryType: EntryType,
    values: Parameters<typeof assertEventDates>[0] & {
      shortDescription: string | null;
      description: string | null;
    },
  ): void {
    if (kind === EventKind.Event && !values.startDateTime)
      throw eventRuleViolation('An event needs a start date and time');
    if (kind === EventKind.Announcement) {
      if (entryType !== EntryType.Free)
        throw eventRuleViolation('An announcement takes no registrations');
      if (!values.shortDescription && !values.description)
        throw eventRuleViolation(
          'An announcement needs a short description or a full text',
        );
    }
    assertEventDates(values);
  }

  /** The price of a paid event: the given one, else the current one; none otherwise. */
  private priceFor(
    entryType: EntryType,
    given: string | null | undefined,
    current: string | null,
  ): string | null {
    if (entryType !== EntryType.Paid) {
      if (given)
        throw eventRuleViolation(
          'Only a PAID event has a price',
          ErrorCode.TicketTypeNotAllowed,
        );
      return null;
    }
    const price = given ?? current;
    if (!price)
      throw eventRuleViolation(
        'A paid event needs a price',
        ErrorCode.TicketTypeRequired,
      );
    return normalizeMoney(price);
  }

  private activeTickets(
    eventId: string,
    transaction: Transaction,
  ): Promise<EventTicketType[]> {
    return this.ticketModel.findAll({
      where: { eventId, status: TicketTypeStatus.Active },
      order: [['displayOrder', 'ASC']],
      transaction,
    });
  }

  /** New registrations pay the new price; existing ones keep the amount they were quoted. */
  private async setPrice(
    eventId: string,
    price: string,
    transaction: Transaction,
  ): Promise<void> {
    const [ticket] = await this.activeTickets(eventId, transaction);
    if (ticket) {
      await ticket.update({ price }, { transaction });
      return;
    }
    await this.ticketModel.create(
      {
        eventId,
        name: TICKET_NAME,
        price,
        currency: this.organisation.currency,
        status: TicketTypeStatus.Active,
      },
      { transaction },
    );
  }

  private placesOf(
    dto: Pick<UpdateEventDto, 'templeIds' | 'locationName' | 'locationAddress'>,
    current: Places,
  ): Places {
    const name =
      dto.locationName === undefined
        ? (current.location?.name ?? null)
        : dto.locationName || null;
    const address =
      dto.locationAddress === undefined
        ? (current.location?.address ?? null)
        : dto.locationAddress || null;
    if (address && !name && dto.locationName === undefined)
      throw eventRuleViolation('An address needs the name of the place');
    return {
      templeIds: dto.templeIds
        ? [...new Set(dto.templeIds)]
        : current.templeIds,
      location: name ? { name, address } : null,
    };
  }

  private async currentPlaces(
    eventId: string,
    transaction: Transaction,
  ): Promise<Places> {
    const venues = await this.venueModel.findAll({
      where: { eventId },
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
      ],
      transaction,
    });
    const custom = venues.find((v) => v.venueType === VenueType.Custom);
    return {
      templeIds: venues
        .filter((v) => v.venueType === VenueType.Temple)
        .map((v) => v.templeId!),
      location: custom
        ? { name: custom.venueName!, address: custom.address ?? null }
        : null,
    };
  }

  private async replacePlaces(
    eventId: string,
    places: Places,
    transaction: Transaction,
  ): Promise<void> {
    for (const templeId of places.templeIds)
      await this.temples.assertExists(templeId, transaction);
    await this.venueModel.destroy({ where: { eventId }, transaction });
    await this.venueModel.bulkCreate(
      [
        ...places.templeIds.map((templeId, index) => ({
          eventId,
          venueType: VenueType.Temple,
          templeId,
          displayOrder: index,
        })),
        ...(places.location
          ? [
              {
                eventId,
                venueType: VenueType.Custom,
                venueName: places.location.name,
                address: places.location.address,
                displayOrder: places.templeIds.length,
              },
            ]
          : []),
      ],
      { transaction },
    );
  }

  private async addGallery(
    eventId: string,
    mediaIds: string[],
    transaction: Transaction,
  ): Promise<void> {
    for (const [displayOrder, mediaId] of mediaIds.entries()) {
      await this.media.assertUsable(
        mediaId,
        PUBLIC_IMAGE_OR_VIDEO,
        transaction,
      );
      const file = await this.media.getById(mediaId, transaction);
      await this.eventMediaModel.create(
        {
          eventId,
          mediaId,
          mediaType: galleryTypeOf(file.kind),
          displayOrder,
        },
        { transaction },
      );
    }
  }

  private async hasRegistrations(
    eventId: string,
    transaction: Transaction,
  ): Promise<boolean> {
    return (
      (await this.registrationModel.count({
        where: { eventId },
        transaction,
      })) > 0
    );
  }

  private assertIsEvent(event: Event): void {
    if (event.kind !== EventKind.Event)
      throw eventRuleViolation(
        'An announcement has no registration to manage and is not cancelled; edit or delete it',
      );
  }

  assertEditable(event: Event): void {
    if (CLOSED_STATUSES.includes(event.status)) {
      throw new ResourceConflictException(
        `A ${event.status} event can no longer be changed`,
        ErrorCode.RecordImmutable,
      );
    }
  }

  async lock(id: string, transaction: Transaction): Promise<Event> {
    const event = await this.eventModel.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!event) throw this.notFound();
    return event;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Event not found');
  }
}
