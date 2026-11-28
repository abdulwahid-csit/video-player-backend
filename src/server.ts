import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createLogger } from './core/logger.js';
import { JsonFileVideoRepository } from './modules/videos/video.repository.js';
import { LocalMediaStorage } from './storage/local-storage.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  const videoRepository = await JsonFileVideoRepository.load(config.catalogFile);
  const storage = new LocalMediaStorage(config.mediaRoot);
  const app = createApp({ config, logger, storage, videoRepository });
  const videoCount = (await videoRepository.list()).length;

  const server = app.listen(config.port, config.host, () => {
    logger.info(
      { port: config.port, mediaRoot: config.mediaRoot, videos: videoCount },
      `Media server ready: http://localhost:${config.port}/api/v1/videos`,
    );
  });
  // Long video downloads on slow links must not be cut off by the default request timeout.
  server.requestTimeout = 0;
  server.keepAliveTimeout = 65_000;

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    // Active video streams can last minutes; don't wait for them forever.
    setTimeout(() => {
      server.closeAllConnections();
      process.exit(0);
    }, 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
