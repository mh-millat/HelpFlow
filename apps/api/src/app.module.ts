import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { CustomersModule } from './customers/customers.module';
import { TicketsModule } from './tickets/tickets.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { AiModule } from './ai/ai.module';
import { AutomationModule } from './automation/automation.module';
import { SlaModule } from './sla/sla.module';
import { TeamsModule } from './teams/teams.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BillingModule } from './billing/billing.module';
import { ChannelsModule } from './channels/channels.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { GovernanceModule } from './governance/governance.module';
import { WidgetModule } from './widget/widget.module';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    HealthModule,
    AuthModule,
    OrganizationsModule,
    CustomersModule,
    TicketsModule,
    KnowledgeModule,
    AiModule,
    AutomationModule,
    SlaModule,
    TeamsModule,
    AnalyticsModule,
    BillingModule,
    ChannelsModule,
    ApiKeysModule,
    WebhooksModule,
    GovernanceModule,
    WidgetModule,
  ],
})
export class AppModule {}
