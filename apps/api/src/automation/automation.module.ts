import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { AutomationController } from './automation.controller';
import { AutomationService } from './automation.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AutomationController],
  providers: [OrganizationGuard, AutomationService],
  exports: [AutomationService],
})
export class AutomationModule {}
