import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestError } from '../core/errors.js';
import type { ByteRange, MediaObjectInfo, MediaStorage } from './media-storage.js';

/** Media storage on the local file system, confined to `root`. */
export class LocalMediaStorage implements MediaStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  async stat(key: string): Promise<MediaObjectInfo | null> {
    try {
      const s = await stat(this.resolve(key));
      return s.isFile() ? { size: s.size, lastModified: s.mtime } : null;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  createReadStream(key: string, range?: ByteRange): Readable {
    return createReadStream(this.resolve(key), range ? { start: range.start, end: range.end } : {});
  }

  /** Maps a key to an absolute path, rejecting anything that escapes the root. */
  private resolve(key: string): string {
    if (key.includes('\0')) throw new BadRequestError('Invalid media key');
    const full = path.resolve(this.root, key.replace(/^\/+/, ''));
    const rel = path.relative(this.root, full);
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new BadRequestError('Invalid media key');
    }
    return full;
  }
}
