import cors from 'cors';
import express, { type Express, type Request } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AppConfig } from './config/env.js';
import type { Logger } from './core/logger.js';
import { createErrorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { MediaSender } from './modules/streaming/media-sender.js';
import type { VideoRepository } from './modules/videos/video.repository.js';
import { createVideoRouter } from './modules/videos/video.routes.js';
import { VideoService } from './modules/videos/video.service.js';
import type { MediaStorage } from './storage/media-storage.js';

/** Everything the app needs from the outside. Tests pass fakes; `server.ts` passes real ones. */
export interface AppDeps {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly storage: MediaStorage;
  readonly videoRepository: VideoRepository;
}

/**
 * Composition root: wires services and mounts each feature module under its path.
 * To add a feature (e.g. live streaming), create `src/modules/<feature>/` with a router
 * factory and mount it here.
 */
export function createApp({ config, logger, storage, videoRepository }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // Free hosts sit behind a TLS-terminating proxy: trust it for req.protocol / req.ip.
  app.set('trust proxy', true);

  app.use(
    helmet({
      // Media and posters must be loadable by the player on another origin.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: config.corsOrigins === '*' ? '*' : [...config.corsOrigins],
      methods: ['GET', 'HEAD', 'OPTIONS'],
      allowedHeaders: ['Range', 'If-Range', 'If-None-Match', 'Content-Type'],
      // Players read these to drive buffering and seeking.
      exposedHeaders: ['Content-Range', 'Content-Length', 'Accept-Ranges', 'ETag'],
      maxAge: 86400,
    }),
  );
  if (config.env !== 'test') {
    app.use(
      pinoHttp({
        logger,
        // Range requests are chatty; keep the log readable.
        customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
        serializers: {
          req: (req: { method: string; url: string; headers: Record<string, string> }) => ({
            method: req.method,
            url: req.url,
            range: req.headers['range'],
          }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
      }),
    );
  }

  const baseUrlOf = (req: Request): string => config.publicBaseUrl ?? `${req.protocol}://${req.get('host')}`;

  // --- Services ---------------------------------------------------------------------------
  const videoService = new VideoService(videoRepository);
  const mediaSender = new MediaSender(storage);

  // --- Modules ----------------------------------------------------------------------------
  app.get('/', (req, res) => {
    res.json({
      name: 'angular-video-player-backend',
      endpoints: { health: '/health', videos: `${baseUrlOf(req)}/api/v1/videos` },
    });
  });
  app.use('/health', createHealthRouter());
  app.use('/api/v1/videos', createVideoRouter({ videos: videoService, sender: mediaSender, baseUrlOf }));
  // app.use('/api/v1/live', createLiveRouter(...));   <- future module

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
}
