import { z } from 'zod';

/**
 * Where a video's (or poster's) bytes come from:
 * - `file`: stored in our MediaStorage and streamed by this server (Range-enabled).
 * - `url`:  hosted elsewhere (public test streams, CDN, HLS/DASH manifests); we only list it.
 */
const MediaSourceSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('file'),
    key: z.string().min(1),
    mimeType: z.string().min(1),
  }),
  z.object({
    type: z.literal('url'),
    url: z.url(),
    mimeType: z.string().min(1),
  }),
]);

export const VideoRecordSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-_]*$/i, 'id must be URL-safe (letters, digits, - and _)'),
  title: z.string().min(1),
  description: z.string().default(''),
  durationSec: z.number().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  tags: z.array(z.string()).default([]),
  source: MediaSourceSchema,
  poster: MediaSourceSchema.optional(),
});

export const CatalogSchema = z
  .object({ videos: z.array(VideoRecordSchema) })
  .refine((c) => new Set(c.videos.map((v) => v.id)).size === c.videos.length, {
    message: 'Video ids must be unique',
  });

export type MediaSource = z.infer<typeof MediaSourceSchema>;
/** A video as stored in the catalog. */
export type VideoRecord = z.infer<typeof VideoRecordSchema>;

/** A video as returned by the API. Stable contract for the Angular player. */
export interface VideoDto {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly kind: 'vod';
  readonly durationSec: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly tags: readonly string[];
  readonly mimeType: string;
  /** Absolute URL to hand to the player's `source.url`. */
  readonly streamUrl: string;
  readonly posterUrl: string | null;
}
