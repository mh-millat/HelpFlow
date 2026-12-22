import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message = status >= 500 ? 'An unexpected error occurred.' : this.publicMessage(exception);

    if (status >= 500) {
      this.logger.error('Unhandled API exception');
    }

    response.status(status).json({
      statusCode: status,
      code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message,
      path: request.path,
      timestamp: new Date().toISOString(),
    });
  }

  private publicMessage(exception: unknown): string {
    if (!(exception instanceof HttpException)) return 'The request could not be completed.';
    const response = exception.getResponse();
    if (typeof response === 'string') return response;
    if (typeof response === 'object' && response !== null && 'message' in response) {
      const value = response.message;
      return Array.isArray(value) ? value.join('; ') : String(value);
    }
    return exception.message;
  }
}
