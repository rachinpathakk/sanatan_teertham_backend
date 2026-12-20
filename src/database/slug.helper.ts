import { Op, type Transaction } from 'sequelize';
import type { Model, ModelStatic } from 'sequelize';

import { ErrorCode } from '../common/constants/error-codes';
import { ResourceConflictException } from '../common/exceptions/app.exception';
import { slugCandidate, slugify } from '../common/utils/slug.util';

type SluggedModel = ModelStatic<Model & { id: string; slug: string }>;

async function slugTaken(
  model: SluggedModel,
  slug: string,
  excludeId: string | undefined,
  transaction?: Transaction,
): Promise<boolean> {
  const where = excludeId ? { slug, id: { [Op.ne]: excludeId } } : { slug };
  return (await model.count({ where, transaction })) > 0;
}

/**
 * A free slug derived from `source` ("Ram Navami 2027" -> "ram-navami-2027",
 * then "-2", "-3"…). The unique index remains the final guarantee: a race
 * between two creations surfaces as SLUG_ALREADY_EXISTS (see slugConflict).
 */
export async function generateUniqueSlug(
  model: SluggedModel,
  source: string,
  transaction?: Transaction,
  excludeId?: string,
): Promise<string> {
  const base = slugify(source);
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const candidate = slugCandidate(base, attempt);
    if (!(await slugTaken(model, candidate, excludeId, transaction))) {
      return candidate;
    }
  }
  return slugify(`${source}-${Date.now().toString(36)}`);
}

/** Throws 409 SLUG_ALREADY_EXISTS when an explicitly chosen slug is in use. */
export async function assertSlugAvailable(
  model: SluggedModel,
  slug: string,
  transaction?: Transaction,
  excludeId?: string,
): Promise<void> {
  if (await slugTaken(model, slug, excludeId, transaction)) {
    throw slugConflict(slug);
  }
}

export function slugConflict(slug: string): ResourceConflictException {
  return new ResourceConflictException(
    `The slug "${slug}" is already in use`,
    ErrorCode.SlugAlreadyExists,
  );
}
