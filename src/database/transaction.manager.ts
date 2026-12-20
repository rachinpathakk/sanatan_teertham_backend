import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import type { Transaction, TransactionOptions } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';

/**
 * Explicit, managed transaction boundaries for services.
 *
 *   await this.transactions.run(async (transaction) => {
 *     const user = await this.users.create(data, transaction);
 *     await this.profiles.create({ userId: user.id }, transaction);
 *     return user;
 *   });
 *
 * Rules:
 *   - The callback's resolved value is committed; any thrown error rolls the
 *     whole transaction back and is re-thrown unchanged (so the global filter
 *     maps it as usual).
 *   - Pass `transaction` to EVERY repository call inside the callback.
 *     Calls without it run on a different connection, outside the transaction.
 *   - Keep transactions short: no HTTP calls or other slow I/O inside.
 *   - Transactions do not prevent every race. Rely on unique constraints,
 *     atomic `UPDATE ... WHERE` conditions, or row locks
 *     (`lock: transaction.LOCK.UPDATE`) for check-then-act logic.
 */
@Injectable()
export class TransactionManager {
  constructor(@InjectConnection() private readonly sequelize: Sequelize) {}

  run<T>(
    work: (transaction: Transaction) => Promise<T>,
    options: TransactionOptions = {},
  ): Promise<T> {
    return this.sequelize.transaction(options, work);
  }
}
