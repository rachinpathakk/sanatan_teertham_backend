const UNIT_SECONDS: Record<string, number> = {
  ms: 0.001,
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

/**
 * Converts "15m", "7d", "30s", "500ms" to whole seconds (rounded up).
 * Formats are validated by the env schema; anything else throws.
 */
export function durationToSeconds(duration: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid duration: "${duration}"`);
  }
  return Math.ceil(Number(match[1]) * UNIT_SECONDS[match[2]]);
}
