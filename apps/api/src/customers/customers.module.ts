import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [CustomersController],
  providers: [CustomersService, OrganizationGuard],
})
export class CustomersModule {}
