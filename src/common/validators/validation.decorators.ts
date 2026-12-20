import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  Matches,
  registerDecorator,
  ValidateIf,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

import { DATE_ONLY_PATTERN, TIME_PATTERN } from '../utils/date.util';
import { MONEY_PATTERN, toMinorUnitsBig } from '../utils/money.util';
import { SLUG_PATTERN } from '../utils/slug.util';

/** Trims strings; leaves other values for the validators to reject. */
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** Trims and lower-cases strings (emails, codes compared case-insensitively). */
export const TrimLowercase = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

/** Trims and upper-cases strings (role codes, currency codes). */
export const TrimUppercase = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  );

/**
 * Query-string booleans: only the exact strings "true"/"false" convert; any
 * other value is left as-is so @IsBoolean rejects it.
 */
export const QueryBoolean = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );

/**
 * The property may be omitted, but when present it must not be null. Use on
 * optional fields of NOT NULL columns (plain @IsOptional() also accepts null).
 */
export const OptionalNotNull = (): PropertyDecorator =>
  ValidateIf((_object: object, value: unknown) => value !== undefined);

export const IsSlug = (options?: ValidationOptions): PropertyDecorator =>
  Matches(SLUG_PATTERN, {
    message:
      '$property must contain only lower-case letters, digits and single hyphens',
    ...options,
  });

export const IsDateOnly = (options?: ValidationOptions): PropertyDecorator =>
  Matches(DATE_ONLY_PATTERN, {
    message: '$property must be a date in YYYY-MM-DD format',
    ...options,
  });

export const IsTimeOfDay = (options?: ValidationOptions): PropertyDecorator =>
  Matches(TIME_PATTERN, {
    message: '$property must be a time in HH:mm or HH:mm:ss (24-hour) format',
    ...options,
  });

export interface MoneyAmountOptions {
  /** Allow 0.00 (default: amounts must be greater than zero). */
  allowZero?: boolean;
  /** Inclusive upper bound, e.g. '10000000.00'. */
  max?: string;
}

/**
 * A money amount: a JSON number or numeric string with at most 2 decimals
 * (`1500`, `"1500.50"`), greater than zero unless `allowZero`. Numbers are
 * converted to strings first, so the service always receives a string.
 */
export function IsMoneyAmount(
  options: MoneyAmountOptions = {},
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  const isValid = (value: unknown): boolean => {
    if (typeof value !== 'string' || !MONEY_PATTERN.test(value)) return false;
    const minor = toMinorUnitsBig(value);
    if (minor === 0n && !options.allowZero) return false;
    return options.max === undefined || minor <= toMinorUnitsBig(options.max);
  };

  const validator: PropertyDecorator = (target, propertyName) => {
    registerDecorator({
      name: 'isMoneyAmount',
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: (args: ValidationArguments) =>
          `${args.property} must be ${options.allowZero ? 'a non-negative' : 'a positive'} amount with at most 2 decimal places` +
          (options.max ? ` and at most ${options.max}` : ''),
        ...validationOptions,
      },
      validator: { validate: isValid },
    });
  };

  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'number' && Number.isFinite(value)
        ? String(value)
        : value,
    ),
    validator,
  );
}

/** Phone numbers: digits with optional +, spaces, hyphens and brackets (6-20 chars). */
export const IsPhone = (options?: ValidationOptions): PropertyDecorator =>
  Matches(/^\+?[0-9][0-9 ()-]{5,19}$/, {
    message:
      '$property must be a phone number (digits, optional leading +, spaces, hyphens or brackets)',
    ...options,
  });

/** Upper-case catalogue codes such as BHAJAN_HALL. */
export const IsCatalogueCode = (
  options?: ValidationOptions,
): PropertyDecorator =>
  Matches(/^[A-Z][A-Z0-9_]{1,59}$/, {
    message:
      '$property must be upper-case letters, digits and underscores, starting with a letter',
    ...options,
  });

/**
 * A positive decimal quantity such as a land area: a JSON number or numeric
 * string with at most `precision - scale` integer digits and `scale` decimals
 * (the column's NUMERIC(precision, scale)). Numbers are converted to strings so
 * the exact value reaches the database.
 */
export function IsPositiveDecimal(
  precision: number,
  scale: number,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  const pattern = new RegExp(
    `^\\d{1,${precision - scale}}(\\.\\d{1,${scale}})?$`,
  );
  const validator: PropertyDecorator = (target, propertyName) => {
    registerDecorator({
      name: 'isPositiveDecimal',
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: `$property must be a positive number with at most ${precision - scale} digits before and ${scale} after the decimal point`,
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          pattern.test(value) &&
          /[1-9]/.test(value),
      },
    });
  };
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'number' && Number.isFinite(value)
        ? String(value)
        : value,
    ),
    validator,
  );
}
