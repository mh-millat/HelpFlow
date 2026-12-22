import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ChannelsController],
  providers: [OrganizationGuard, ChannelsService],
})
export class ChannelsModule {}
