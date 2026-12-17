import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: string[];
  path: string;
  timestamp: string;
}

/** Every error leaves the API in the same shape, whatever threw it. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const { message, details } = describe(exception);

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} failed`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ApiErrorBody = {
      statusCode: status,
      error: reasonPhrase(status),
      message: status >= 500 ? 'Something went wrong on our side' : message,
      ...(details?.length ? { details } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    };
    response.status(status).json(body);
  }
}

const describe = (exception: unknown): { message: string; details?: string[] } => {
  if (!(exception instanceof HttpException)) return { message: 'Internal server error' };

  const res = exception.getResponse();
  if (typeof res === 'string') return { message: res };

  const { message, details } = res as { message?: string | string[]; details?: string[] };
  if (Array.isArray(message)) return { message: 'Validation failed', details: message };
  return { message: message ?? exception.message, details };
};

/** 404 -> "Not Found", matching the standard HTTP reason phrases. */
const reasonPhrase = (status: number): string =>
  (HttpStatus[status] ?? 'ERROR')
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');
