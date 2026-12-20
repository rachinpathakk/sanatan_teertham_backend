import { registerAs } from '@nestjs/config';

import { parseBoolean } from '../common/utils/env.util';

export type StorageDriver = 'local' | 's3' | 'memory';

/**
 * File storage (@nestjs/storage). Two disks:
 *   - `public`: website media (temple images, event banners, article images),
 *   - `private`: documents that need a permission to read (trust documents,
 *     expense evidence). Never publicly addressable.
 * Only file metadata is stored in PostgreSQL (`media` table).
 */
export const storageConfig = registerAs('storage', () => ({
  driver: (process.env.STORAGE_DRIVER ?? 'local') as StorageDriver,
  localRoot: process.env.STORAGE_LOCAL_ROOT ?? 'storage',
  /** Optional CDN / public-bucket base URL for the public disk. */
  publicBaseUrl: process.env.STORAGE_PUBLIC_BASE_URL || undefined,
  s3: {
    region: process.env.STORAGE_S3_REGION || undefined,
    endpoint: process.env.STORAGE_S3_ENDPOINT || undefined,
    forcePathStyle: parseBoolean(process.env.STORAGE_S3_FORCE_PATH_STYLE),
    publicBucket: process.env.STORAGE_S3_PUBLIC_BUCKET ?? '',
    privateBucket: process.env.STORAGE_S3_PRIVATE_BUCKET ?? '',
    accessKeyId: process.env.STORAGE_S3_ACCESS_KEY_ID || undefined,
    secretAccessKey: process.env.STORAGE_S3_SECRET_ACCESS_KEY || undefined,
  },
}));

export type StorageConfig = ReturnType<typeof storageConfig>;
