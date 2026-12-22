import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [BillingController],
  providers: [OrganizationGuard, BillingService],
})
export class BillingModule {}
