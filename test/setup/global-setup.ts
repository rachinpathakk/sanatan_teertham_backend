import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * Rebuilds the test database schema from scratch before integration/e2e runs:
 * undo every migration, then apply them all. This also proves that every
 * migration's `down` works.
 *
 * Safety: NODE_ENV is forced to "test", and both the Sequelize CLI config and
 * the app's env validation refuse a DATABASE_NAME that does not end in "_test".
 */
export default function globalSetup(): void {
  const env = { ...process.env, NODE_ENV: 'test' };
  const cli = join(
    __dirname,
    '..',
    '..',
    'node_modules',
    'sequelize-cli',
    'lib',
    'sequelize',
  );
  const run = (command: string): void => {
    execFileSync(process.execPath, [cli, command], {
      env,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  };

  try {
    run('db:migrate:undo:all');
    run('db:migrate');
  } catch (error) {
    throw new Error(
      'Could not prepare the test database. Is it running? Start it with `npm run test:db:up`.\n' +
        String(error),
    );
  }
}
