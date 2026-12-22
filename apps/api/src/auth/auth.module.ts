import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { RedisModule } from '../redis/redis.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { DevelopmentEmailSink, EmailSender } from './email-sender';
import { OriginGuard } from './origin.guard';

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthGuard,
    OriginGuard,
    DevelopmentEmailSink,
    { provide: EmailSender, useExisting: DevelopmentEmailSink },
  ],
  exports: [AuthGuard, AuthService, EmailSender],
})
export class AuthModule {}
