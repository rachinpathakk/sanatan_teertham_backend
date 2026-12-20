'use strict';

const {
  uuidPrimaryKey,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
  forbidRowChanges,
  SLUG_CHECK,
  CURRENCY_CHECK,
} = require('../utils/migration.helpers');

const EVENT_TYPES = [
  'RELIGIOUS_GATHERING',
  'FESTIVAL',
  'BHAJAN',
  'SPIRITUAL_DISCOURSE',
  'CULTURAL_PROGRAMME',
  'RELIGIOUS_EDUCATION',
  'TEMPLE_CELEBRATION',
  'OTHER',
];
const ENTRY_TYPES = [
  'FREE_ENTRY',
  'REGISTRATION_REQUIRED',
  'PAID_REGISTRATION',
];
const EVENT_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'COMPLETED',
  'CANCELLED',
];
const VENUE_TYPES = ['TEMPLE', 'CUSTOM'];
const TICKET_STATUSES = ['ACTIVE', 'INACTIVE'];
const REGISTRATION_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CANCELLED',
  'WAITLISTED',
];
const REGISTRATION_PAYMENT_STATUSES = [
  'NOT_REQUIRED',
  'PENDING',
  'PAID',
  'FAILED',
];
const GATEWAYS = ['RAZORPAY'];
const TRANSACTION_STATUSES = [
  'CREATED',
  'AUTHORIZED',
  'SUCCESS',
  'FAILED',
  'REQUIRES_REVIEW',
];
const GUEST_TYPES = [
  'MAIN_GUEST',
  'CHIEF_GUEST',
  'SPEAKER',
  'SPIRITUAL_LEADER',
  'SPECIAL_INVITEE',
];
const MEDIA_TYPES = ['BANNER', 'PHOTO', 'GALLERY', 'PROMOTIONAL', 'DOCUMENT'];

const coordinates = (Sequelize) => ({
  latitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
  longitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
});

/**
 * Events (date-specific programmes; recurring temple activities live in
 * temple_schedules), with venues at temples and/or custom addresses, guests,
 * media, ticket types and registrations.
 *
 * Capacity is enforced atomically with counters guarded by CHECK constraints:
 *   events.reserved_participants <= max_participants
 *   event_ticket_types.reserved_count <= capacity
 * Seats are reserved with a single conditional UPDATE, so concurrent
 * registrations can never overbook, even across several API instances.
 *
 * Event payments are kept apart from general donations and are never counted
 * as donations.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'events',
        {
          id: uuidPrimaryKey(Sequelize),
          title: { type: Sequelize.STRING(200), allowNull: false },
          slug: { type: Sequelize.STRING(200), allowNull: false },
          short_description: { type: Sequelize.STRING(500), allowNull: true },
          description: { type: Sequelize.TEXT, allowNull: true },
          event_type: { type: Sequelize.STRING(30), allowNull: false },
          entry_type: { type: Sequelize.STRING(30), allowNull: false },
          start_date_time: { type: Sequelize.DATE, allowNull: false },
          end_date_time: { type: Sequelize.DATE, allowNull: false },
          registration_start_date: { type: Sequelize.DATE, allowNull: true },
          registration_end_date: { type: Sequelize.DATE, allowNull: true },
          // NULL = no overall limit.
          max_participants: { type: Sequelize.INTEGER, allowNull: true },
          // Seats held by PENDING and CONFIRMED registrations.
          reserved_participants: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          registration_required: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          status: {
            type: Sequelize.STRING(30),
            allowNull: false,
            defaultValue: 'DRAFT',
          },
          featured_image_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
          }),
          published_at: { type: Sequelize.DATE, allowNull: true },
          cancelled_at: { type: Sequelize.DATE, allowNull: true },
          cancellation_reason: { type: Sequelize.TEXT, allowNull: true },
          created_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          updated_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(queryInterface, 'events', ['slug'], transaction, {
        unique: true,
      });
      await addCheck(
        queryInterface,
        'events',
        'events_slug_format_check',
        SLUG_CHECK(),
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'events',
        'event_type',
        EVENT_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'events',
        'entry_type',
        ENTRY_TYPES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'events',
        'status',
        EVENT_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'events',
        'events_dates_check',
        'end_date_time > start_date_time',
        transaction,
      );
      await addCheck(
        queryInterface,
        'events',
        'events_registration_window_check',
        '(registration_end_date IS NULL OR registration_start_date IS NULL OR registration_end_date > registration_start_date) AND (registration_end_date IS NULL OR registration_end_date <= end_date_time)',
        transaction,
      );
      await addCheck(
        queryInterface,
        'events',
        'events_capacity_check',
        'reserved_participants >= 0 AND (max_participants IS NULL OR (max_participants > 0 AND reserved_participants <= max_participants))',
        transaction,
      );
      // FREE_ENTRY may make registration optional; the other entry types need it.
      await addCheck(
        queryInterface,
        'events',
        'events_entry_registration_check',
        "entry_type = 'FREE_ENTRY' OR registration_required",
        transaction,
      );
      await addCheck(
        queryInterface,
        'events',
        'events_published_at_check',
        "status NOT IN ('PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'COMPLETED') OR published_at IS NOT NULL",
        transaction,
      );
      await addIndex(
        queryInterface,
        'events',
        ['status', 'start_date_time'],
        transaction,
      );

      await queryInterface.createTable(
        'event_venues',
        {
          id: uuidPrimaryKey(Sequelize),
          event_id: foreignKey(Sequelize, 'events', { onDelete: 'CASCADE' }),
          venue_type: { type: Sequelize.STRING(10), allowNull: false },
          temple_id: foreignKey(Sequelize, 'temples', { allowNull: true }),
          venue_name: { type: Sequelize.STRING(200), allowNull: true },
          address: { type: Sequelize.STRING(500), allowNull: true },
          city: { type: Sequelize.STRING(100), allowNull: true },
          district: { type: Sequelize.STRING(100), allowNull: true },
          state: { type: Sequelize.STRING(100), allowNull: true },
          country: { type: Sequelize.STRING(100), allowNull: true },
          postal_code: { type: Sequelize.STRING(20), allowNull: true },
          ...coordinates(Sequelize),
          // Optional per-venue timings when they differ from the event's.
          start_date_time: { type: Sequelize.DATE, allowNull: true },
          end_date_time: { type: Sequelize.DATE, allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'event_venues',
        'venue_type',
        VENUE_TYPES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_venues',
        'event_venues_type_fields_check',
        "(venue_type = 'TEMPLE' AND temple_id IS NOT NULL) OR (venue_type = 'CUSTOM' AND temple_id IS NULL AND venue_name IS NOT NULL AND address IS NOT NULL AND city IS NOT NULL AND state IS NOT NULL AND country IS NOT NULL)",
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_venues',
        'event_venues_coordinates_check',
        '(latitude IS NULL) = (longitude IS NULL) AND (latitude IS NULL OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))',
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_venues',
        'event_venues_dates_check',
        'end_date_time IS NULL OR start_date_time IS NULL OR end_date_time > start_date_time',
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_venues',
        ['event_id', 'display_order'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_venues',
        ['temple_id'],
        transaction,
      );

      await queryInterface.createTable(
        'event_ticket_types',
        {
          id: uuidPrimaryKey(Sequelize),
          event_id: foreignKey(Sequelize, 'events', { onDelete: 'CASCADE' }),
          name: { type: Sequelize.STRING(100), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: true },
          price: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
          currency: { type: Sequelize.STRING(3), allowNull: false },
          // Seats for this ticket type; NULL = limited only by the event.
          capacity: { type: Sequelize.INTEGER, allowNull: true },
          // Seats held by PENDING and CONFIRMED registrations of this type.
          reserved_count: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          sale_start_date: { type: Sequelize.DATE, allowNull: true },
          sale_end_date: { type: Sequelize.DATE, allowNull: true },
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'ACTIVE',
          },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'event_ticket_types',
        'status',
        TICKET_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_ticket_types',
        'event_ticket_types_price_check',
        'price > 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_ticket_types',
        'event_ticket_types_currency_check',
        CURRENCY_CHECK(),
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_ticket_types',
        'event_ticket_types_capacity_check',
        'reserved_count >= 0 AND (capacity IS NULL OR (capacity > 0 AND reserved_count <= capacity))',
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_ticket_types',
        'event_ticket_types_sale_window_check',
        'sale_end_date IS NULL OR sale_start_date IS NULL OR sale_end_date > sale_start_date',
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_ticket_types',
        ['event_id', 'name'],
        transaction,
        { unique: true },
      );

      await queryInterface.createTable(
        'event_registrations',
        {
          id: uuidPrimaryKey(Sequelize),
          registration_number: { type: Sequelize.STRING(32), allowNull: false },
          event_id: foreignKey(Sequelize, 'events'),
          ticket_type_id: foreignKey(Sequelize, 'event_ticket_types', {
            allowNull: true,
          }),
          participant_name: { type: Sequelize.STRING(200), allowNull: false },
          email: { type: Sequelize.STRING(254), allowNull: false },
          phone: { type: Sequelize.STRING(32), allowNull: true },
          number_of_participants: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 1,
          },
          registration_status: { type: Sequelize.STRING(12), allowNull: false },
          payment_status: { type: Sequelize.STRING(12), allowNull: false },
          // Price snapshot x participants, for paid registrations only.
          amount_due: { type: Sequelize.DECIMAL(14, 2), allowNull: true },
          currency: { type: Sequelize.STRING(3), allowNull: true },
          // Seats of a PENDING paid registration are released after this time.
          hold_expires_at: { type: Sequelize.DATE, allowNull: true },
          confirmed_at: { type: Sequelize.DATE, allowNull: true },
          cancelled_at: { type: Sequelize.DATE, allowNull: true },
          cancellation_reason: { type: Sequelize.STRING(500), allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'event_registrations',
        ['registration_number'],
        transaction,
        { unique: true },
      );
      await addEnumCheck(
        queryInterface,
        'event_registrations',
        'registration_status',
        REGISTRATION_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'event_registrations',
        'payment_status',
        REGISTRATION_PAYMENT_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_registrations',
        'event_registrations_participants_check',
        'number_of_participants >= 1',
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_registrations',
        'event_registrations_email_lowercase_check',
        'email = lower(email)',
        transaction,
      );
      // A paid registration is confirmed only once it is paid.
      await addCheck(
        queryInterface,
        'event_registrations',
        'event_registrations_confirmed_paid_check',
        "registration_status <> 'CONFIRMED' OR payment_status IN ('NOT_REQUIRED', 'PAID')",
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_registrations',
        'event_registrations_payment_fields_check',
        "(ticket_type_id IS NULL) = (amount_due IS NULL) AND (amount_due IS NULL) = (payment_status = 'NOT_REQUIRED') AND (amount_due IS NULL OR (amount_due > 0 AND currency IS NOT NULL))",
        transaction,
      );
      // One active registration per email and event.
      await addIndex(
        queryInterface,
        'event_registrations',
        ['event_id', 'email'],
        transaction,
        {
          unique: true,
          where: {
            registration_status: ['PENDING', 'CONFIRMED', 'WAITLISTED'],
          },
          name: 'event_registrations_active_email_unique',
        },
      );
      await addIndex(
        queryInterface,
        'event_registrations',
        ['event_id', 'registration_status', 'created_at'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_registrations',
        ['registration_status', 'hold_expires_at'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_registrations',
        ['ticket_type_id'],
        transaction,
      );

      await queryInterface.createTable(
        'event_payment_transactions',
        {
          id: uuidPrimaryKey(Sequelize),
          event_registration_id: foreignKey(Sequelize, 'event_registrations'),
          gateway: { type: Sequelize.STRING(20), allowNull: false },
          gateway_order_id: { type: Sequelize.STRING(100), allowNull: false },
          gateway_payment_id: { type: Sequelize.STRING(100), allowNull: true },
          amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
          currency: { type: Sequelize.STRING(3), allowNull: false },
          status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'CREATED',
          },
          failure_reason: { type: Sequelize.STRING(500), allowNull: true },
          verified_at: { type: Sequelize.DATE, allowNull: true },
          gateway_metadata: { type: Sequelize.JSONB, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'event_payment_transactions',
        'gateway',
        GATEWAYS,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'event_payment_transactions',
        'status',
        TRANSACTION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_payment_transactions',
        'event_payment_transactions_amount_check',
        'amount > 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'event_payment_transactions',
        'event_payment_transactions_verified_check',
        "status <> 'SUCCESS' OR verified_at IS NOT NULL",
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_payment_transactions',
        ['gateway', 'gateway_payment_id'],
        transaction,
        {
          unique: true,
          where: { gateway_payment_id: { [Sequelize.Op.not]: null } },
          name: 'event_payment_transactions_gateway_payment_unique',
        },
      );
      await addIndex(
        queryInterface,
        'event_payment_transactions',
        ['event_registration_id'],
        transaction,
        {
          unique: true,
          where: { status: 'SUCCESS' },
          name: 'event_payment_transactions_one_success_unique',
        },
      );
      await addIndex(
        queryInterface,
        'event_payment_transactions',
        ['gateway', 'gateway_order_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_payment_transactions',
        ['status', 'verified_at'],
        transaction,
      );
      await forbidRowChanges(
        queryInterface,
        'event_payment_transactions',
        ['DELETE'],
        transaction,
      );

      await queryInterface.createTable(
        'event_guests',
        {
          id: uuidPrimaryKey(Sequelize),
          event_id: foreignKey(Sequelize, 'events', { onDelete: 'CASCADE' }),
          name: { type: Sequelize.STRING(200), allowNull: false },
          designation: { type: Sequelize.STRING(200), allowNull: false },
          organisation: { type: Sequelize.STRING(200), allowNull: true },
          short_bio: { type: Sequelize.TEXT, allowNull: true },
          photo_media_id: foreignKey(Sequelize, 'media', { allowNull: true }),
          guest_type: { type: Sequelize.STRING(20), allowNull: false },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'event_guests',
        'guest_type',
        GUEST_TYPES,
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_guests',
        ['event_id', 'display_order'],
        transaction,
      );

      await queryInterface.createTable(
        'event_media',
        {
          id: uuidPrimaryKey(Sequelize),
          event_id: foreignKey(Sequelize, 'events', { onDelete: 'CASCADE' }),
          media_id: foreignKey(Sequelize, 'media'),
          media_type: { type: Sequelize.STRING(15), allowNull: false },
          caption: { type: Sequelize.STRING(300), allowNull: true },
          display_order: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'event_media',
        'media_type',
        MEDIA_TYPES,
        transaction,
      );
      await addIndex(
        queryInterface,
        'event_media',
        ['event_id', 'media_id'],
        transaction,
        { unique: true },
      );
      await addIndex(queryInterface, 'event_media', ['media_id'], transaction);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('event_media', { transaction });
      await queryInterface.dropTable('event_guests', { transaction });
      await queryInterface.dropTable('event_payment_transactions', {
        transaction,
      });
      await queryInterface.dropTable('event_registrations', { transaction });
      await queryInterface.dropTable('event_ticket_types', { transaction });
      await queryInterface.dropTable('event_venues', { transaction });
      await queryInterface.dropTable('events', { transaction });
    });
  },
};
