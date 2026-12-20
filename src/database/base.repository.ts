import type {
  Attributes,
  CountOptions,
  CreationAttributes,
  FindAndCountOptions,
  FindOptions,
  ModelStatic,
  Transaction,
  WhereOptions,
} from 'sequelize';
import type { Model } from 'sequelize-typescript';

/**
 * Common data access for one model. Repositories extend it and add the
 * queries specific to their table; business rules stay in services.
 *
 * Every method takes an optional transaction so services can compose calls
 * atomically through TransactionManager.
 */
export abstract class BaseRepository<M extends Model> {
  protected constructor(protected readonly model: ModelStatic<M>) {}

  findById(
    id: string,
    options: Omit<FindOptions<Attributes<M>>, 'where'> = {},
  ): Promise<M | null> {
    return this.model.findByPk(id, options);
  }

  /** Locks the row (`SELECT … FOR UPDATE`) for the rest of the transaction. */
  findByIdForUpdate(id: string, transaction: Transaction): Promise<M | null> {
    return this.model.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
  }

  findOne(options: FindOptions<Attributes<M>>): Promise<M | null> {
    return this.model.findOne(options);
  }

  findAll(options: FindOptions<Attributes<M>> = {}): Promise<M[]> {
    return this.model.findAll(options);
  }

  findAndCountAll(
    options: Omit<FindAndCountOptions<Attributes<M>>, 'group'>,
  ): Promise<{ rows: M[]; count: number }> {
    return this.model.findAndCountAll(options);
  }

  count(
    where: WhereOptions<Attributes<M>>,
    transaction?: Transaction,
  ): Promise<number> {
    const options: Omit<CountOptions<Attributes<M>>, 'group'> = {
      where,
      transaction,
    };
    return this.model.count(options);
  }

  async exists(
    where: WhereOptions<Attributes<M>>,
    transaction?: Transaction,
  ): Promise<boolean> {
    return (await this.count(where, transaction)) > 0;
  }

  create(values: CreationAttributes<M>, transaction?: Transaction): Promise<M> {
    return this.model.create(values, { transaction });
  }

  /** Applies `values` to the instance and saves the changed columns. */
  async update(
    instance: M,
    values: Partial<Attributes<M>>,
    transaction?: Transaction,
  ): Promise<M> {
    instance.set(values);
    return instance.save({ transaction });
  }

  async destroy(instance: M, transaction?: Transaction): Promise<void> {
    await instance.destroy({ transaction });
  }
}
