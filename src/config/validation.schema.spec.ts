import { validationSchema } from './validation.schema';

const base = {
  NODE_ENV: 'development',
  DATABASE_HOST: 'localhost',
  DATABASE_NAME: 'sanatan_teertham',
  DATABASE_USERNAME: 'sanatan',
  DATABASE_PASSWORD: 'secret',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

function validate(env: Record<string, string>) {
  return validationSchema.validate(env);
}

describe('environment validation schema', () => {
  it('accepts a minimal valid environment and applies defaults', () => {
    const { error, value } = validate(base);

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      PORT: 3000,
      API_PREFIX: 'api',
      DATABASE_PORT: 5432,
      DATABASE_POOL_MAX: 10,
      JWT_ACCESS_EXPIRATION: '15m',
      LOG_LEVEL: 'info',
      SWAGGER_ENABLED: true,
    });
  });

  it('ignores unrelated variables such as PATH', () => {
    expect(validate({ ...base, PATH: '/usr/bin' }).error).toBeUndefined();
  });

  it('reports every missing required variable at once', () => {
    const { error } = validate({ NODE_ENV: 'development' });
    const keys = error?.details.map((d) => d.path[0]);

    expect(keys).toEqual(
      expect.arrayContaining([
        'DATABASE_HOST',
        'DATABASE_NAME',
        'DATABASE_USERNAME',
        'DATABASE_PASSWORD',
        'JWT_ACCESS_SECRET',
        'JWT_REFRESH_SECRET',
      ]),
    );
  });

  it('rejects short or identical JWT secrets', () => {
    expect(
      validate({ ...base, JWT_ACCESS_SECRET: 'short' }).error,
    ).toBeDefined();
    expect(
      validate({ ...base, JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET }).error
        ?.message,
    ).toContain('must differ');
  });

  it('rejects malformed durations', () => {
    expect(
      validate({ ...base, JWT_ACCESS_EXPIRATION: '15 minutes' }).error,
    ).toBeDefined();
  });

  describe('production', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://sanatanteertham.org',
    };

    it('disables Swagger by default', () => {
      expect(validate(production).value.SWAGGER_ENABLED).toBe(false);
    });

    it('requires an explicit CORS allow-list without wildcards', () => {
      expect(validate({ ...production, CORS_ORIGINS: '' }).error).toBeDefined();
      expect(
        validate({ ...production, CORS_ORIGINS: 'https://a.org,*' }).error
          ?.message,
      ).toContain('must not contain');
    });

    it('forbids SQL logging', () => {
      expect(
        validate({ ...production, DATABASE_LOGGING: 'true' }).error?.message,
      ).toContain('DATABASE_LOGGING');
    });
  });

  it('only allows a *_test database when NODE_ENV=test', () => {
    expect(validate({ ...base, NODE_ENV: 'test' }).error?.message).toContain(
      '_test',
    );
    expect(
      validate({
        ...base,
        NODE_ENV: 'test',
        DATABASE_NAME: 'sanatan_teertham_test',
      }).error,
    ).toBeUndefined();
  });
});
