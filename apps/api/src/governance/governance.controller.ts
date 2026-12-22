import { Body, Controller, Get, Header, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { GovernanceService } from './governance.service';
import { AuditQueryDto, UpdateRetentionPolicyDto } from './governance.dto';

@Controller('api/v1/organizations/:organizationId/audit-events')
@UseGuards(AuthGuard, OrganizationGuard)
export class GovernanceController {
  constructor(private readonly governance: GovernanceService) {}
  @Get()
  @RequirePermission('audit.read')
  search(@Req() request: ScopedRequest, @Query() query: AuditQueryDto) {
    return this.governance.search(request.membership.organizationId, query);
  }
  @Get('retention')
  @RequirePermission('audit.read')
  retention(@Req() request: ScopedRequest) {
    return this.governance.retention(request.membership.organizationId);
  }
  @Patch('retention')
  @RequirePermission('organization.update')
  updateRetention(@Req() request: ScopedRequest, @Body() body: UpdateRetentionPolicyDto) {
    return this.governance.updateRetention(
      request.membership.organizationId,
      request.user.id,
      body,
    );
  }
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @RequirePermission('support.export')
  exportCsv(@Req() request: ScopedRequest, @Query() query: AuditQueryDto) {
    return this.governance.exportCsv(request.membership.organizationId, query);
  }
}
