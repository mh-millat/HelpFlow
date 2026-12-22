import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { SlaController } from './sla.controller';
import { SlaService } from './sla.service';
import { TeamsModule } from '../teams/teams.module';

@Module({
  imports: [AuthModule, DatabaseModule, TeamsModule],
  controllers: [SlaController],
  providers: [OrganizationGuard, SlaService],
  exports: [SlaService],
})
export class SlaModule {}
