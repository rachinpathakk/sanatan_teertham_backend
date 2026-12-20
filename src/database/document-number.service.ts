import { Inject, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes, type Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';

import { yearInTimeZone } from '../common/utils/date.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../config/organisation.config';

/** Prefixes of human-readable document numbers, e.g. DON-2026-000042. */
export enum DocumentNumberType {
  Donation = 'DON',
  Expense = 'EXP',
  EventRegistration = 'REG',
  Complaint = 'CMP',
}

/**
 * Sequential, per-year document numbers (`<PREFIX>-<YEAR>-<6 digits>`) from
 * the `document_counters` table.
 *
 * The counter row is incremented inside the CALLER's transaction: the row
 * lock serialises concurrent callers, and a rollback also rolls the counter
 * back. Numbers are therefore unique and gap-free across committed records.
 * The year follows ORG_TIMEZONE.
 */
@Injectable()
export class DocumentNumberService {
  constructor(
    @InjectConnection() private readonly sequelize: Sequelize,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  async next(
    type: DocumentNumberType,
    transaction: Transaction,
    at: Date = new Date(),
  ): Promise<string> {
    const year = yearInTimeZone(at, this.organisation.timezone);
    const scope = `${type}-${year}`;
    const rows = await this.sequelize.query<{ last_value: string }>(
      `INSERT INTO document_counters (scope, last_value, updated_at)
       VALUES (:scope, 1, now())
       ON CONFLICT (scope)
       DO UPDATE SET last_value = document_counters.last_value + 1, updated_at = now()
       RETURNING last_value`,
      { replacements: { scope }, transaction, type: QueryTypes.SELECT },
    );
    const value = rows[0]?.last_value;
    if (value === undefined) {
      throw new Error(`Could not allocate a ${type} number`);
    }
    return `${scope}-${value.padStart(6, '0')}`;
  }
}
