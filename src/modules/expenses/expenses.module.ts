import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { TemplesModule } from '../temples/temples.module';
import {
  ExpenseCategoriesController,
  ExpensesController,
} from './controllers/expenses.controller';
import { Expense } from './models/expense.model';
import { ExpenseCategory } from './models/expense-category.model';
import { ExpenseCategoriesService } from './services/expense-categories.service';
import { ExpensesService } from './services/expenses.service';

/** Expenses from the common pool, with a maker-checker approval workflow. */
@Module({
  imports: [
    SequelizeModule.forFeature([ExpenseCategory, Expense]),
    TemplesModule,
  ],
  controllers: [ExpenseCategoriesController, ExpensesController],
  providers: [ExpenseCategoriesService, ExpensesService],
})
export class ExpensesModule {}
