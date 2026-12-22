import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [WebhooksController],
  providers: [OrganizationGuard, WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
