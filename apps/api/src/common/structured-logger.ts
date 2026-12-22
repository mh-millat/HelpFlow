import type { LoggerService } from '@nestjs/common';

export class StructuredLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, _trace?: string, context?: string): void {
    this.write('error', message, context);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  fatal(message: unknown, context?: string): void {
    this.write('fatal', message, context);
  }

  private write(level: string, message: unknown, context?: string): void {
    const safeMessage = typeof message === 'string' ? message : '[structured event]';
    process.stdout.write(
      `${JSON.stringify({ timestamp: new Date().toISOString(), level, service: 'helpflow-api', context, message: safeMessage })}\n`,
    );
  }
}
