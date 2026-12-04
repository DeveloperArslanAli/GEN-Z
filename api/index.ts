import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

let cachedHandler: ((req: Request, res: Response) => void) | null = null;

async function getHandler(): Promise<(req: Request, res: Response) => void> {
  if (cachedHandler) {
    return cachedHandler;
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);
  await app.init();

  cachedHandler = app.getHttpAdapter().getInstance() as (
    req: Request,
    res: Response,
  ) => void;
  return cachedHandler;
}

export default async function handler(
  req: Request,
  res: Response,
): Promise<void> {
  const expressHandler = await getHandler();
  expressHandler(req, res);
}
