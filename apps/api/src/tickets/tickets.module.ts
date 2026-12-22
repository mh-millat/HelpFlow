import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { AutomationModule } from '../automation/automation.module';
import { SlaModule } from '../sla/sla.module';
import { TeamsModule } from '../teams/teams.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { CoBrowsingService } from './co-browsing.service';
import { TicketAttachmentsService } from './ticket-attachments.service';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [
    AuthModule,
    DatabaseModule,
    AutomationModule,
    SlaModule,
    TeamsModule,
    WebhooksModule,
    RealtimeModule,
  ],
  controllers: [TicketsController],
  providers: [OrganizationGuard, TicketsService, CoBrowsingService, TicketAttachmentsService],
})
export class TicketsModule {}
