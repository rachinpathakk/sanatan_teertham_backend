import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  ExpenseCategoryResponseDto,
  ExpenseResponseDto,
} from '../dto/expense-response.dto';
import {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ListExpenseCategoriesQueryDto,
  ListExpensesQueryDto,
  RemoveExpenseDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
} from '../dto/expense.dto';
import { ExpenseCategoriesService } from '../services/expense-categories.service';
import { ExpensesService } from '../services/expenses.service';

@ApiTags('Admin: Expenses')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/expense-categories', version: '1' })
export class ExpenseCategoriesController {
  constructor(private readonly categories: ExpenseCategoriesService) {}

  @Get()
  @RequirePermissions(PermissionCode.ExpensesRead)
  @ApiOperation({ summary: 'List expense categories' })
  @ApiWrappedResponse(ExpenseCategoryResponseDto, { isArray: true })
  @ResponseMessage('Expense categories retrieved successfully')
  async list(
    @Query() query: ListExpenseCategoriesQueryDto,
  ): Promise<ExpenseCategoryResponseDto[]> {
    return (await this.categories.list(query)).map((category) =>
      ExpenseCategoryResponseDto.fromModel(category),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.ExpenseCategoriesManage)
  @ApiOperation({ summary: 'Add an expense category' })
  @ApiWrappedResponse(ExpenseCategoryResponseDto, {
    status: HttpStatus.CREATED,
  })
  @ApiErrorResponses(HttpStatus.CONFLICT)
  @ResponseMessage('Expense category created successfully')
  async create(
    @Body() dto: CreateExpenseCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ExpenseCategoryResponseDto> {
    return ExpenseCategoryResponseDto.fromModel(
      await this.categories.create(dto, actor),
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ExpenseCategoriesManage)
  @ApiOperation({
    summary:
      'Rename, describe or (de)activate a category (categories are never deleted)',
  })
  @ApiWrappedResponse(ExpenseCategoryResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Expense category updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ExpenseCategoryResponseDto> {
    return ExpenseCategoryResponseDto.fromModel(
      await this.categories.update(id, dto, actor),
    );
  }
}

@ApiTags('Admin: Expenses')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/expenses', version: '1' })
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @RequirePermissions(PermissionCode.ExpensesRead)
  @ApiOperation({ summary: 'List expenses' })
  @ApiPaginatedResponse(ExpenseResponseDto)
  @ResponseMessage('Expenses retrieved successfully')
  async list(
    @Query() query: ListExpensesQueryDto,
  ): Promise<PaginatedResult<ExpenseResponseDto>> {
    return (await this.expenses.list(query)).map((expense) =>
      ExpenseResponseDto.fromModel(expense),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.ExpensesManage)
  @ApiOperation({
    summary: 'Record an expense',
    description:
      'It counts at once in the spending of its temple and of the trust. Private unless isPublic.',
  })
  @ApiWrappedResponse(ExpenseResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Expense recorded successfully')
  async create(
    @Body() dto: CreateExpenseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ExpenseResponseDto> {
    return ExpenseResponseDto.fromModel(await this.expenses.create(dto, actor));
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ExpensesRead)
  @ApiOperation({ summary: 'Get an expense' })
  @ApiWrappedResponse(ExpenseResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Expense retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<ExpenseResponseDto> {
    return ExpenseResponseDto.fromModel(await this.expenses.get(id));
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ExpensesManage)
  @ApiOperation({ summary: 'Edit a DRAFT expense' })
  @ApiWrappedResponse(ExpenseResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Expense updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateExpenseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ExpenseResponseDto> {
    return ExpenseResponseDto.fromModel(
      await this.expenses.update(id, dto, actor),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ExpensesManage)
  @ApiOperation({
    summary: 'Remove an expense recorded by mistake',
    description:
      'It disappears from every list and total. The financial record and the audit entry are kept.',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Expense removed successfully')
  async remove(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: RemoveExpenseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.expenses.remove(id, dto?.reason, actor);
    return null;
  }
}
