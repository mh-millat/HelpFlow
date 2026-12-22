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
import { ApiKeysService } from './api-keys.service';
import { CreateOrganizationApiKeyDto, RotateOrganizationApiKeyDto } from './api-keys.dto';

@Controller('api/v1/organizations/:organizationId/api-keys')
@UseGuards(AuthGuard, OrganizationGuard)
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  @RequirePermission('api-keys.manage')
  list(@Req() request: ScopedRequest) {
    return this.keys.list(request.membership.organizationId);
  }

  @Post()
  @RequirePermission('api-keys.manage')
  create(@Req() request: ScopedRequest, @Body() body: CreateOrganizationApiKeyDto) {
    return this.keys.create(
      request.membership.organizationId,
      request.user.id,
      body.name,
      body.scopes,
      body.expiresAt,
    );
  }

  @Delete(':keyId')
  @RequirePermission('api-keys.manage')
  revoke(@Req() request: ScopedRequest, @Param('keyId', ParseUUIDPipe) keyId: string) {
    return this.keys.revoke(request.membership.organizationId, keyId, request.user.id);
  }

  @Post(':keyId/rotate')
  @RequirePermission('api-keys.manage')
  rotate(
    @Req() request: ScopedRequest,
    @Param('keyId', ParseUUIDPipe) keyId: string,
    @Body() body: RotateOrganizationApiKeyDto,
  ) {
    return this.keys.rotate(
      request.membership.organizationId,
      keyId,
      request.user.id,
      body.expiresAt,
    );
  }
}
