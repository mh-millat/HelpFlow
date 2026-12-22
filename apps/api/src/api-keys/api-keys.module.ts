import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { ApiKeysController } from './api-keys.controller';
import { ApiKeysService } from './api-keys.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ApiKeysController],
  providers: [OrganizationGuard, ApiKeysService],
})
export class ApiKeysModule {}
