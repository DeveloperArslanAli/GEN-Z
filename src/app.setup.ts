import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import * as fs from 'fs';
import hbs = require('hbs');
import * as path from 'path';
import { HtmlOrJsonExceptionFilter } from './common/filters/http-exception.filter';

let helpersRegistered = false;

export function registerHbsHelpersAndPartials(): void {
  if (!helpersRegistered) {
    hbs.registerHelper('urlEncode', (value: unknown) =>
      encodeURIComponent(String(value ?? '')),
    );
    hbs.registerHelper('eq', (a: unknown, b: unknown) => a === b);
    hbs.registerHelper('or', (a: unknown, b: unknown) => Boolean(a || b));
    helpersRegistered = true;
  }

  const partialsDir = path.join(process.cwd(), 'views', 'partials');
  if (fs.existsSync(partialsDir)) {
    const files = fs.readdirSync(partialsDir);
    for (const file of files) {
      if (file.endsWith('.hbs')) {
        const partialName = file.slice(0, -'.hbs'.length);
        const partialContent = fs.readFileSync(
          path.join(partialsDir, file),
          'utf8',
        );
        hbs.registerPartial(partialName, partialContent);
      }
    }
  }
}

export function configureApp(app: NestExpressApplication): void {
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HtmlOrJsonExceptionFilter());

  app.useStaticAssets(path.join(process.cwd(), 'public'));
  app.setBaseViewsDir(path.join(process.cwd(), 'views'));
  app.setViewEngine('hbs');
  app.set('view options', { layout: 'layouts/main' });

  registerHbsHelpersAndPartials();
}
