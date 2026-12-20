import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull, pickFields } from '../../../common/utils/dto.util';
import type { Expense } from '../models/expense.model';
import type { ExpenseCategory } from '../models/expense-category.model';

export class ExpenseCategoryResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'CONSTRUCTION' }) code: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromModel(category: ExpenseCategory): ExpenseCategoryResponseDto {
    return Object.assign(new ExpenseCategoryResponseDto(), {
      ...pickFields(category, [
        'id',
        'code',
        'name',
        'isActive',
        'createdAt',
        'updatedAt',
      ]),
      description: orNull(category.description),
    });
  }
}

export class ExpenseReferenceDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class ExpenseCategoryRefDto extends ExpenseReferenceDto {
  @ApiProperty() code: string;
}

export class ExpenseResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'EXP-2026-000012' }) expenseNumber: string;
  @ApiProperty({ type: ExpenseCategoryRefDto }) category: ExpenseCategoryRefDto;
  @ApiPropertyOptional({ type: ExpenseReferenceDto, nullable: true })
  temple: ExpenseReferenceDto | null;
  @ApiPropertyOptional({
    type: ExpenseReferenceDto,
    nullable: true,
    description:
      'The former project the expense was tagged with before projects became part of temples (history only).',
  })
  legacyProject: ExpenseReferenceDto | null;
  @ApiProperty() title: string;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Longer details recorded by earlier versions (read-only).',
  })
  description: string | null;
  @ApiProperty({ example: '25000.00' }) amount: string;
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({ format: 'date' }) expenseDate: string;
  @ApiProperty({
    description:
      "Shown on its temple's public page while the temple's expensesPublic is on.",
  })
  isPublic: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromModel(expense: Expense): ExpenseResponseDto {
    return Object.assign(new ExpenseResponseDto(), {
      ...pickFields(expense, [
        'id',
        'expenseNumber',
        'title',
        'amount',
        'currency',
        'expenseDate',
        'isPublic',
        'createdAt',
        'updatedAt',
      ]),
      category: Object.assign(
        new ExpenseCategoryRefDto(),
        expense.category
          ? pickFields(expense.category, ['id', 'code', 'name'])
          : { id: expense.expenseCategoryId, code: '', name: '' },
      ),
      temple: expense.temple
        ? Object.assign(
            new ExpenseReferenceDto(),
            pickFields(expense.temple, ['id', 'name']),
          )
        : null,
      legacyProject: expense.legacyProject
        ? Object.assign(
            new ExpenseReferenceDto(),
            pickFields(expense.legacyProject, ['id', 'name']),
          )
        : null,
      description: orNull(expense.description),
    });
  }
}
