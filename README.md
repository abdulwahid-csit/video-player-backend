# angular-video-player-backend

A small, modular media backend for the Angular video player. It has a video catalog API and
streams video with HTTP Range support, so seeking works, along with CORS, ETags and HEAD requests.

## Quick start

```bash
npm install
cp .env.example .env      # optional
npm run dev               # http://localhost:4000 (auto-reload)
npm test                  # unit + integration tests
npm run build && npm start
```

## API

| Method   | Path                          | Description                                  |
| -------- | ----------------------------- | -------------------------------------------- |
| GET      | `/health`                     | Liveness probe `{ status: "ok" }`            |
| GET      | `/api/v1/videos`              | `{ data: VideoDto[], total }`                |
| GET      | `/api/v1/videos/:id`          | `{ data: VideoDto }`                         |
| GET/HEAD | `/api/v1/videos/:id/stream`   | Video bytes (200 / 206 / 304 / 416)          |
| GET/HEAD | `/api/v1/videos/:id/poster`   | Poster image                                 |

Errors always look like `{ "error": { "code": "NOT_FOUND", "message": "..." } }`.

```jsonc
// VideoDto
{
  "id": "shah",
  "title": "Shah",
  "kind": "vod",
  "durationSec": 348.92,
  "mimeType": "video/mp4",
  "streamUrl": "https://<host>/api/v1/videos/shah/stream",  // pass this to the player
  "posterUrl": "https://<host>/api/v1/videos/shah/poster"
}
```

## Architecture

```
src/
  server.ts                  bootstrap: config → logger → repository/storage → app → listen, graceful shutdown
  app.ts                     composition root: middleware + mounts feature modules
  config/env.ts              env vars validated with zod → typed AppConfig
  core/                      AppError hierarchy, logger
  middleware/                404 + central JSON error handler
  storage/
    media-storage.ts         MediaStorage interface (stat + ranged read stream)
    local-storage.ts         local disk implementation, path-traversal safe
  modules/
    health/                  GET /health
    videos/                  model (zod schema + DTO) → repository → service → routes
    streaming/               Range parsing + MediaSender (206/304/416, HEAD, abort handling)
data/videos.json             the catalog
media/videos, media/posters  the files (keys in the catalog are relative to media/)
```

Rules that keep it easy to grow:

- Routes never touch the file system or `process.env`. They get their services injected
  (`createApp(deps)`), which is also how the tests run the app against a temporary folder.
- `MediaStorage` and `VideoRepository` are interfaces. To move videos to S3 or Cloudflare R2, add
  an `S3MediaStorage`. To move the catalog to a database, add a `PostgresVideoRepository`.
  Then change one line in `server.ts`.
- Each feature is a folder in `src/modules/` that exports a router factory, mounted in `app.ts`.

### Adding a video

1. Make the MP4 web-friendly. This remuxes it without re-encoding, so there's no quality loss:
   `ffmpeg -i in.mp4 -c copy -movflags +faststart media/videos/my-video.mp4`
2. Optionally extract a poster:
   `ffmpeg -ss 5 -i media/videos/my-video.mp4 -frames:v 1 media/posters/my-video.jpg`
3. Add an entry to `data/videos.json`:

```json
{
  "id": "my-video",
  "title": "My video",
  "source": { "type": "file", "key": "videos/my-video.mp4", "mimeType": "video/mp4" },
  "poster": { "type": "file", "key": "posters/my-video.jpg", "mimeType": "image/jpeg" }
}
```

To list a video hosted elsewhere, such as a public HLS/DASH test stream, use
`"source": { "type": "url", "url": "https://.../master.m3u8", "mimeType": "application/x-mpegURL" }`.
The API returns that URL as `streamUrl` as is.

### Planned extensions

- **HLS/DASH VOD you host yourself:** a `modules/hls` router that serves `media/hls/<id>/**` through
  `MediaSender`, with `application/vnd.apple.mpegurl` and `video/mp2t` / `video/mp4` content types.
- **Live streaming:** a `modules/live` module. Ingest with ffmpeg pushing to RTMP, or run ffmpeg
  as a child process that writes a rolling HLS window. Serve the playlist with `Cache-Control: no-cache`.
  Free hosts sleep and cap bandwidth, so live tests are better run locally or on a small VPS.

## Deploying for free (Render)

1. Push this folder to a GitHub repository. `media/videos/shah.mp4` is about 40 MB, which is under
   GitHub's 100 MB per-file limit. Use object storage for larger files.
2. On render.com, go to **New → Blueprint** and pick the repo. It reads `render.yaml`.
   Or create a **Web Service** with build `npm ci && npm run build` and start `npm start`.
3. Open `https://<your-service>.onrender.com/api/v1/videos`.

Free-tier caveats: the service sleeps after about 15 minutes idle, so the first request takes
30–60 s, and outbound bandwidth is capped each month. That's fine for testing.

`Dockerfile` works on any container host (Koyeb, Fly.io, a VPS).

### Environment

| Var               | Default              | Notes                                                       |
| ----------------- | -------------------- | ----------------------------------------------------------- |
| `PORT`            | `4000`               | Hosts set this automatically                                 |
| `CORS_ORIGINS`    | `*`                  | Comma-separated allow-list, e.g. `https://my-player.app`    |
| `PUBLIC_BASE_URL` | derived from request | Force the host used in `streamUrl` / `posterUrl`             |
| `MEDIA_ROOT`      | `./media`            |                                                             |
| `CATALOG_FILE`    | `./data/videos.json` |                                                             |
| `LOG_LEVEL`       | `info`               |                                                             |

## Using it from the Angular player

Fetch `GET /api/v1/videos` and pass each item's `streamUrl` and `posterUrl` to the player, for example
`{ url: v.streamUrl, title: v.title }` for `<vp-player-slot [source]>`.
