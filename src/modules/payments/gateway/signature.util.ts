import { createHmac, timingSafeEqual } from 'node:crypto';

export function hmacSha256Hex(secret: string, data: string | Buffer): string {
  return createHmac('sha256', secret).update(data).digest('hex');
}

/**
 * Constant-time comparison of an expected hex digest with a received one.
 * Returns false (never throws) for missing, malformed or wrong-length input.
 */
export function safeEqualHex(
  expected: string,
  received: string | undefined | null,
): boolean {
  if (typeof received !== 'string' || !/^[0-9a-f]+$/i.test(received))
    return false;
  const left = Buffer.from(expected.toLowerCase(), 'hex');
  const right = Buffer.from(received.toLowerCase(), 'hex');
  return (
    left.length === right.length &&
    left.length > 0 &&
    timingSafeEqual(left, right)
  );
}
