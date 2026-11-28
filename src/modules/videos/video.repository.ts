import { readFile } from 'node:fs/promises';
import { CatalogSchema, type VideoRecord } from './video.model.js';

/** Read access to the video catalog. Swap the JSON implementation for a database later. */
export interface VideoRepository {
  list(): Promise<readonly VideoRecord[]>;
  findById(id: string): Promise<VideoRecord | null>;
}

/** Catalog backed by a JSON file, validated and loaded into memory at startup. */
export class JsonFileVideoRepository implements VideoRepository {
  private constructor(private readonly videos: readonly VideoRecord[]) {}

  static async load(file: string): Promise<JsonFileVideoRepository> {
    const raw = JSON.parse(await readFile(file, 'utf8')) as unknown;
    const parsed = CatalogSchema.safeParse(raw);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid video catalog ${file}:\n${issues}`);
    }
    return new JsonFileVideoRepository(parsed.data.videos);
  }

  async list(): Promise<readonly VideoRecord[]> {
    return this.videos;
  }

  async findById(id: string): Promise<VideoRecord | null> {
    return this.videos.find((v) => v.id === id) ?? null;
  }
}
