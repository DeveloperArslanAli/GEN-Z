import {
  Controller,
  Get,
  HttpStatus,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';
import * as fs from 'fs';
import { Public } from '../common/decorators/public.decorator';
import { StorageService } from './storage.service';

@Controller('uploads/projects')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Public()
  @Get(':filename')
  async serveMedia(
    @Param('filename') filename: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { filePath, contentType } =
      this.storageService.resolveSafeFilePath(filename);

    let stats: fs.Stats;
    try {
      stats = await fs.promises.stat(filePath);
      if (!stats.isFile()) {
        throw new NotFoundException('Media file not found.');
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Media file not found.');
      }
      throw err;
    }

    const fileSize = stats.size;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');

    const rangeHeader = req.headers.range;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const rangeSpec = rangeHeader.slice('bytes='.length).split(',')[0].trim();
      const parts = rangeSpec.split('-');
      if (parts.length !== 2) {
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
        return;
      }
      const [rawStart, rawEnd] = parts;

      let start: number;
      let end: number;

      if (rawStart === '' && rawEnd !== '') {
        if (!/^\d+$/.test(rawEnd)) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
          return;
        }
        const suffixLength = Number.parseInt(rawEnd, 10);
        if (Number.isNaN(suffixLength) || suffixLength <= 0) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
          return;
        }
        start = Math.max(0, fileSize - suffixLength);
        end = fileSize - 1;
      } else {
        if (
          !/^\d+$/.test(rawStart) ||
          (rawEnd !== '' && !/^\d+$/.test(rawEnd))
        ) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
          return;
        }
        start = Number.parseInt(rawStart, 10);
        end = rawEnd === '' ? fileSize - 1 : Number.parseInt(rawEnd, 10);
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= fileSize ||
        start > end
      ) {
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', chunkSize);
      this.pipeFileStream(fs.createReadStream(filePath, { start, end }), res);
      return;
    }

    res.status(HttpStatus.OK);
    res.setHeader('Content-Length', fileSize);
    this.pipeFileStream(fs.createReadStream(filePath), res);
  }

  private pipeFileStream(stream: fs.ReadStream, res: Response): void {
    stream.on('error', () => {
      stream.destroy();
      if (!res.headersSent) {
        res.status(HttpStatus.INTERNAL_SERVER_ERROR).end();
      } else if (!res.writableEnded) {
        res.destroy();
      }
    });
    res.on('close', () => {
      if (!stream.destroyed) {
        stream.destroy();
      }
    });
    stream.pipe(res);
  }
}
