import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { RedisModule } from '../redis/redis.module';
import { OrganizationGuard } from './organization.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { CustomRolesService } from './custom-roles.service';
import { OrganizationSecurityService } from './organization-security.service';
import { OrganizationDomainService } from './organization-domain.service';
import { OrganizationOidcService } from './organization-oidc.service';
import { OidcController } from './oidc.controller';
import { OriginGuard } from '../auth/origin.guard';
import { OrganizationDeletionService } from './organization-deletion.service';
import { KnowledgeModule } from '../knowledge/knowledge.module';

@Module({
  imports: [AuthModule, DatabaseModule, RedisModule, KnowledgeModule],
  controllers: [OrganizationsController, OidcController],
  providers: [
    OrganizationsService,
    CustomRolesService,
    OrganizationSecurityService,
    OrganizationDomainService,
    OrganizationOidcService,
    OrganizationDeletionService,
    OriginGuard,
    OrganizationGuard,
  ],
})
export class OrganizationsModule {}
