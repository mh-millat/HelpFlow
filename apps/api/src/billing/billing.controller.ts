import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { BillingService } from './billing.service';

@Controller('api/v1/organizations/:organizationId/billing')
@UseGuards(AuthGuard, OrganizationGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('summary')
  @RequirePermission('billing.read')
  summary(@Req() request: ScopedRequest) {
    return this.billing.summary(request.membership.organizationId);
  }
}
