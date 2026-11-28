import type { Readable } from 'node:stream';

/** Size and modification time of a stored object. */
export interface MediaObjectInfo {
  readonly size: number;
  readonly lastModified: Date;
}

/** Inclusive byte range, as in HTTP `Range: bytes=start-end`. */
export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

/**
 * Where media bytes live. The streaming layer only talks to this interface, so the local
 * disk implementation can later be swapped for S3 / R2 / GCS without touching any route.
 * Keys are POSIX-style paths relative to the storage root, e.g. `videos/shah.mp4`.
 */
export interface MediaStorage {
  /** Resolves to `null` when the object does not exist. */
  stat(key: string): Promise<MediaObjectInfo | null>;
  /** Opens a read stream over the whole object or an inclusive byte range of it. */
  createReadStream(key: string, range?: ByteRange): Readable;
}
