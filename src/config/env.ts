import path from 'node:path';
import { z } from 'zod';

/**
 * Environment configuration, validated once at startup. Every other module receives an
 * `AppConfig` instead of reading `process.env`, which keeps the app testable.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGINS: z.string().default('*'),
  PUBLIC_BASE_URL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().replace(/\/+$/, '') : undefined))
    .pipe(z.url().optional()),
  MEDIA_ROOT: z.string().default('./media'),
  CATALOG_FILE: z.string().default('./data/videos.json'),
});

export interface AppConfig {
  readonly env: 'development' | 'production' | 'test';
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  /** `'*'` or an explicit allow-list of origins. */
  readonly corsOrigins: '*' | readonly string[];
  /** Absolute base URL used in API responses; derived from the request when undefined. */
  readonly publicBaseUrl: string | undefined;
  /** Absolute path of the media root (videos, posters, later HLS segments...). */
  readonly mediaRoot: string;
  /** Absolute path of the JSON video catalog. */
  readonly catalogFile: string;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const e = parsed.data;
  const origins = e.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    env: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    corsOrigins: origins.length === 0 || origins.includes('*') ? '*' : origins,
    publicBaseUrl: e.PUBLIC_BASE_URL,
    mediaRoot: path.resolve(e.MEDIA_ROOT),
    catalogFile: path.resolve(e.CATALOG_FILE),
  };
}
