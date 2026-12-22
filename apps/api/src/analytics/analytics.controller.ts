import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { IsDateString } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { AnalyticsService } from './analytics.service';

class AnalyticsRangeDto {
  @IsDateString() from!: string;
  @IsDateString() to!: string;
}

@Controller('api/v1/organizations/:organizationId/analytics')
@UseGuards(AuthGuard, OrganizationGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('summary')
  @RequirePermission('analytics.read')
  summary(@Req() request: ScopedRequest, @Query() query: AnalyticsRangeDto) {
    return this.analytics.summary(request.membership.organizationId, query.from, query.to);
  }
}
