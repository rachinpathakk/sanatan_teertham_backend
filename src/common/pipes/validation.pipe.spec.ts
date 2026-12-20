import type { ArgumentMetadata } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsString, ValidateNested } from 'class-validator';

import { ListUsersQueryDto } from '../../modules/users/dto/request/list-users-query.dto';
import { RegisterDto } from '../../modules/auth/dto/request/register.dto';
import { ErrorCode } from '../constants/error-codes';
import { ValidationException } from '../exceptions/app.exception';
import { createValidationPipe } from './validation.pipe';

const pipe = createValidationPipe();
const body = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'body',
  metatype,
});
const query = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
  type: 'query',
  metatype,
});

/** Runs the pipe, asserts it rejects with a ValidationException, returns its details. */
async function validationErrors(value: unknown, metadata: ArgumentMetadata) {
  const error: unknown = await pipe.transform(value, metadata).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ValidationException);
  return (error as ValidationException).errors;
}

describe('global ValidationPipe', () => {
  const validRegistration = {
    email: 'devotee@example.com',
    password: 'Passw0rd!',
    firstName: 'Arjun',
  };

  it('accepts a valid body and returns a DTO instance', async () => {
    const result = await pipe.transform(
      { ...validRegistration, email: '  devotee@example.com ' },
      body(RegisterDto),
    );
    expect(result).toBeInstanceOf(RegisterDto);
    expect(result.email).toBe('devotee@example.com');
  });

  it('rejects unknown properties (mass-assignment protection)', async () => {
    const errors = await validationErrors(
      { ...validRegistration, role: 'SUPER_ADMIN' },
      body(RegisterDto),
    );
    expect(errors).toContainEqual({
      field: 'role',
      message: 'property role should not exist',
      constraint: 'whitelistValidation',
    });
  });

  it('reports every failed constraint with field and constraint name', async () => {
    const errors = await validationErrors(
      { email: 'not-an-email', password: 'short' },
      body(RegisterDto),
    );
    const fields = errors.map((e) => `${e.field}:${e.constraint}`);

    expect(fields).toEqual(
      expect.arrayContaining([
        'email:isEmail',
        'password:minLength',
        'password:matches',
        'firstName:isNotEmpty',
      ]),
    );
  });

  it('uses the VALIDATION_ERROR code', async () => {
    await expect(pipe.transform({}, body(RegisterDto))).rejects.toMatchObject({
      errorCode: ErrorCode.ValidationError,
    });
  });

  it('converts query strings only where the DTO declares it', async () => {
    const result = (await pipe.transform(
      { page: '2', limit: '5', isActive: 'false' },
      query(ListUsersQueryDto),
    )) as ListUsersQueryDto;

    expect(result.page).toBe(2);
    expect(result.limit).toBe(5);
    expect(result.isActive).toBe(false);
    expect(result.offset).toBe(5);
  });

  it('applies pagination defaults', async () => {
    const result = (await pipe.transform(
      {},
      query(ListUsersQueryDto),
    )) as ListUsersQueryDto;
    expect(result).toMatchObject({ page: 1, limit: 20, sortOrder: 'DESC' });
  });

  it('rejects out-of-range and malformed query values', async () => {
    const errors = await validationErrors(
      { page: '0', limit: '1000', isActive: 'yes', role: 'not a role!' },
      query(ListUsersQueryDto),
    );
    expect(errors.map((e) => e.field)).toEqual(
      expect.arrayContaining(['page', 'limit', 'isActive', 'role']),
    );
  });

  it('flattens nested errors into dotted paths', async () => {
    class AddressDto {
      @IsString() city: string;
    }
    class CreateTempleDto {
      @IsString() name: string;
      @ValidateNested() @Type(() => AddressDto) address: AddressDto;
    }

    const errors = await validationErrors(
      { name: 'Kashi', address: { city: 42 } },
      body(CreateTempleDto),
    );
    expect(errors).toEqual([
      {
        field: 'address.city',
        message: 'city must be a string',
        constraint: 'isString',
      },
    ]);
  });
});
