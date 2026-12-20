// Database settings for the Sequelize CLI (migrations and seeders).
// Reads the same variables as the application, from the same env files and in
// the same precedence: real environment variables > .env.<NODE_ENV>(.local) > .env
'use strict';

const fs = require('node:fs');

const nodeEnv = process.env.NODE_ENV || 'development';
const envFiles =
  nodeEnv === 'test'
    ? ['.env.test.local', '.env.test']
    : [`.env.${nodeEnv}.local`, `.env.${nodeEnv}`, '.env'];

for (const file of envFiles) {
  // loadEnvFile never overrides variables that are already set.
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

for (const key of [
  'DATABASE_HOST',
  'DATABASE_NAME',
  'DATABASE_USERNAME',
  'DATABASE_PASSWORD',
]) {
  if (!process.env[key]) {
    throw new Error(
      `Missing required environment variable ${key} (NODE_ENV=${nodeEnv})`,
    );
  }
}

if (nodeEnv === 'test' && !process.env.DATABASE_NAME.endsWith('_test')) {
  throw new Error(
    'Refusing to run: DATABASE_NAME must end with "_test" when NODE_ENV=test',
  );
}

const ssl = ['true', '1'].includes(
  String(process.env.DATABASE_SSL).toLowerCase(),
);

const config = {
  dialect: 'postgres',
  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT || 5432),
  database: process.env.DATABASE_NAME,
  username: process.env.DATABASE_USERNAME,
  password: process.env.DATABASE_PASSWORD,
  dialectOptions: {
    ssl: ssl
      ? {
          require: true,
          rejectUnauthorized: !['false', '0'].includes(
            String(process.env.DATABASE_SSL_REJECT_UNAUTHORIZED).toLowerCase(),
          ),
        }
      : false,
  },
  // Applied migrations are recorded here.
  migrationStorageTableName: 'sequelize_meta',
  // Applied seeders are recorded too, so `seed:run` is safe to repeat.
  seederStorage: 'sequelize',
  seederStorageTableName: 'sequelize_seeds',
  logging: false,
};

// The CLI picks the entry matching NODE_ENV; all of them read from env.
module.exports = {
  development: config,
  test: config,
  staging: config,
  production: config,
};
