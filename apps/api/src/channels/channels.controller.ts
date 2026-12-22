import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { ChannelsService } from './channels.service';

@Controller('api/v1/organizations/:organizationId/channels')
@UseGuards(AuthGuard, OrganizationGuard)
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  @Get()
  @RequirePermission('channels.read')
  list(@Req() request: ScopedRequest) {
    return this.channels.list(request.membership.organizationId);
  }
}
