import { resolve } from 'node:path';

import {
  InMemoryDisk,
  LocalDisk,
  S3Disk,
  type StorageModuleOptions,
} from '@nestjs/storage';

import type { StorageConfig } from '../../config/storage.config';
import { PRIVATE_DISK, PUBLIC_DISK } from './media.constants';

/**
 * The two disks, from STORAGE_DRIVER:
 *   local  - ./storage/public and ./storage/private (development; a shared,
 *            persistent volume if ever used in production),
 *   s3     - two buckets; the private one must not be publicly readable,
 *   memory - process memory (tests only).
 */
export function buildStorageOptions(
  config: StorageConfig,
): StorageModuleOptions {
  switch (config.driver) {
    case 'memory':
      return {
        default: PUBLIC_DISK,
        disks: {
          [PUBLIC_DISK]: new InMemoryDisk(),
          [PRIVATE_DISK]: new InMemoryDisk(),
        },
      };
    case 's3': {
      const { accessKeyId, secretAccessKey } = config.s3;
      const common = {
        region: config.s3.region,
        endpoint: config.s3.endpoint,
        forcePathStyle: config.s3.forcePathStyle,
        // Without explicit keys the disk falls back to AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY.
        credentials:
          accessKeyId && secretAccessKey
            ? { accessKeyId, secretAccessKey }
            : undefined,
      };
      return {
        default: PUBLIC_DISK,
        disks: {
          [PUBLIC_DISK]: new S3Disk({
            ...common,
            bucket: config.s3.publicBucket,
            publicUrl: config.publicBaseUrl,
          }),
          [PRIVATE_DISK]: new S3Disk({
            ...common,
            bucket: config.s3.privateBucket,
          }),
        },
      };
    }
    default:
      return {
        default: PUBLIC_DISK,
        disks: {
          [PUBLIC_DISK]: new LocalDisk({
            root: resolve(config.localRoot, 'public'),
            publicUrl: config.publicBaseUrl,
          }),
          [PRIVATE_DISK]: new LocalDisk({
            root: resolve(config.localRoot, 'private'),
          }),
        },
      };
  }
}
