import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.validation.js';
import { LocalStorageDriver } from './local-storage.driver.js';
import { S3StorageDriver } from './s3-storage.driver.js';
import type { StorageDriver } from './storage-driver.js';

/** Upload and download links expire after 5 minutes. */
export const LINK_TTL_SECONDS = 5 * 60;

/** The configured storage driver (local folder or S3-compatible bucket). */
@Injectable()
export class StorageService {
  readonly driver: StorageDriver;
  /** Set only for the local driver (served by LocalStorageController). */
  readonly local: LocalStorageDriver | null;

  constructor(config: ConfigService<Env, true>) {
    if (config.get('STORAGE_DRIVER', { infer: true }) === 's3') {
      this.local = null;
      this.driver = new S3StorageDriver({
        endpoint: config.get('S3_ENDPOINT', { infer: true }) || undefined,
        region: config.get('S3_REGION', { infer: true }),
        bucket: config.get('S3_BUCKET', { infer: true }) ?? '',
        accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }) ?? '',
        secretAccessKey:
          config.get('S3_SECRET_ACCESS_KEY', { infer: true }) ?? '',
        forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
      });
    } else {
      const repoRoot = path.resolve(import.meta.dirname, '../../../..');
      this.local = new LocalStorageDriver(
        path.resolve(
          repoRoot,
          config.get('STORAGE_LOCAL_DIR', { infer: true }),
        ),
        config.get('JWT_ACCESS_SECRET', { infer: true }),
      );
      this.driver = this.local;
    }
  }

  /** A new random key. File names never appear in storage keys. */
  newKey(now = new Date()): string {
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    return `files/${now.getUTCFullYear()}/${month}/${randomUUID()}`;
  }
}
