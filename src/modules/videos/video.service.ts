import { NotFoundError } from '../../core/errors.js';
import type { MediaSource, VideoDto, VideoRecord } from './video.model.js';
import type { VideoRepository } from './video.repository.js';

/** Business logic of the catalog: lookup and mapping records to API DTOs. */
export class VideoService {
  constructor(private readonly repo: VideoRepository) {}

  async list(baseUrl: string): Promise<VideoDto[]> {
    const videos = await this.repo.list();
    return videos.map((v) => this.toDto(v, baseUrl));
  }

  async get(id: string, baseUrl: string): Promise<VideoDto> {
    return this.toDto(await this.require(id), baseUrl);
  }

  /** The record with `id`, or a 404. */
  async require(id: string): Promise<VideoRecord> {
    const video = await this.repo.findById(id);
    if (!video) throw new NotFoundError(`Video "${id}" not found`);
    return video;
  }

  private toDto(v: VideoRecord, baseUrl: string): VideoDto {
    const self = `${baseUrl}/api/v1/videos/${encodeURIComponent(v.id)}`;
    return {
      id: v.id,
      title: v.title,
      description: v.description,
      kind: 'vod',
      durationSec: v.durationSec ?? null,
      width: v.width ?? null,
      height: v.height ?? null,
      tags: v.tags,
      mimeType: v.source.mimeType,
      streamUrl: urlOf(v.source, `${self}/stream`),
      posterUrl: v.poster ? urlOf(v.poster, `${self}/poster`) : null,
    };
  }
}

/** Files are served by our own endpoint; external URLs are passed through. */
function urlOf(source: MediaSource, ownEndpoint: string): string {
  return source.type === 'url' ? source.url : ownEndpoint;
}
