import { GuestType } from '../events.enums';
import { galleryTypeOf } from '../events.rules';
import { PUBLIC_IMAGE_OR_VIDEO } from '../../media/services/media.service';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  UniqueConstraintError,
  type Attributes,
  type ModelStatic,
  type Transaction,
  type WhereOptions,
} from 'sequelize';

import {
  ResourceConflictException,
  ResourceNotFoundException,
} from '../../../common/exceptions/app.exception';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { diffFields, pickDefined } from '../../../common/utils/object.util';
import { TransactionManager } from '../../../database/transaction.manager';
import { AuditService } from '../../audit/services/audit.service';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import { MediaService, PUBLIC_IMAGE } from '../../media/services/media.service';
import type {
  AddEventMediaDto,
  CreateEventGuestDto,
  UpdateEventGuestDto,
  UpdateEventMediaDto,
} from '../dto/event.dto';
import type { Event } from '../models/event.model';
import { EventGuest } from '../models/event-guest.model';
import { EventMedia } from '../models/event-media.model';
import { EventsService } from './events.service';

type EventChild = EventGuest | EventMedia;

const MEDIA_ATTRIBUTES = ['id', 'storageKey', 'kind', 'altText'];

/**
 * Guests and the gallery of an event or announcement (events.update). Not
 * editable once the event is COMPLETED or CANCELLED. Every change is audited
 * against the event.
 */
@Injectable()
export class EventDetailsService {
  constructor(
    @InjectModel(EventGuest) private readonly guestModel: typeof EventGuest,
    @InjectModel(EventMedia)
    private readonly eventMediaModel: typeof EventMedia,
    private readonly events: EventsService,
    private readonly media: MediaService,
    private readonly transactions: TransactionManager,
    private readonly audit: AuditService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  // --- guests --------------------------------------------------------------------------

  async listGuests(eventId: string): Promise<EventGuest[]> {
    await this.events.getAdmin(eventId);
    return this.guestModel.findAll({
      where: { eventId },
      include: [{ model: Media, as: 'photo', attributes: MEDIA_ATTRIBUTES }],
      order: [
        ['displayOrder', 'ASC'],
        ['name', 'ASC'],
      ],
    });
  }

  async addGuest(
    eventId: string,
    dto: CreateEventGuestDto,
    actor: AuthenticatedUser,
  ): Promise<EventGuest> {
    const id = await this.transactions.run(async (transaction) => {
      await this.lockEditableEvent(eventId, transaction);
      await this.media.assertUsable(
        dto.photoMediaId,
        PUBLIC_IMAGE,
        transaction,
      );
      const guest = await this.guestModel.create(
        {
          eventId,
          name: dto.name,
          designation: dto.designation,
          organisation: dto.organisation ?? null,
          shortBio: dto.shortBio ?? null,
          photoMediaId: dto.photoMediaId ?? null,
          guestType: dto.guestType ?? GuestType.SpecialInvitee,
          displayOrder: dto.displayOrder ?? 0,
        },
        { transaction },
      );
      await this.record(
        'event.guest_added',
        eventId,
        { guestId: guest.id, name: guest.name },
        actor,
        transaction,
      );
      return guest.id;
    });
    return this.getGuest(eventId, id);
  }

  async updateGuest(
    eventId: string,
    guestId: string,
    dto: UpdateEventGuestDto,
    actor: AuthenticatedUser,
  ): Promise<EventGuest> {
    await this.transactions.run(async (transaction) => {
      await this.lockEditableEvent(eventId, transaction);
      const guest = await this.lockChild(
        this.guestModel,
        eventId,
        guestId,
        transaction,
        'Guest',
      );
      const changes = pickDefined(dto);
      if (changes.photoMediaId)
        await this.media.assertUsable(
          changes.photoMediaId,
          PUBLIC_IMAGE,
          transaction,
        );
      const diff = diffFields(guest.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      guest.set(changes);
      await guest.save({ transaction });
      await this.record(
        'event.guest_updated',
        eventId,
        { guestId, changes: diff },
        actor,
        transaction,
      );
    });
    return this.getGuest(eventId, guestId);
  }

  async removeGuest(
    eventId: string,
    guestId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      await this.lockEditableEvent(eventId, transaction);
      const guest = await this.lockChild(
        this.guestModel,
        eventId,
        guestId,
        transaction,
        'Guest',
      );
      await guest.destroy({ transaction });
      await this.record(
        'event.guest_removed',
        eventId,
        { guestId, name: guest.name },
        actor,
        transaction,
      );
    });
  }

  // --- media ---------------------------------------------------------------------------

  async listMedia(eventId: string): Promise<EventMedia[]> {
    await this.events.getAdmin(eventId);
    return this.eventMediaModel.findAll({
      where: { eventId },
      include: [{ model: Media, as: 'media', attributes: MEDIA_ATTRIBUTES }],
      order: [
        ['displayOrder', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  async addMedia(
    eventId: string,
    dto: AddEventMediaDto,
    actor: AuthenticatedUser,
  ): Promise<EventMedia> {
    try {
      const id = await this.transactions.run(async (transaction) => {
        await this.lockEditableEvent(eventId, transaction);
        await this.media.assertUsable(
          dto.mediaId,
          PUBLIC_IMAGE_OR_VIDEO,
          transaction,
        );
        const file = await this.media.getById(dto.mediaId, transaction);
        const last = await this.eventMediaModel.max<number | null, EventMedia>(
          'displayOrder',
          { where: { eventId }, transaction },
        );
        const item = await this.eventMediaModel.create(
          {
            eventId,
            mediaId: dto.mediaId,
            mediaType: galleryTypeOf(file.kind),
            caption: dto.caption ?? null,
            displayOrder: dto.displayOrder ?? (last ?? 0) + 1,
          },
          { transaction },
        );
        await this.record(
          'event.media_added',
          eventId,
          { eventMediaId: item.id, mediaId: dto.mediaId },
          actor,
          transaction,
        );
        return item.id;
      });
      return await this.getMedia(eventId, id);
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw new ResourceConflictException(
          'This media item is already attached to the event',
        );
      }
      throw error;
    }
  }

  async updateMedia(
    eventId: string,
    itemId: string,
    dto: UpdateEventMediaDto,
    actor: AuthenticatedUser,
  ): Promise<EventMedia> {
    await this.transactions.run(async (transaction) => {
      await this.lockEditableEvent(eventId, transaction);
      const item = await this.lockChild(
        this.eventMediaModel,
        eventId,
        itemId,
        transaction,
        'Media item',
      );
      const changes = pickDefined(dto);
      const diff = diffFields(item.get({ plain: true }), changes);
      if (Object.keys(diff).length === 0) return;
      item.set(changes);
      await item.save({ transaction });
      await this.record(
        'event.media_updated',
        eventId,
        { eventMediaId: itemId, changes: diff },
        actor,
        transaction,
      );
    });
    return this.getMedia(eventId, itemId);
  }

  async removeMedia(
    eventId: string,
    itemId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      await this.lockEditableEvent(eventId, transaction);
      const item = await this.lockChild(
        this.eventMediaModel,
        eventId,
        itemId,
        transaction,
        'Media item',
      );
      await item.destroy({ transaction });
      await this.record(
        'event.media_removed',
        eventId,
        { eventMediaId: itemId, mediaId: item.mediaId },
        actor,
        transaction,
      );
    });
  }

  // --- helpers ---------------------------------------------------------------------------

  private async getGuest(eventId: string, id: string): Promise<EventGuest> {
    const guest = await this.guestModel.findOne({
      where: { id, eventId },
      include: [{ model: Media, as: 'photo', attributes: MEDIA_ATTRIBUTES }],
    });
    if (!guest) throw new ResourceNotFoundException('Guest not found');
    return guest;
  }

  private async getMedia(eventId: string, id: string): Promise<EventMedia> {
    const item = await this.eventMediaModel.findOne({
      where: { id, eventId },
      include: [{ model: Media, as: 'media', attributes: MEDIA_ATTRIBUTES }],
    });
    if (!item) throw new ResourceNotFoundException('Media item not found');
    return item;
  }

  private async lockEditableEvent(
    eventId: string,
    transaction: Transaction,
  ): Promise<Event> {
    const event = await this.events.lock(eventId, transaction);
    this.events.assertEditable(event);
    return event;
  }

  private async lockChild<M extends EventChild>(
    model: ModelStatic<M>,
    eventId: string,
    id: string,
    transaction: Transaction,
    label: string,
  ): Promise<M> {
    const where = { id, eventId } as WhereOptions<Attributes<M>>;
    const row = (await model.findOne({
      where,
      transaction,
      lock: transaction.LOCK.UPDATE,
    })) as M | null;
    if (!row) throw new ResourceNotFoundException(`${label} not found`);
    return row;
  }

  private record(
    action: string,
    eventId: string,
    metadata: Record<string, unknown>,
    actor: AuthenticatedUser,
    transaction: Transaction,
  ): Promise<void> {
    return this.audit.record(
      { action, entityType: 'Event', entityId: eventId, metadata, actor },
      transaction,
    );
  }
}
