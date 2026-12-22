import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { GovernanceController } from './governance.controller';
import { GovernanceService } from './governance.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [GovernanceController],
  providers: [OrganizationGuard, GovernanceService],
})
export class GovernanceModule {}
