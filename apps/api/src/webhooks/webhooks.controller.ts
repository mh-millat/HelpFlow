import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { WebhooksService } from './webhooks.service';
import { CreateWebhookDto } from './webhooks.dto';

@Controller('api/v1/organizations/:organizationId/webhooks')
@UseGuards(AuthGuard, OrganizationGuard)
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}
  @Get()
  @RequirePermission('webhooks.manage')
  list(@Req() request: ScopedRequest) {
    return this.webhooks.list(request.membership.organizationId);
  }
  @Post()
  @RequirePermission('webhooks.manage')
  create(@Req() request: ScopedRequest, @Body() body: CreateWebhookDto) {
    return this.webhooks.create(
      request.membership.organizationId,
      body.name,
      body.endpointUrl,
      body.events,
    );
  }
  @Get(':subscriptionId/deliveries')
  @RequirePermission('webhooks.manage')
  deliveries(@Req() request: ScopedRequest, @Param('subscriptionId', ParseUUIDPipe) id: string) {
    return this.webhooks.deliveries(request.membership.organizationId, id);
  }
  @Delete(':subscriptionId')
  @RequirePermission('webhooks.manage')
  remove(@Req() request: ScopedRequest, @Param('subscriptionId', ParseUUIDPipe) id: string) {
    return this.webhooks.remove(request.membership.organizationId, id);
  }
}
