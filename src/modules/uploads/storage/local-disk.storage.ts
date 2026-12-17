import { Injectable } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { AppConfig } from '../../../config/app-config.service';
import { FileStorage, type StoredFileInput } from './file-storage';

/** Writes to UPLOADS_DIR, which main.ts serves statically under /uploads. */
@Injectable()
export class LocalDiskStorage extends FileStorage {
  private readonly directory: string;

  constructor(config: AppConfig) {
    super();
    this.directory = resolve(config.get('UPLOADS_DIR'));
  }

  async save(file: StoredFileInput): Promise<string> {
    await mkdir(this.directory, { recursive: true });
    const name = `${randomUUID()}.${file.extension}`;
    await writeFile(join(this.directory, name), file.buffer);
    return `/uploads/${name}`;
  }
}
