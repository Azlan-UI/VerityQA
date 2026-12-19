import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';

export interface StoredFile {
  storagePath: string;
  sizeBytes: number;
  sha256: string;
}

/**
 * Evidence files in a private folder, shared by the API and the worker.
 * Nothing serves this folder; files only leave it through the API.
 */
@Injectable()
export class ArtifactStore {
  private readonly root: string;

  constructor(config: ConfigService) {
    this.root = resolve(config.get<string>('ARTIFACTS_DIR') || 'artifacts');
  }

  async save(
    folder: string,
    extension: string,
    content: Buffer,
  ): Promise<StoredFile> {
    const storagePath = `${folder}/${randomUUID()}.${extension}`;
    const path = this.locate(storagePath);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: 'wx', mode: 0o600 });
    return {
      storagePath,
      sizeBytes: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    };
  }

  /** Returns null if the file is gone. */
  async read(storagePath: string): Promise<Readable | null> {
    try {
      const file = await open(this.locate(storagePath), 'r');
      return file.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async remove(storagePath: string): Promise<void> {
    const path = this.locate(storagePath);
    await rm(path, { force: true });
    // Succeeds only for the last file in the folder.
    await rmdir(dirname(path)).catch(() => undefined);
  }

  private locate(storagePath: string): string {
    const path = join(this.root, storagePath);
    if (!path.startsWith(this.root + sep)) {
      throw new Error('The path is outside the artifact folder');
    }
    return path;
  }
}
