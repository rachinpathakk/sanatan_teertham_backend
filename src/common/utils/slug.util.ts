import { randomBytes } from 'node:crypto';

/** Lower-case ASCII words separated by single hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX_LENGTH = 200;

/**
 * URL slug from a title: "Śrī Rām Mandir, Ayodhyā" -> "sri-ram-mandir-ayodhya".
 * Text with no Latin letters or digits (e.g. Devanagari only) yields a short
 * random slug, so a slug can always be generated.
 */
export function slugify(text: string, maxLength = SLUG_MAX_LENGTH): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug || `item-${randomBytes(4).toString('hex')}`;
}

/** `base`, then `base-2`, `base-3`, … within the length limit. */
export function slugCandidate(base: string, attempt: number): string {
  if (attempt <= 1) return base;
  const suffix = `-${attempt}`;
  return `${base.slice(0, SLUG_MAX_LENGTH - suffix.length).replace(/-+$/g, '')}${suffix}`;
}
