import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { OrganizationGuard } from '../organizations/organization.guard';
import { AiAssistantService } from './ai-assistant.service';
import { AiController } from './ai.controller';
import { KnowledgeRagService } from './knowledge-rag.service';
import { AiEmbeddingWorker } from './ai-embedding.worker';
import { StaffReviewService } from './staff-review.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AiController],
  providers: [
    OrganizationGuard,
    KnowledgeRagService,
    AiAssistantService,
    AiEmbeddingWorker,
    StaffReviewService,
  ],
  exports: [KnowledgeRagService],
})
export class AiModule {}
