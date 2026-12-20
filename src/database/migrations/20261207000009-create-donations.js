'use strict';

const {
  uuidPrimaryKey,
  createdAt,
  timestamps,
  foreignKey,
  addCheck,
  addEnumCheck,
  addIndex,
  forbidRowChanges,
  CURRENCY_CHECK,
} = require('../utils/migration.helpers');

const DONATION_STATUSES = ['PENDING', 'SUCCESS', 'FAILED'];
const PAYMENT_METHODS = ['ONLINE', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CASH'];
const PURPOSES = [
  'GENERAL',
  'TEMPLE_DEVELOPMENT',
  'RELIGIOUS_EDUCATION',
  'FESTIVALS',
  'ANNADAAN',
  'GAUSHALA',
  'OTHER',
];
const GATEWAYS = ['RAZORPAY', 'OFFLINE'];
const TRANSACTION_STATUSES = [
  'CREATED',
  'AUTHORIZED',
  'SUCCESS',
  'FAILED',
  'REQUIRES_REVIEW',
];
const RECEIPT_STATUSES = ['ISSUED', 'CANCELLED'];
const WEBHOOK_STATUSES = ['PROCESSED', 'IGNORED'];

/**
 * General donations into ONE common collection pool. There is deliberately no
 * link from donations to temples, projects or expenses (no fund allocation),
 * and no refund table at this stage.
 *
 * Integrity rules enforced by PostgreSQL itself:
 *   - a donation is SUCCESS exactly when it has a received_at time;
 *   - at most one SUCCESS payment transaction per donation, and a gateway
 *     payment id is recorded at most once (duplicate webhooks cannot double
 *     count);
 *   - a receipt can only be inserted for a SUCCESS donation, at most one each;
 *   - donations, payment transactions and receipts can never be deleted.
 * payment_webhook_events de-duplicates gateway webhook deliveries (shared with
 * event payments).
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'payment_webhook_events',
        {
          id: uuidPrimaryKey(Sequelize),
          gateway: { type: Sequelize.STRING(20), allowNull: false },
          event_id: { type: Sequelize.STRING(200), allowNull: false },
          event_type: { type: Sequelize.STRING(100), allowNull: false },
          status: { type: Sequelize.STRING(10), allowNull: false },
          outcome: { type: Sequelize.STRING(100), allowNull: true },
          ...createdAt(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'payment_webhook_events',
        ['gateway', 'event_id'],
        transaction,
        { unique: true },
      );
      await addEnumCheck(
        queryInterface,
        'payment_webhook_events',
        'status',
        WEBHOOK_STATUSES,
        transaction,
      );

      await queryInterface.createTable(
        'donors',
        {
          id: uuidPrimaryKey(Sequelize),
          full_name: { type: Sequelize.STRING(200), allowNull: false },
          email: { type: Sequelize.STRING(254), allowNull: true },
          phone: { type: Sequelize.STRING(32), allowNull: true },
          address: { type: Sequelize.TEXT, allowNull: true },
          // The donor does not want their name displayed publicly.
          is_anonymous: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addCheck(
        queryInterface,
        'donors',
        'donors_email_lowercase_check',
        'email = lower(email)',
        transaction,
      );
      await addIndex(queryInterface, 'donors', ['email'], transaction);

      await queryInterface.createTable(
        'donations',
        {
          id: uuidPrimaryKey(Sequelize),
          donation_number: { type: Sequelize.STRING(32), allowNull: false },
          // NULL: fully anonymous donation (no donor details at all).
          donor_id: foreignKey(Sequelize, 'donors', { allowNull: true }),
          amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
          currency: { type: Sequelize.STRING(3), allowNull: false },
          donation_date: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('now'),
          },
          // When the money was verified as received. Reporting periods use this.
          received_at: { type: Sequelize.DATE, allowNull: true },
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'PENDING',
          },
          payment_method: { type: Sequelize.STRING(20), allowNull: false },
          // Reporting only. Never an allocation of the money.
          purpose: {
            type: Sequelize.STRING(30),
            allowNull: false,
            defaultValue: 'GENERAL',
          },
          notes: { type: Sequelize.TEXT, allowNull: true },
          // Staff member who recorded an offline donation.
          recorded_by: foreignKey(Sequelize, 'users', {
            allowNull: true,
            onDelete: 'SET NULL',
          }),
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'donations',
        ['donation_number'],
        transaction,
        { unique: true },
      );
      await addEnumCheck(
        queryInterface,
        'donations',
        'status',
        DONATION_STATUSES,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'donations',
        'payment_method',
        PAYMENT_METHODS,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'donations',
        'purpose',
        PURPOSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'donations',
        'donations_amount_check',
        'amount > 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'donations',
        'donations_currency_check',
        CURRENCY_CHECK(),
        transaction,
      );
      await addCheck(
        queryInterface,
        'donations',
        'donations_received_at_check',
        "(status = 'SUCCESS') = (received_at IS NOT NULL)",
        transaction,
      );
      await addIndex(
        queryInterface,
        'donations',
        ['status', 'received_at'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'donations',
        ['donation_date'],
        transaction,
      );
      await addIndex(queryInterface, 'donations', ['donor_id'], transaction);
      await forbidRowChanges(
        queryInterface,
        'donations',
        ['DELETE'],
        transaction,
      );

      await queryInterface.createTable(
        'donation_payment_transactions',
        {
          id: uuidPrimaryKey(Sequelize),
          donation_id: foreignKey(Sequelize, 'donations'),
          gateway: { type: Sequelize.STRING(20), allowNull: false },
          gateway_order_id: { type: Sequelize.STRING(100), allowNull: true },
          gateway_payment_id: { type: Sequelize.STRING(100), allowNull: true },
          // Bank / UPI / cheque reference.
          gateway_reference: { type: Sequelize.STRING(100), allowNull: true },
          amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
          currency: { type: Sequelize.STRING(3), allowNull: false },
          status: {
            type: Sequelize.STRING(20),
            allowNull: false,
            defaultValue: 'CREATED',
          },
          failure_reason: { type: Sequelize.STRING(500), allowNull: true },
          verified_at: { type: Sequelize.DATE, allowNull: true },
          // Safe, non-sensitive subset of the gateway's payment object (method,
          // bank, error code). Never card numbers or full payloads.
          gateway_metadata: { type: Sequelize.JSONB, allowNull: true },
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addEnumCheck(
        queryInterface,
        'donation_payment_transactions',
        'gateway',
        GATEWAYS,
        transaction,
      );
      await addEnumCheck(
        queryInterface,
        'donation_payment_transactions',
        'status',
        TRANSACTION_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'donation_payment_transactions',
        'donation_payment_transactions_amount_check',
        'amount > 0',
        transaction,
      );
      await addCheck(
        queryInterface,
        'donation_payment_transactions',
        'donation_payment_transactions_currency_check',
        CURRENCY_CHECK(),
        transaction,
      );
      await addCheck(
        queryInterface,
        'donation_payment_transactions',
        'donation_payment_transactions_verified_check',
        "status <> 'SUCCESS' OR verified_at IS NOT NULL",
        transaction,
      );
      await addIndex(
        queryInterface,
        'donation_payment_transactions',
        ['gateway', 'gateway_payment_id'],
        transaction,
        {
          unique: true,
          where: { gateway_payment_id: { [Sequelize.Op.not]: null } },
          name: 'donation_payment_transactions_gateway_payment_unique',
        },
      );
      await addIndex(
        queryInterface,
        'donation_payment_transactions',
        ['donation_id'],
        transaction,
        {
          unique: true,
          where: { status: 'SUCCESS' },
          name: 'donation_payment_transactions_one_success_unique',
        },
      );
      await addIndex(
        queryInterface,
        'donation_payment_transactions',
        ['gateway', 'gateway_order_id'],
        transaction,
      );
      await addIndex(
        queryInterface,
        'donation_payment_transactions',
        ['donation_id', 'created_at'],
        transaction,
      );
      await forbidRowChanges(
        queryInterface,
        'donation_payment_transactions',
        ['DELETE'],
        transaction,
      );

      await queryInterface.createTable(
        'receipts',
        {
          id: uuidPrimaryKey(Sequelize),
          receipt_number: { type: Sequelize.STRING(32), allowNull: false },
          donation_id: foreignKey(Sequelize, 'donations'),
          issue_date: { type: Sequelize.DATEONLY, allowNull: false },
          amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
          currency: { type: Sequelize.STRING(3), allowNull: false },
          // Name as printed on the receipt, captured at issue time.
          donor_name: { type: Sequelize.STRING(200), allowNull: false },
          status: {
            type: Sequelize.STRING(10),
            allowNull: false,
            defaultValue: 'ISSUED',
          },
          // Generated receipt document (PDF) in storage, when available.
          document_media_id: foreignKey(Sequelize, 'media', {
            allowNull: true,
          }),
          ...timestamps(Sequelize),
        },
        { transaction },
      );
      await addIndex(
        queryInterface,
        'receipts',
        ['receipt_number'],
        transaction,
        { unique: true },
      );
      await addIndex(queryInterface, 'receipts', ['donation_id'], transaction, {
        unique: true,
      });
      await addEnumCheck(
        queryInterface,
        'receipts',
        'status',
        RECEIPT_STATUSES,
        transaction,
      );
      await addCheck(
        queryInterface,
        'receipts',
        'receipts_amount_check',
        'amount > 0',
        transaction,
      );
      await addIndex(queryInterface, 'receipts', ['issue_date'], transaction);
      await forbidRowChanges(
        queryInterface,
        'receipts',
        ['DELETE'],
        transaction,
      );

      await queryInterface.sequelize.query(
        `CREATE OR REPLACE FUNCTION ensure_receipt_donation_succeeded() RETURNS trigger
         LANGUAGE plpgsql AS $$
         BEGIN
           IF NOT EXISTS (SELECT 1 FROM donations WHERE id = NEW.donation_id AND status = 'SUCCESS') THEN
             RAISE EXCEPTION 'A receipt can only be issued for a successful donation'
               USING ERRCODE = 'check_violation';
           END IF;
           RETURN NEW;
         END;
         $$`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `CREATE TRIGGER receipts_require_successful_donation
           BEFORE INSERT ON receipts
           FOR EACH ROW EXECUTE FUNCTION ensure_receipt_donation_succeeded()`,
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('receipts', { transaction });
      await queryInterface.sequelize.query(
        'DROP FUNCTION IF EXISTS ensure_receipt_donation_succeeded()',
        {
          transaction,
        },
      );
      await queryInterface.dropTable('donation_payment_transactions', {
        transaction,
      });
      await queryInterface.dropTable('donations', { transaction });
      await queryInterface.dropTable('donors', { transaction });
      await queryInterface.dropTable('payment_webhook_events', { transaction });
    });
  },
};
