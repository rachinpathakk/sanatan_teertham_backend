import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';

import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import { yearInTimeZone } from '../../common/utils/date.util';
import { normalizeMoney, subtractMoney } from '../../common/utils/money.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../config/organisation.config';
import type {
  ExpensesByCategoryDto,
  ExpensesByTempleDto,
  FinancePeriodDto,
  FinanceRangeQueryDto,
  FinanceSummaryDto,
  PublicRecentDonationDto,
  PublicRecentExpenseDto,
} from './dto/finance.dto';

/** How many recent donations and expenses the public page lists. */
export const RECENT_DONATIONS_LIMIT = 20;
export const RECENT_EXPENSES_LIMIT = 10;

interface Totals {
  count: string | number;
  total: string | null;
}

/** Timestamp column within [from, to] calendar dates in the organisation time zone (NULL bounds = open). */
function timestampInRange(column: string): string {
  return `(CAST(:from AS date) IS NULL OR ${column} >= CAST(:from AS date)::timestamp AT TIME ZONE :tz)
      AND (CAST(:to AS date) IS NULL OR ${column} < (CAST(:to AS date) + 1)::timestamp AT TIME ZONE :tz)`;
}

/** DATE column within [from, to]. */
function dateInRange(column: string): string {
  return `(CAST(:from AS date) IS NULL OR ${column} >= CAST(:from AS date))
      AND (CAST(:to AS date) IS NULL OR ${column} <= CAST(:to AS date))`;
}

function amountCount(row: Totals | undefined): {
  count: number;
  total: string;
} {
  return {
    count: Number(row?.count ?? 0),
    total: normalizeMoney(row?.total ?? '0'),
  };
}

/** Expenses that count; for the public view, only those shown on the website. */
const countedExpense = (alias: string, publicView: boolean): string =>
  `${alias}.status = 'RECORDED'${
    publicView
      ? ` AND ${alias}.is_public AND EXISTS (
           SELECT 1 FROM temples shown
            WHERE shown.id = ${alias}.temple_id AND shown.expenses_public
              AND shown.publication_status = 'PUBLISHED')`
      : ''
  }`;

/**
 * Finance reporting over the common pool. Figures come straight from the
 * records:
 *   - donations count only when SUCCESS (verified), dated by received_at;
 *   - expenses count while RECORDED (not removed), dated by expense_date;
 *   - the public view counts only the expenses shown publicly;
 *   - event ticket revenue (verified event payments) is reported on its own.
 * The "recorded accounting balance" (donations − expenses) is what the system
 * has recorded, not a bank balance. Calendar boundaries use ORG_TIMEZONE, and
 * every amount is in the single organisation currency.
 */
@Injectable()
export class FinanceService {
  constructor(
    @InjectConnection() private readonly sequelize: Sequelize,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  async summary(
    query: FinanceRangeQueryDto,
    publicView = false,
  ): Promise<FinanceSummaryDto> {
    this.assertRange(query);
    const replacements = this.rangeReplacements(query);
    const [donations] = await this.select<{
      success_count: string;
      success_total: string | null;
      pending_count: string;
      pending_total: string | null;
      failed_count: string;
      failed_total: string | null;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'SUCCESS' AND ${timestampInRange('received_at')}) AS success_count,
         SUM(amount) FILTER (WHERE status = 'SUCCESS' AND ${timestampInRange('received_at')})::text AS success_total,
         COUNT(*) FILTER (WHERE status = 'PENDING' AND ${timestampInRange('donation_date')}) AS pending_count,
         SUM(amount) FILTER (WHERE status = 'PENDING' AND ${timestampInRange('donation_date')})::text AS pending_total,
         COUNT(*) FILTER (WHERE status = 'FAILED' AND ${timestampInRange('donation_date')}) AS failed_count,
         SUM(amount) FILTER (WHERE status = 'FAILED' AND ${timestampInRange('donation_date')})::text AS failed_total
       FROM donations`,
      replacements,
    );
    const [expenses] = await this.select<Totals>(
      `SELECT COUNT(*) AS count, SUM(e.amount)::text AS total
       FROM expenses e
       WHERE ${countedExpense('e', publicView)} AND ${dateInRange('e.expense_date')}`,
      replacements,
    );
    const [events] = await this.select<Totals>(
      `SELECT COUNT(*) AS count, SUM(amount)::text AS total
       FROM event_payment_transactions
       WHERE status = 'SUCCESS' AND ${timestampInRange('verified_at')}`,
      replacements,
    );

    const donationsReceived = amountCount({
      count: donations.success_count,
      total: donations.success_total,
    });
    const recordedExpenses = amountCount(expenses);
    return {
      currency: this.organisation.currency,
      from: query.from ?? null,
      to: query.to ?? null,
      donationsReceived,
      recordedExpenses,
      recordedAccountingBalance: subtractMoney(
        donationsReceived.total,
        recordedExpenses.total,
      ),
      donationsPending: amountCount({
        count: donations.pending_count,
        total: donations.pending_total,
      }),
      donationsFailed: amountCount({
        count: donations.failed_count,
        total: donations.failed_total,
      }),
      eventRevenue: amountCount(events),
    };
  }

  /** Twelve months of one calendar year (months without activity are zero). */
  async monthly(
    year: number | undefined,
    publicView = false,
  ): Promise<FinancePeriodDto[]> {
    const targetYear =
      year ?? yearInTimeZone(new Date(), this.organisation.timezone);
    const rows = await this.periodRows(
      'month',
      { from: `${targetYear}-01-01`, to: `${targetYear}-12-31` },
      publicView,
    );
    return Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      return this.period(
        targetYear,
        month,
        rows.find(
          (row) =>
            Number(row.year) === targetYear && Number(row.month) === month,
        ),
      );
    });
  }

  /** One row per calendar year with any activity. */
  async yearly(publicView = false): Promise<FinancePeriodDto[]> {
    const rows = await this.periodRows('year', {}, publicView);
    return rows.map((row) => this.period(Number(row.year), undefined, row));
  }

  async expensesByCategory(
    query: FinanceRangeQueryDto,
    publicView = false,
  ): Promise<ExpensesByCategoryDto[]> {
    this.assertRange(query);
    const rows = await this.select<{
      id: string;
      code: string;
      name: string;
      count: string;
      total: string | null;
    }>(
      `SELECT c.id, c.code, c.name, COUNT(e.id) AS count, SUM(e.amount)::text AS total
       FROM expense_categories c
       LEFT JOIN expenses e
         ON e.expense_category_id = c.id AND ${countedExpense('e', publicView)} AND ${dateInRange('e.expense_date')}
       GROUP BY c.id, c.code, c.name
       HAVING COUNT(e.id) > 0 ${publicView ? '' : 'OR bool_or(c.is_active)'}
       ORDER BY SUM(e.amount) DESC NULLS LAST, c.name ASC`,
      this.rangeReplacements(query),
    );
    return rows.map((row) => ({
      categoryId: row.id,
      code: row.code,
      name: row.name,
      ...amountCount(row),
    }));
  }

  /** Recorded expenses per temple; the public view shows only what is public. */
  async expensesByTemple(
    query: FinanceRangeQueryDto,
    publicView = false,
  ): Promise<ExpensesByTempleDto[]> {
    this.assertRange(query);
    const rows = await this.select<{
      id: string;
      name: string;
      slug: string;
      count: string;
      total: string | null;
    }>(
      `SELECT t.id, t.name, t.slug, COUNT(e.id) AS count, SUM(e.amount)::text AS total
       FROM expenses e
       JOIN temples t ON t.id = e.temple_id
       WHERE ${countedExpense('e', publicView)} AND ${dateInRange('e.expense_date')}
       GROUP BY t.id, t.name, t.slug
       ORDER BY SUM(e.amount) DESC, t.name ASC`,
      this.rangeReplacements(query),
    );
    return rows.map((row) => ({
      templeId: row.id,
      name: row.name,
      slug: row.slug,
      ...amountCount(row),
    }));
  }

  /**
   * The latest verified donations: amount and day received only. Nothing
   * that identifies a donor or a payment is selected.
   */
  async recentDonations(): Promise<PublicRecentDonationDto[]> {
    const rows = await this.select<{ amount: string; received_on: string }>(
      `SELECT amount::text AS amount,
              to_char(received_at AT TIME ZONE :tz, 'YYYY-MM-DD') AS received_on
       FROM donations
       WHERE status = 'SUCCESS' AND received_at IS NOT NULL
       ORDER BY received_at DESC
       LIMIT :limit`,
      { tz: this.organisation.timezone, limit: RECENT_DONATIONS_LIMIT },
    );
    return rows.map((row) => ({
      amount: normalizeMoney(row.amount),
      currency: this.organisation.currency,
      receivedOn: row.received_on,
    }));
  }

  /**
   * The latest expenses shown publicly (same rule as the public totals):
   * title, category, temple, amount and date. Vendor, invoice, payment and
   * internal fields are never selected.
   */
  async recentExpenses(): Promise<PublicRecentExpenseDto[]> {
    const rows = await this.select<{
      title: string;
      category: string;
      temple_name: string | null;
      temple_slug: string | null;
      amount: string;
      expense_date: string;
    }>(
      `SELECT e.title, c.name AS category, t.name AS temple_name, t.slug AS temple_slug,
              e.amount::text AS amount, to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date
       FROM expenses e
       JOIN expense_categories c ON c.id = e.expense_category_id
       LEFT JOIN temples t ON t.id = e.temple_id
       WHERE ${countedExpense('e', true)}
       ORDER BY e.expense_date DESC, e.created_at DESC
       LIMIT :limit`,
      { limit: RECENT_EXPENSES_LIMIT },
    );
    return rows.map((row) => ({
      title: row.title,
      category: row.category,
      templeName: row.temple_name,
      templeSlug: row.temple_slug,
      amount: normalizeMoney(row.amount),
      currency: this.organisation.currency,
      expenseDate: row.expense_date,
    }));
  }

  // --- helpers ------------------------------------------------------------------

  private async periodRows(
    granularity: 'month' | 'year',
    range: FinanceRangeQueryDto,
    publicView: boolean,
  ): Promise<
    Array<{
      year: string;
      month: string | null;
      donation_count: string;
      donation_total: string | null;
      expense_count: string;
      expense_total: string | null;
      event_count: string;
      event_total: string | null;
    }>
  > {
    const month = granularity === 'month';
    const localDonation = '(received_at AT TIME ZONE :tz)';
    const localEvent = '(verified_at AT TIME ZONE :tz)';
    return this.select(
      `SELECT year, ${month ? 'month' : 'NULL AS month'},
              SUM(donation_count) AS donation_count, SUM(donation_amount)::text AS donation_total,
              SUM(expense_count) AS expense_count, SUM(expense_amount)::text AS expense_total,
              SUM(event_count) AS event_count, SUM(event_amount)::text AS event_total
       FROM (
         SELECT EXTRACT(YEAR FROM ${localDonation})::int AS year, EXTRACT(MONTH FROM ${localDonation})::int AS month,
                1 AS donation_count, amount AS donation_amount, 0 AS expense_count, 0 AS expense_amount,
                0 AS event_count, 0 AS event_amount
         FROM donations WHERE status = 'SUCCESS' AND ${timestampInRange('received_at')}
         UNION ALL
         SELECT EXTRACT(YEAR FROM expense_date)::int, EXTRACT(MONTH FROM expense_date)::int,
                0, 0, 1, amount, 0, 0
         FROM expenses e WHERE ${countedExpense('e', publicView)} AND ${dateInRange('expense_date')}
         UNION ALL
         SELECT EXTRACT(YEAR FROM ${localEvent})::int, EXTRACT(MONTH FROM ${localEvent})::int,
                0, 0, 0, 0, 1, amount
         FROM event_payment_transactions WHERE status = 'SUCCESS' AND ${timestampInRange('verified_at')}
       ) activity
       GROUP BY year${month ? ', month' : ''}
       ORDER BY year${month ? ', month' : ''}`,
      this.rangeReplacements(range),
    );
  }

  private period(
    year: number,
    month: number | undefined,
    row:
      | {
          donation_count: string;
          donation_total: string | null;
          expense_count: string;
          expense_total: string | null;
          event_count: string;
          event_total: string | null;
        }
      | undefined,
  ): FinancePeriodDto {
    const donationsReceived = amountCount(
      row && { count: row.donation_count, total: row.donation_total },
    );
    const recordedExpenses = amountCount(
      row && { count: row.expense_count, total: row.expense_total },
    );
    return {
      year,
      ...(month === undefined ? {} : { month }),
      donationsReceived,
      recordedExpenses,
      net: subtractMoney(donationsReceived.total, recordedExpenses.total),
      eventRevenue: amountCount(
        row && { count: row.event_count, total: row.event_total },
      ),
    };
  }

  private rangeReplacements(
    range: FinanceRangeQueryDto,
  ): Record<string, string | null> {
    return {
      from: range.from ?? null,
      to: range.to ?? null,
      tz: this.organisation.timezone,
    };
  }

  private assertRange(range: FinanceRangeQueryDto): void {
    if (range.from && range.to && range.from > range.to) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BadRequest,
        '"from" must not be after "to"',
      );
    }
  }

  private select<T extends object>(
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<T[]> {
    return this.sequelize.query<T>(sql, {
      replacements,
      type: QueryTypes.SELECT,
    });
  }
}
