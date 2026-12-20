import type { Type } from '@nestjs/common';
import { PartialType } from '@nestjs/swagger';

/**
 * Update (PATCH) DTO: every field becomes optional, and an omitted field means
 * "unchanged". Unlike plain PartialType, an explicit `null` is still
 * validated: NOT NULL fields reject it, while fields that are nullable in the
 * create DTO (marked @IsOptional there) accept it.
 */
export function PatchType<T>(classRef: Type<T>): Type<Partial<T>> {
  return PartialType(classRef, { skipNullProperties: false });
}
