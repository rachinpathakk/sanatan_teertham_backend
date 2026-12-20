import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';

import {
  fromMinorUnits,
  normalizeMoney,
  subtractMoney,
  toMinorUnitsBig,
} from '../../../common/utils/money.util';
import {
  organisationConfig,
  type OrganisationConfig,
} from '../../../config/organisation.config';
import { Temple } from '../../temples/models/temple.model';

/** How much of a budget is spent, as a percentage string with 2 decimals, rounded half up. */
export function percentageOf(spent: string, budget: string): string {
  const s = toMinorUnitsBig(spent);
  const b = toMinorUnitsBig(budget);
  // Basis points (1/100 of a percent), rounded half up, in integers only.
  const basisPoints = (s * 10000n * 2n + b) / (2n * b);
  return fromMinorUnits(basisPoints);
}

export interface TempleSpendCategory {
  categoryCode: string;
  categoryName: string;
  expenseCount: number;
  total: string;
}

/** What administrators see: everything. */
export interface TempleFinancialSummary {
  currency: string;
  assignedBudget: string | null;
  budgetDescription: string | null;
  budgetAssignedOn: string | null;
  /** Sum of every recorded expense of the temple. */
  totalExpenses: string;
  expenseCount: number;
  /** assignedBudget - totalExpenses (negative when over budget); null without a budget. */
  remainingBudget: string | null;
  /** totalExpenses / assignedBudget x 100, 2 decimals; null without a budget. */
  percentageSpent: string | null;
  byCategory: TempleSpendCategory[];
}

export interface TemplePublicExpense {
  id: string;
  expenseDate: string;
  title: string;
  categoryName: string;
  amount: string;
}

/** What visitors see: only what the trust switched on. */
export interface PublicTempleFinance {
  currency: string;
  /** Null unless budgetPublic. */
  assignedBudget: string | null;
  budgetDescription: string | null;
  budgetAssignedOn: string | null;
  /** Null unless budgetPublic and remainingBudgetPublic. */
  remainingBudget: string | null;
  /** The expenses shown, newest first, at most 100; empty unless expensesPublic. */
  expenses: TemplePublicExpense[];
  /** How many expenses are shown in total, and their sum (null when none is). */
  expenseCount: number;
  expenseTotal: string | null;
}

const MAX_PUBLIC_EXPENSES = 100;

/**
 * The money of one temple: the budget the trust assigned and the expenses
 * recorded against it. Sums run in SQL NUMERIC; the remaining budget and the
 * percentage use integer minor units, never floating point. Donations are
 * collected for the trust as a whole and never appear here.
 */
@Injectable()
export class TempleFinanceService {
  constructor(
    @InjectModel(Temple) private readonly templeModel: typeof Temple,
    @Inject(organisationConfig.KEY)
    private readonly organisation: OrganisationConfig,
  ) {}

  async summary(temple: Temple): Promise<TempleFinancialSummary> {
    const { count, total } = await this.spending(temple.id);
    const byCategory = await this.templeModel.sequelize!.query<{
      code: string;
      name: string;
      count: string;
      total: string;
    }>(
      `SELECT c.code, c.name, COUNT(*) AS count, SUM(e.amount)::text AS total
         FROM expenses e JOIN expense_categories c ON c.id = e.expense_category_id
        WHERE e.temple_id = :templeId AND e.status = 'RECORDED'
        GROUP BY c.code, c.name ORDER BY SUM(e.amount) DESC, c.name ASC`,
      { replacements: { templeId: temple.id }, type: QueryTypes.SELECT },
    );
    const assignedBudget = this.assigned(temple);
    return {
      currency: this.organisation.currency,
      assignedBudget,
      budgetDescription: assignedBudget ? (temple.budgetNotes ?? null) : null,
      budgetAssignedOn: assignedBudget
        ? (temple.budgetApprovedOn ?? null)
        : null,
      totalExpenses: total,
      expenseCount: count,
      remainingBudget: assignedBudget
        ? subtractMoney(assignedBudget, total)
        : null,
      percentageSpent: assignedBudget
        ? percentageOf(total, assignedBudget)
        : null,
      byCategory: byCategory.map((row) => ({
        categoryCode: row.code,
        categoryName: row.name,
        expenseCount: Number(row.count),
        total: normalizeMoney(row.total),
      })),
    };
  }

  /** Null when the trust shows nothing about this temple's money. */
  async publicSummary(temple: Temple): Promise<PublicTempleFinance | null> {
    const assignedBudget = temple.budgetPublic ? this.assigned(temple) : null;
    const rows = temple.expensesPublic
      ? await this.templeModel.sequelize!.query<{
          id: string;
          expense_date: string;
          title: string;
          category_name: string;
          amount: string;
          shown_count: string;
          shown_total: string;
        }>(
          `SELECT e.id, e.expense_date::text AS expense_date, e.title, c.name AS category_name, e.amount::text AS amount,
                  COUNT(*) OVER () AS shown_count, (SUM(e.amount) OVER ())::text AS shown_total
             FROM expenses e JOIN expense_categories c ON c.id = e.expense_category_id
            WHERE e.temple_id = :templeId AND e.status = 'RECORDED' AND e.is_public
            ORDER BY e.expense_date DESC, e.created_at DESC
            LIMIT ${MAX_PUBLIC_EXPENSES}`,
          { replacements: { templeId: temple.id }, type: QueryTypes.SELECT },
        )
      : [];
    if (!assignedBudget && rows.length === 0) return null;
    return {
      currency: this.organisation.currency,
      assignedBudget,
      budgetDescription: assignedBudget ? (temple.budgetNotes ?? null) : null,
      budgetAssignedOn: assignedBudget
        ? (temple.budgetApprovedOn ?? null)
        : null,
      remainingBudget:
        assignedBudget && temple.remainingBudgetPublic
          ? subtractMoney(
              assignedBudget,
              (await this.spending(temple.id)).total,
            )
          : null,
      expenses: rows.map((row) => ({
        id: row.id,
        expenseDate: row.expense_date,
        title: row.title,
        categoryName: row.category_name,
        amount: normalizeMoney(row.amount),
      })),
      expenseCount: Number(rows[0]?.shown_count ?? 0),
      expenseTotal: rows[0] ? normalizeMoney(rows[0].shown_total) : null,
    };
  }

  private assigned(temple: Temple): string | null {
    return temple.approvedBudget ? normalizeMoney(temple.approvedBudget) : null;
  }

  private async spending(
    templeId: string,
  ): Promise<{ count: number; total: string }> {
    const [row] = await this.templeModel.sequelize!.query<{
      count: string;
      total: string | null;
    }>(
      `SELECT COUNT(*) AS count, SUM(amount)::text AS total
         FROM expenses WHERE temple_id = :templeId AND status = 'RECORDED'`,
      { replacements: { templeId }, type: QueryTypes.SELECT },
    );
    return {
      count: Number(row?.count ?? 0),
      total: normalizeMoney(row?.total ?? '0'),
    };
  }
}
