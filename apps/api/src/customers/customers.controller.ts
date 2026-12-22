import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import {
  CreateCustomerDto,
  LinkCustomerIdentityDto,
  ListCustomersQueryDto,
  UpdateCustomerDto,
} from './customers.dto';
import { CustomersService } from './customers.service';

@Controller('api/v1/organizations/:organizationId/customers')
@UseGuards(AuthGuard, OrganizationGuard)
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get('me')
  @RequirePermission('customer.self')
  getSelf(@Req() request: ScopedRequest) {
    return this.customers.getSelf(request.membership.organizationId, request.user.id);
  }

  @Post('me')
  @RequirePermission('customer.self')
  createSelf(@Req() request: ScopedRequest, @Body() body: CreateCustomerDto) {
    return this.customers.createSelf(request.membership.organizationId, request.user.id, body);
  }

  @Patch('me')
  @RequirePermission('customer.self')
  updateSelf(@Req() request: ScopedRequest, @Body() body: UpdateCustomerDto) {
    return this.customers.updateSelf(request.membership.organizationId, request.user.id, body);
  }

  @Get('me/history')
  @RequirePermission('customer.self')
  selfHistory(@Req() request: ScopedRequest) {
    return this.customers.selfHistory(request.membership.organizationId, request.user.id);
  }

  @Get()
  @RequirePermission('customers.read')
  list(@Req() request: ScopedRequest, @Query() query: ListCustomersQueryDto) {
    return this.customers.list(request.membership.organizationId, query);
  }

  @Post()
  @RequirePermission('customers.create')
  create(@Req() request: ScopedRequest, @Body() body: CreateCustomerDto) {
    return this.customers.create(request.membership.organizationId, body);
  }

  @Get(':customerId')
  @RequirePermission('customers.read')
  get(@Req() request: ScopedRequest, @Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.customers.get(request.membership.organizationId, customerId);
  }

  @Get(':customerId/history')
  @RequirePermission('customers.read')
  history(@Req() request: ScopedRequest, @Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.customers.history(request.membership.organizationId, customerId);
  }

  @Post(':customerId/identity-links')
  @RequirePermission('customers.update')
  linkIdentity(
    @Req() request: ScopedRequest,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() body: LinkCustomerIdentityDto,
  ) {
    return this.customers.linkIdentity(
      request.membership.organizationId,
      customerId,
      body.anonymousId,
    );
  }

  @Patch(':customerId')
  @RequirePermission('customers.update')
  update(
    @Req() request: ScopedRequest,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() body: UpdateCustomerDto,
  ) {
    return this.customers.update(request.membership.organizationId, customerId, body);
  }

  @Delete(':customerId')
  @RequirePermission('customers.delete')
  remove(@Req() request: ScopedRequest, @Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.customers.remove(request.membership.organizationId, customerId);
  }
}
