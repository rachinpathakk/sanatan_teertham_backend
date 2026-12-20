import { DATABASE_MODELS } from '../../src/database/models';
import { createTestApp, type TestApp } from '../utils/test-app';

/**
 * Models describe tables; migrations create them, and the app never runs
 * sync(). This test keeps the two in step: every model attribute must be a
 * column of the migrated table with the same nullability, and every column
 * must be mapped by the model.
 */
describe('Model definitions match the migrated schema', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp.close();
  });

  it.each(DATABASE_MODELS.map((model) => [model.name, model] as const))(
    '%s',
    async (_name, model) => {
      const table = model.getTableName() as string;
      const columns = await testApp.sequelize
        .getQueryInterface()
        .describeTable(table);
      const attributes = model.getAttributes();

      const mismatches: string[] = [];
      const mapped = new Set<string>();
      for (const [attribute, definition] of Object.entries(attributes)) {
        const field = definition.field ?? attribute;
        mapped.add(field);
        const column = columns[field];
        if (!column) {
          mismatches.push(
            `${attribute}: column "${field}" does not exist in ${table}`,
          );
          continue;
        }
        // Primary keys are NOT NULL in the database even when the model does not say so.
        const modelAllowsNull = definition.primaryKey
          ? false
          : definition.allowNull !== false;
        if (modelAllowsNull !== column.allowNull) {
          mismatches.push(
            `${attribute}: model allowNull=${String(modelAllowsNull)} but column allowNull=${String(column.allowNull)}`,
          );
        }
      }
      for (const column of Object.keys(columns)) {
        if (!mapped.has(column))
          mismatches.push(
            `column "${column}" of ${table} is not mapped by the model`,
          );
      }

      expect(mismatches).toEqual([]);
    },
  );
});
