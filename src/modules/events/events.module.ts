import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { PaymentsModule } from '../payments/payments.module';
import { Temple } from '../temples/models/temple.model';
import { TemplesModule } from '../temples/temples.module';
import { EventDetailsAdminController } from './controllers/event-details-admin.controller';
import {
  EventPaymentsAdminController,
  EventRegistrationsAdminController,
} from './controllers/event-registrations-admin.controller';
import { EventsAdminController } from './controllers/events-admin.controller';
import {
  EventRegistrationsPublicController,
  EventsPublicController,
} from './controllers/events-public.controller';
import { Event } from './models/event.model';
import { EventGuest } from './models/event-guest.model';
import { EventMedia } from './models/event-media.model';
import { EventPaymentTransaction } from './models/event-payment-transaction.model';
import { EventRegistration } from './models/event-registration.model';
import { EventTicketType } from './models/event-ticket-type.model';
import { EventVenue } from './models/event-venue.model';
import { EventCapacityService } from './services/event-capacity.service';
import { EventDetailsService } from './services/event-details.service';
import { EventPaymentsService } from './services/event-payments.service';
import { EventRegistrationsService } from './services/event-registrations.service';
import { EventsService } from './services/events.service';

/**
 * Events and announcements: places, price, guests, gallery, registrations with
 * concurrency-safe capacity, and event payments (kept apart from donations).
 */
@Module({
  imports: [
    SequelizeModule.forFeature([
      Event,
      EventVenue,
      EventTicketType,
      EventRegistration,
      EventPaymentTransaction,
      EventGuest,
      EventMedia,
      Temple,
    ]),
    TemplesModule,
    PaymentsModule,
  ],
  controllers: [
    EventsAdminController,
    EventDetailsAdminController,
    EventRegistrationsAdminController,
    EventPaymentsAdminController,
    EventsPublicController,
    EventRegistrationsPublicController,
  ],
  providers: [
    EventsService,
    EventDetailsService,
    EventCapacityService,
    EventRegistrationsService,
    EventPaymentsService,
  ],
})
export class EventsModule {}
