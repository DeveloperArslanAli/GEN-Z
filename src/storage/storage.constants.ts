import { MediaType } from '@prisma/client';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export interface AllowedMediaRule {
  mimeTypes: readonly string[];
  mediaType: MediaType;
  maxBytes: number;
  contentType: string;
}

export const ALLOWED_MEDIA_MAP: Record<string, AllowedMediaRule> = {
  '.jpg': {
    mimeTypes: ['image/jpeg'],
    mediaType: MediaType.IMAGE,
    maxBytes: MAX_IMAGE_BYTES,
    contentType: 'image/jpeg',
  },
  '.jpeg': {
    mimeTypes: ['image/jpeg'],
    mediaType: MediaType.IMAGE,
    maxBytes: MAX_IMAGE_BYTES,
    contentType: 'image/jpeg',
  },
  '.png': {
    mimeTypes: ['image/png'],
    mediaType: MediaType.IMAGE,
    maxBytes: MAX_IMAGE_BYTES,
    contentType: 'image/png',
  },
  '.webp': {
    mimeTypes: ['image/webp'],
    mediaType: MediaType.IMAGE,
    maxBytes: MAX_IMAGE_BYTES,
    contentType: 'image/webp',
  },
  '.mp4': {
    mimeTypes: ['video/mp4'],
    mediaType: MediaType.VIDEO,
    maxBytes: MAX_VIDEO_BYTES,
    contentType: 'video/mp4',
  },
  '.webm': {
    mimeTypes: ['video/webm'],
    mediaType: MediaType.VIDEO,
    maxBytes: MAX_VIDEO_BYTES,
    contentType: 'video/webm',
  },
};

export const BLOCKED_EXTENSIONS = new Set<string>([
  '.svg',
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.php',
  '.sh',
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
]);

export const SAFE_UUID_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm)$/i;
