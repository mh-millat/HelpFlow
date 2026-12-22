import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { AgentRoutingProfileDto, SlaPolicyDto, SlaSettingsDto } from './sla.dto';
import { SlaService } from './sla.service';

@Controller('api/v1/organizations/:organizationId/sla')
@UseGuards(AuthGuard, OrganizationGuard)
export class SlaController {
  constructor(private readonly sla: SlaService) {}

  @Get('settings')
  @RequirePermission('sla.read')
  settings(@Req() request: ScopedRequest) {
    return this.sla.getSettings(request.membership.organizationId);
  }

  @Put('settings')
  @RequirePermission('sla.manage')
  updateSettings(@Req() request: ScopedRequest, @Body() body: SlaSettingsDto) {
    return this.sla.updateSettings(request.membership.organizationId, body);
  }

  @Get('policies')
  @RequirePermission('sla.read')
  policies(@Req() request: ScopedRequest) {
    return this.sla.policies(request.membership.organizationId);
  }

  @Post('policies')
  @RequirePermission('sla.manage')
  createPolicy(@Req() request: ScopedRequest, @Body() body: SlaPolicyDto) {
    return this.sla.createPolicy(request.membership.organizationId, body);
  }

  @Get('tickets')
  @RequirePermission('sla.read')
  tickets(@Req() request: ScopedRequest) {
    return this.sla.list(request.membership.organizationId);
  }

  @Post('routing/:ticketId/assign')
  @RequirePermission('support.assign')
  assign(@Req() request: ScopedRequest, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.sla.assignNext(request.membership.organizationId, ticketId);
  }

  @Get('routing/profiles')
  @RequirePermission('sla.read')
  profiles(@Req() request: ScopedRequest) {
    return this.sla.routingProfiles(request.membership.organizationId);
  }

  @Put('routing/profiles/:userId')
  @RequirePermission('sla.manage')
  profile(
    @Req() request: ScopedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: AgentRoutingProfileDto,
  ) {
    return this.sla.saveRoutingProfile(request.membership.organizationId, userId, body);
  }
}
