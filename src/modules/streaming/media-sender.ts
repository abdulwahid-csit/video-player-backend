import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { NotFoundError, RangeNotSatisfiableError } from '../../core/errors.js';
import type { MediaStorage } from '../../storage/media-storage.js';
import { parseRange } from './range.js';

export interface SendMediaOptions {
  readonly key: string;
  readonly contentType: string;
  /** `Cache-Control` value; defaults to one hour, revalidated via ETag afterwards. */
  readonly cacheControl?: string;
}

/**
 * Sends a stored media object with HTTP Range support (needed for seeking), ETag /
 * Last-Modified validators, HEAD support, and clean teardown when the client goes away.
 */
export class MediaSender {
  constructor(private readonly storage: MediaStorage) {}

  async send(req: Request, res: Response, opts: SendMediaOptions): Promise<void> {
    const info = await this.storage.stat(opts.key);
    if (!info) throw new NotFoundError('Media file not found');

    const etag = `W/"${info.size.toString(16)}-${info.lastModified.getTime().toString(16)}"`;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', opts.contentType);
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', info.lastModified.toUTCString());
    res.setHeader('Cache-Control', opts.cacheControl ?? 'public, max-age=3600');

    // `If-Range`: only honour the Range header when the client's copy is still current.
    const ifRange = req.headers['if-range'];
    const rangeHeader =
      ifRange && ifRange !== etag && ifRange !== info.lastModified.toUTCString()
        ? undefined
        : req.headers.range;
    const parsed = parseRange(rangeHeader, info.size);

    if (parsed.kind === 'unsatisfiable') {
      res.setHeader('Content-Range', `bytes */${info.size}`);
      throw new RangeNotSatisfiableError(info.size);
    }

    if (parsed.kind === 'none' && req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }

    const range = parsed.kind === 'range' ? parsed.range : undefined;
    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${info.size}`);
      res.setHeader('Content-Length', String(range.end - range.start + 1));
    } else {
      res.status(200);
      res.setHeader('Content-Length', String(info.size));
    }

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = this.storage.createReadStream(opts.key, range);
    try {
      await pipeline(stream, res);
    } catch (err) {
      // Players abort requests all the time (seek, pause, source change): not an error.
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ERR_STREAM_PREMATURE_CLOSE' || code === 'ECONNRESET' || res.destroyed) return;
      throw err;
    }
  }
}
