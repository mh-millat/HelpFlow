import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { AiAssistantService } from './ai-assistant.service';
import { AskAiDto, CreateAiSessionDto, ReviewAiSuggestionDto, UpdateAiConfigDto } from './ai.dto';
import { AiReviewFeature, AiReviewStatus } from '../generated/prisma/enums';
import { StaffReviewService } from './staff-review.service';

@Controller('api/v1/organizations/:organizationId/ai')
@UseGuards(AuthGuard, OrganizationGuard)
export class AiController {
  constructor(
    private readonly assistant: AiAssistantService,
    private readonly staffReview: StaffReviewService,
  ) {}

  @Get('reviews')
  @RequirePermission('ai.use')
  listReviews(
    @Req() request: ScopedRequest,
    @Query('status', new ParseEnumPipe(AiReviewStatus, { optional: true })) status?: AiReviewStatus,
  ) {
    return this.staffReview.list(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      status,
    );
  }

  @Post('reviews/tickets/:ticketId/:feature')
  @RequirePermission('ai.use')
  createTicketReview(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('feature', new ParseEnumPipe(AiReviewFeature)) feature: AiReviewFeature,
  ) {
    return this.staffReview.create(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      feature,
      ticketId,
    );
  }

  @Post('reviews/report-insight')
  @RequirePermission('analytics.read')
  createReportInsight(@Req() request: ScopedRequest) {
    return this.staffReview.create(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      AiReviewFeature.REPORT_INSIGHT,
    );
  }

  @Patch('reviews/:suggestionId')
  @RequirePermission('ai.use')
  reviewSuggestion(
    @Req() request: ScopedRequest,
    @Param('suggestionId', ParseUUIDPipe) suggestionId: string,
    @Body() body: ReviewAiSuggestionDto,
  ) {
    return this.staffReview.review(
      request.membership.organizationId,
      suggestionId,
      request.user.id,
      request.membership.role,
      body.status,
    );
  }

  @Get('config')
  @RequirePermission('ai.use')
  config(@Req() request: ScopedRequest) {
    return this.assistant.config(request.membership.organizationId);
  }

  @Patch('config')
  @RequirePermission('ai.manage')
  updateConfig(@Req() request: ScopedRequest, @Body() body: UpdateAiConfigDto) {
    return this.assistant.updateConfig(request.membership.organizationId, body);
  }

  @Get('usage')
  @RequirePermission('ai.manage')
  usage(@Req() request: ScopedRequest) {
    return this.assistant.usage(request.membership.organizationId);
  }

  @Get('sessions')
  @RequirePermission('ai.use')
  sessions(@Req() request: ScopedRequest) {
    return this.assistant.sessions(request.membership.organizationId, request.user.id);
  }

  @Post('sessions')
  @RequirePermission('ai.use')
  createSession(@Req() request: ScopedRequest, @Body() body: CreateAiSessionDto) {
    return this.assistant.createSession(
      request.membership.organizationId,
      request.user.id,
      body.title,
    );
  }

  @Get('sessions/:sessionId/messages')
  @RequirePermission('ai.use')
  messages(@Req() request: ScopedRequest, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.assistant.messages(request.membership.organizationId, request.user.id, sessionId);
  }

  @Post('sessions/:sessionId/messages')
  @RequirePermission('ai.use')
  ask(
    @Req() request: ScopedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: AskAiDto,
  ) {
    return this.assistant.ask(
      request.membership.organizationId,
      request.user.id,
      sessionId,
      body.message,
    );
  }

  @Post('sessions/:sessionId/summary')
  @RequirePermission('ai.use')
  summarize(@Req() request: ScopedRequest, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.assistant.summarize(request.membership.organizationId, request.user.id, sessionId);
  }

  @Delete('sessions/:sessionId')
  @RequirePermission('ai.use')
  removeSession(
    @Req() request: ScopedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.assistant.deleteSession(
      request.membership.organizationId,
      request.user.id,
      sessionId,
    );
  }
}
