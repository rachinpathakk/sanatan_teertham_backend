/**
 * Money helpers. Amounts are DECIMAL in PostgreSQL and travel through the
 * application as strings with exactly two decimals ("1500.00"), never as
 * floating-point numbers. Arithmetic is done on integer minor units (paise)
 * with BigInt, so no rounding error can creep in.
 *
 * All supported currencies use two decimal places (the organisation's
 * accounting currency is configured by ORG_CURRENCY, INR by default).
 */

/** Up to 12 integer digits and at most 2 decimals, no sign. */
export const MONEY_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

export function isMoneyString(value: unknown): value is string {
  return typeof value === 'string' && MONEY_PATTERN.test(value);
}

/** Integer minor units (paise) of a non-negative or negative decimal string. */
export function toMinorUnitsBig(amount: string): bigint {
  const trimmed = amount.trim();
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  if (!/^\d+(\.\d+)?$/.test(unsigned)) {
    throw new Error(`Invalid money amount: "${amount}"`);
  }
  const [whole, fraction = ''] = unsigned.split('.');
  if (fraction.length > 2 && /[1-9]/.test(fraction.slice(2))) {
    throw new Error(`Money amount has more than 2 decimals: "${amount}"`);
  }
  const minor =
    BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, '0'));
  return negative ? -minor : minor;
}

/** Minor units as a JavaScript number (safe for any realistic amount). */
export function toMinorUnits(amount: string): number {
  const minor = toMinorUnitsBig(amount);
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Money amount too large');
  }
  return Number(minor);
}

export function fromMinorUnits(minor: bigint | number): string {
  const value = BigInt(minor);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${fraction}`;
}

/** "1500" | 1500 | "1500.5" -> "1500.50". */
export function normalizeMoney(amount: string | number): string {
  return fromMinorUnits(toMinorUnitsBig(String(amount)));
}

export function addMoney(...amounts: string[]): string {
  return fromMinorUnits(
    amounts.reduce((sum, amount) => sum + toMinorUnitsBig(amount), 0n),
  );
}

export function subtractMoney(minuend: string, subtrahend: string): string {
  return fromMinorUnits(toMinorUnitsBig(minuend) - toMinorUnitsBig(subtrahend));
}

export function multiplyMoney(amount: string, quantity: number): string {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error('Quantity must be a non-negative integer');
  }
  return fromMinorUnits(toMinorUnitsBig(amount) * BigInt(quantity));
}

export function moneyEquals(left: string, right: string): boolean {
  return toMinorUnitsBig(left) === toMinorUnitsBig(right);
}
