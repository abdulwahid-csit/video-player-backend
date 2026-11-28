import { Router, type Request, type Response } from 'express';
import type { MediaSender } from '../streaming/media-sender.js';
import type { MediaSource } from './video.model.js';
import type { VideoService } from './video.service.js';

export interface VideoRoutesDeps {
  readonly videos: VideoService;
  readonly sender: MediaSender;
  readonly baseUrlOf: (req: Request) => string;
}

/**
 * GET        /            list the catalog
 * GET        /:id         one video
 * GET|HEAD   /:id/stream  video bytes (Range-enabled) or a redirect for external sources
 * GET|HEAD   /:id/poster  poster image
 */
export function createVideoRouter({ videos, sender, baseUrlOf }: VideoRoutesDeps): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const items = await videos.list(baseUrlOf(req));
    res.json({ data: items, total: items.length });
  });

  router.get('/:id', async (req, res) => {
    res.json({ data: await videos.get(req.params.id, baseUrlOf(req)) });
  });

  // Express answers HEAD with the GET handler; MediaSender skips the body for HEAD.
  router.get('/:id/stream', async (req, res) => {
    const video = await videos.require(req.params.id);
    await serve(req, res, video.source);
  });

  router.get('/:id/poster', async (req, res) => {
    const video = await videos.require(req.params.id);
    if (!video.poster) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Video has no poster' } });
      return;
    }
    await serve(req, res, video.poster, 'public, max-age=86400');
  });

  async function serve(req: Request, res: Response, src: MediaSource, cacheControl?: string) {
    if (src.type === 'url') {
      res.redirect(302, src.url);
      return;
    }
    await sender.send(req, res, {
      key: src.key,
      contentType: src.mimeType,
      ...(cacheControl ? { cacheControl } : {}),
    });
  }

  return router;
}
