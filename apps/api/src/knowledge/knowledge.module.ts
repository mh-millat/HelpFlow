import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { KnowledgeController, PublicKnowledgeController } from './knowledge.controller';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeSourceService } from './knowledge-source.service';
import { KnowledgeIndexWorker } from './knowledge-index.worker';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AuthModule, DatabaseModule, AiModule],
  controllers: [KnowledgeController, PublicKnowledgeController],
  providers: [OrganizationGuard, KnowledgeService, KnowledgeSourceService, KnowledgeIndexWorker],
  exports: [KnowledgeSourceService],
})
export class KnowledgeModule {}
