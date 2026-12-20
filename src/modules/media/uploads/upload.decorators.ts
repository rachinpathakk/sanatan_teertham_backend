import { randomUUID } from 'node:crypto';

import {
  applyDecorators,
  Injectable,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Storage, uploadToDisk, type StoredUpload } from '@nestjs/storage';
import { ApiConsumes } from '@nestjs/swagger';

import { RequestTimeout } from '../../../common/decorators/request-timeout.decorator';
import { catchError, from, mergeMap, throwError, type Observable } from 'rxjs';

import {
  detectVideoContentType,
  DOCUMENT_CONTENT_TYPES,
  IMAGE_CONTENT_TYPES,
  MAX_DOCUMENT_BYTES,
  MAX_IMAGE_BYTES,
  PRIVATE_DISK,
  PUBLIC_DISK,
  PUBLIC_DOCUMENT_CONTENT_TYPES,
  VIDEO_CONTENT_TYPES,
  VIDEO_UPLOAD_TIMEOUT_MS,
  MAX_VIDEO_BYTES,
} from '../media.constants';

/**
 * Deletes the uploaded file when anything after the upload fails (DTO
 * validation, a business rule, the database insert), so a rejected request
 * never leaves an orphaned file behind.
 */
@Injectable()
export class DiscardUploadOnErrorInterceptor implements NestInterceptor {
  constructor(private readonly storage: Storage) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const file = context
          .switchToHttp()
          .getRequest<{ file?: StoredUpload }>().file;
        if (!file?.key) {
          return throwError(() => error);
        }
        return from(
          this.storage
            .disk(file.disk)
            .delete(file.key)
            .catch(() => undefined),
        ).pipe(mergeMap(() => throwError(() => error)));
      }),
    );
  }
}

function storageKey(folder: string, extension: string): string {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${folder}/${now.getUTCFullYear()}/${month}/${randomUUID()}${extension}`;
}

/**
 * One file in the multipart field `file`, streamed straight to a storage disk.
 * The type is detected from the file's bytes (the client's claim is ignored);
 * a disallowed type is refused with 415 and an oversized file with 413 before
 * anything is kept.
 */
function fileUpload(
  disk: string,
  folder: string,
  contentTypes: string[],
  maxBytes: number,
  detectContentType?: (bytes: Buffer) => string | undefined,
) {
  return applyDecorators(
    UseInterceptors(
      FileInterceptor('file', {
        storage: uploadToDisk({
          disk,
          contentTypes,
          ...(detectContentType ? { detectContentType } : {}),
          key: (file) => storageKey(folder, file.extension),
        }),
        limits: {
          fileSize: maxBytes,
          files: 1,
          fields: 20,
          fieldSize: 64 * 1024,
        },
      }),
      DiscardUploadOnErrorInterceptor,
    ),
    ApiConsumes('multipart/form-data'),
  );
}

/** A website image (JPEG, PNG, WebP, GIF, AVIF; 10 MB) on the public disk. */
export const PublicImageUpload = (): MethodDecorator =>
  fileUpload(PUBLIC_DISK, 'images', IMAGE_CONTENT_TYPES, MAX_IMAGE_BYTES);

/**
 * A website video (MP4, WebM, QuickTime; 200 MB) on the public disk. The
 * request may take up to VIDEO_UPLOAD_TIMEOUT_MS instead of the global timeout.
 */
export const PublicVideoUpload = (): MethodDecorator =>
  applyDecorators(
    RequestTimeout(VIDEO_UPLOAD_TIMEOUT_MS),
    fileUpload(
      PUBLIC_DISK,
      'videos',
      VIDEO_CONTENT_TYPES,
      MAX_VIDEO_BYTES,
      detectVideoContentType,
    ),
  );

/** A public website document (PDF only; 20 MB) on the public disk, e.g. an approved temple plan. */
export const PublicDocumentUpload = (): MethodDecorator =>
  fileUpload(
    PUBLIC_DISK,
    'documents',
    PUBLIC_DOCUMENT_CONTENT_TYPES,
    MAX_DOCUMENT_BYTES,
  );

/** A private document (PDF, JPEG, PNG, WebP; 20 MB) on the private disk. */
export const PrivateDocumentUpload = (folder: string): MethodDecorator =>
  fileUpload(PRIVATE_DISK, folder, DOCUMENT_CONTENT_TYPES, MAX_DOCUMENT_BYTES);

/** Swagger schema fragment for the `file` part of a multipart body. */
export const FILE_PART_SCHEMA = {
  file: { type: 'string', format: 'binary' },
} as const;
