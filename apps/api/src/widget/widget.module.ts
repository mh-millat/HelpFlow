import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { RedisModule } from '../redis/redis.module';
import { AutomationModule } from '../automation/automation.module';
import { SlaModule } from '../sla/sla.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { WidgetController } from './widget.controller';
import { WidgetService } from './widget.service';

@Module({
  imports: [DatabaseModule, RedisModule, AutomationModule, SlaModule, RealtimeModule],
  controllers: [WidgetController],
  providers: [WidgetService],
  exports: [WidgetService],
})
export class WidgetModule {}
