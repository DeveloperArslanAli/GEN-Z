import {
  BadRequestException,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MediaType } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import { diskStorage, Options as MulterOptions } from 'multer';
import * as path from 'path';
import {
  ALLOWED_MEDIA_MAP,
  AllowedMediaRule,
  BLOCKED_EXTENSIONS,
  MAX_VIDEO_BYTES,
  SAFE_UUID_FILENAME_REGEX,
} from './storage.constants';

export interface ValidatedMediaFile {
  mediaType: MediaType;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  publicUrl: string;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly uploadDir: string;

  constructor(private readonly configService: ConfigService) {
    const rawDir = process.env.VERCEL
      ? '/tmp/uploads/projects'
      : this.configService.get<string>('UPLOAD_DIR') || './uploads/projects';
    this.uploadDir = path.resolve(process.cwd(), rawDir);
  }

  onModuleInit(): void {
    try {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    } catch {
      // Ignore on read-only serverless filesystems
    }
  }

  getUploadDir(): string {
    return this.uploadDir;
  }

  validateExtensionAndMime(
    originalName: string,
    mimeType: string,
  ): { ext: string; rule: AllowedMediaRule } {
    const ext = path.extname(originalName).toLowerCase();
    const normalizedMime = (mimeType || '').toLowerCase().trim();

    if (BLOCKED_EXTENSIONS.has(ext) || normalizedMime === 'image/svg+xml') {
      throw new BadRequestException(
        `File type "${ext || normalizedMime}" is blocked for security reasons.`,
      );
    }

    const rule = ALLOWED_MEDIA_MAP[ext];
    if (!rule || !rule.mimeTypes.includes(normalizedMime)) {
      throw new BadRequestException(
        `Unsupported media file type (${ext || 'unknown'} / ${normalizedMime || 'unknown'}). Allowed: jpg, jpeg, png, webp, mp4, webm.`,
      );
    }

    return { ext, rule };
  }

  getMulterOptions(): MulterOptions {
    return {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          fs.mkdirSync(this.uploadDir, { recursive: true });
          cb(null, this.uploadDir);
        },
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname).toLowerCase();
          cb(null, `${randomUUID()}${ext}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        try {
          this.validateExtensionAndMime(file.originalname, file.mimetype);
          cb(null, true);
        } catch (err) {
          cb(err as Error);
        }
      },
      limits: {
        fileSize: MAX_VIDEO_BYTES,
      },
    };
  }

  async validateMagicAndSize(
    file: Express.Multer.File,
  ): Promise<ValidatedMediaFile> {
    if (!file) {
      throw new BadRequestException('No media file was provided.');
    }

    const { ext, rule } = this.validateExtensionAndMime(
      file.originalname,
      file.mimetype,
    );

    if (file.size <= 0 || file.size > rule.maxBytes) {
      await this.unlinkPathSafe(file.path);
      throw new BadRequestException(
        `File size exceeds limit (${Math.round(rule.maxBytes / (1024 * 1024))} MB) or file is empty.`,
      );
    }

    const header = await this.readHeaderBytes(file.path, 16);
    if (!this.matchesMagicSignature(ext, header)) {
      await this.unlinkPathSafe(file.path);
      throw new BadRequestException(
        'Uploaded file content does not match its declared media format.',
      );
    }

    const sanitizedOriginal = this.sanitizeOriginalName(file.originalname);

    return {
      mediaType: rule.mediaType,
      fileName: file.filename,
      originalName: sanitizedOriginal,
      mimeType: rule.contentType,
      sizeBytes: file.size,
      publicUrl: `/uploads/projects/${file.filename}`,
    };
  }

  matchesMagicSignature(ext: string, header: Buffer): boolean {
    if (header.length < 4) {
      return false;
    }

    switch (ext) {
      case '.jpg':
      case '.jpeg':
        return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      case '.png':
        return (
          header.length >= 8 &&
          header
            .subarray(0, 8)
            .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        );
      case '.webp':
        return (
          header.length >= 12 &&
          header.subarray(0, 4).toString('ascii') === 'RIFF' &&
          header.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case '.mp4':
        return (
          header.length >= 8 &&
          header.subarray(4, 8).toString('ascii') === 'ftyp'
        );
      case '.webm':
        return (
          header[0] === 0x1a &&
          header[1] === 0x45 &&
          header[2] === 0xdf &&
          header[3] === 0xa3
        );
      default:
        return false;
    }
  }

  resolveSafeFilePath(filename: string): {
    filePath: string;
    contentType: string;
    ext: string;
  } {
    if (!filename || !SAFE_UUID_FILENAME_REGEX.test(filename)) {
      throw new BadRequestException('Invalid media filename.');
    }

    const resolved = path.resolve(this.uploadDir, filename);
    const dirPrefix = this.uploadDir.endsWith(path.sep)
      ? this.uploadDir
      : this.uploadDir + path.sep;

    if (!resolved.startsWith(dirPrefix)) {
      throw new BadRequestException('Path traversal attempt rejected.');
    }

    const ext = path.extname(filename).toLowerCase();
    const rule = ALLOWED_MEDIA_MAP[ext];
    if (!rule) {
      throw new BadRequestException('Unsupported media extension.');
    }

    return {
      filePath: resolved,
      contentType: rule.contentType,
      ext,
    };
  }

  async deleteFile(filename: string): Promise<void> {
    if (!SAFE_UUID_FILENAME_REGEX.test(filename)) {
      return;
    }
    const { filePath } = this.resolveSafeFilePath(filename);
    await this.unlinkPathSafe(filePath);
  }

  sanitizeOriginalName(rawName: string): string {
    const base = path.basename(rawName || 'upload');
    const cleaned = base.replace(/[^\w.\-() ]+/g, '_').trim();
    return (cleaned || 'upload').slice(0, 200);
  }

  private async readHeaderBytes(
    filePath: string,
    byteCount: number,
  ): Promise<Buffer> {
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const buf = Buffer.alloc(byteCount);
      const { bytesRead } = await handle.read(buf, 0, byteCount, 0);
      return buf.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  private async unlinkPathSafe(filePath: string): Promise<void> {
    if (!filePath) return;
    try {
      await fs.promises.unlink(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }
}
