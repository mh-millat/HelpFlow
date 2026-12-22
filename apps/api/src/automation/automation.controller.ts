import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { AutomationDryRunDto, AutomationRuleDto, AutomationRulePatchDto } from './automation.dto';
import { AutomationService } from './automation.service';

@Controller('api/v1/organizations/:organizationId/automation/rules')
@UseGuards(AuthGuard, OrganizationGuard)
export class AutomationController {
  constructor(private readonly automation: AutomationService) {}

  @Get()
  @RequirePermission('automation.read')
  list(@Req() request: ScopedRequest) {
    return this.automation.list(request.membership.organizationId);
  }

  @Post()
  @RequirePermission('automation.manage')
  create(@Req() request: ScopedRequest, @Body() body: AutomationRuleDto) {
    return this.automation.create(request.membership.organizationId, body as never);
  }

  @Patch(':ruleId')
  @RequirePermission('automation.manage')
  update(
    @Req() request: ScopedRequest,
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body() body: AutomationRulePatchDto,
  ) {
    return this.automation.update(request.membership.organizationId, ruleId, body as never);
  }

  @Get(':ruleId/executions')
  @RequirePermission('automation.read')
  executions(@Req() request: ScopedRequest, @Param('ruleId', ParseUUIDPipe) ruleId: string) {
    return this.automation.executions(request.membership.organizationId, ruleId);
  }

  @Get(':ruleId/versions')
  @RequirePermission('automation.read')
  versions(@Req() request: ScopedRequest, @Param('ruleId', ParseUUIDPipe) ruleId: string) {
    return this.automation.versions(request.membership.organizationId, ruleId);
  }

  @Post('executions/:executionId/retry')
  @RequirePermission('automation.manage')
  retry(@Req() request: ScopedRequest, @Param('executionId', ParseUUIDPipe) executionId: string) {
    return this.automation.retry(request.membership.organizationId, executionId);
  }

  @Post(':ruleId/dry-run')
  @RequirePermission('automation.manage')
  dryRun(
    @Req() request: ScopedRequest,
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body() body: AutomationDryRunDto,
  ) {
    return this.automation.dryRun(request.membership.organizationId, ruleId, body.ticketId);
  }
}
