import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Request, Response } from 'express';
import { sanitizeNextPath } from '../helpers/url.helper';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

@Catch()
export class HtmlOrJsonExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & { user?: AuthenticatedUser }>();
    const response = ctx.getResponse<Response>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse = isHttpException
      ? exception.getResponse()
      : { message: 'Internal server error' };

    let message: string | string[] = 'An error occurred';
    let errorName = 'Error';

    if (typeof exceptionResponse === 'string') {
      message = exceptionResponse;
      errorName = exception instanceof HttpException ? exception.name : errorName;
    } else if (
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null
    ) {
      const body = exceptionResponse as Record<string, unknown>;
      if (
        typeof body.message === 'string' ||
        Array.isArray(body.message)
      ) {
        message = body.message as string | string[];
      }
      if (typeof body.error === 'string') {
        errorName = body.error;
      } else if (isHttpException) {
        errorName = exception.name;
      }
    }

    const isApiOrMedia =
      request.path.startsWith('/api/') || request.path.startsWith('/uploads/');
    const acceptHeader = String(request.headers.accept ?? '');
    const prefersJsonOnly =
      acceptHeader.includes('application/json') &&
      !acceptHeader.includes('text/html');

    if (!isApiOrMedia && !prefersJsonOnly) {
      if (status === HttpStatus.UNAUTHORIZED) {
        const nextPath = sanitizeNextPath(request.originalUrl, '/');
        const loginUrl = `/login?next=${encodeURIComponent(nextPath)}`;
        response.status(HttpStatus.UNAUTHORIZED).render('auth/unauthorized', {
          pageTitle: 'Sign In Required',
          nextPath,
          loginUrl,
          currentUser: request.user ?? null,
        });
        return;
      }

      if (status === HttpStatus.FORBIDDEN) {
        const returnUrl =
          request.user?.role === Role.TUTOR ? '/tutor' : '/';
        const returnLabel =
          request.user?.role === Role.TUTOR
            ? 'Return to Tutor Portal'
            : 'Return to Home';
        response.status(HttpStatus.FORBIDDEN).render('auth/forbidden', {
          pageTitle: 'Access Denied (403)',
          returnUrl,
          returnLabel,
          currentUser: request.user ?? null,
        });
        return;
      }
    }

    response.status(status).json({
      statusCode: status,
      message,
      error: errorName,
    });
  }
}
