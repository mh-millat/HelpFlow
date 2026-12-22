import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { NotificationsController, TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [TeamsController, NotificationsController],
  providers: [OrganizationGuard, TeamsService],
  exports: [TeamsService],
})
export class TeamsModule {}
