import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { OrganizationGuard, type ScopedRequest } from './organization.guard';
import { RequirePermission } from './permissions';
import { CustomRolesService } from './custom-roles.service';
import { OrganizationSecurityService } from './organization-security.service';
import {
  AssignCustomRoleDto,
  AcceptInvitationDto,
  CreateOrganizationDomainDto,
  CreateCustomRoleDto,
  CreateOrganizationDto,
  InviteMemberDto,
  TransferOwnershipDto,
  UpdateMemberRoleDto,
  UpdateCustomRoleDto,
  UpdateOrganizationMfaPolicyDto,
  UpdateOrganizationDto,
  UpdateOrganizationBrandingDto,
  UpdateWidgetSettingsDto,
  UpdateOrganizationOidcDto,
  UpdateOrganizationDeletionPolicyDto,
  ReauthenticateOrganizationDto,
  RequestOrganizationDeletionDto,
  RestoreOrganizationDto,
} from './organizations.dto';
import { OrganizationsService } from './organizations.service';
import { OrganizationDomainService } from './organization-domain.service';
import { OrganizationOidcService } from './organization-oidc.service';
import { OrganizationDeletionService } from './organization-deletion.service';

@Controller('api/v1')
@UseGuards(AuthGuard)
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly customRolesService: CustomRolesService,
    private readonly organizationSecurity: OrganizationSecurityService,
    private readonly organizationDomain: OrganizationDomainService,
    private readonly organizationOidc: OrganizationOidcService,
    private readonly organizationDeletion: OrganizationDeletionService,
  ) {}

  @Get('organizations')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.organizations.list(user.id);
  }

  @Post('organizations')
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateOrganizationDto) {
    return this.organizations.create(user.id, user.emailVerifiedAt, body.name);
  }

  @Post('invitations/accept')
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: AcceptInvitationDto,
    @Req() request: ScopedRequest,
  ) {
    return this.organizations.acceptInvitation(
      user.id,
      user.email,
      user.emailVerifiedAt,
      body.token,
      `${request.ip ?? 'unknown'}:invite-accept`,
    );
  }

  @Post('invitations/reject')
  rejectInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: AcceptInvitationDto,
    @Req() request: ScopedRequest,
  ) {
    return this.organizations.rejectInvitation(
      user.email,
      body.token,
      `${request.ip ?? 'unknown'}:invite-reject`,
    );
  }

  @Get('organizations/:organizationId/members')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.read')
  members(@Req() request: ScopedRequest) {
    return this.organizations.members(request.membership.organizationId);
  }

  @Get('organizations/:organizationId/custom-roles')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.read')
  customRoles(@Req() request: ScopedRequest) {
    return this.customRolesService.list(request.membership.organizationId, request.membership.role);
  }

  @Post('organizations/:organizationId/custom-roles')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.manage')
  createCustomRole(@Req() request: ScopedRequest, @Body() body: CreateCustomRoleDto) {
    return this.customRolesService.create(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body,
    );
  }

  @Patch('organizations/:organizationId/custom-roles/:roleId')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.manage')
  updateCustomRole(
    @Req() request: ScopedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() body: UpdateCustomRoleDto,
  ) {
    return this.customRolesService.update(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      roleId,
      body,
    );
  }

  @Delete('organizations/:organizationId/custom-roles/:roleId')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.manage')
  deleteCustomRole(@Req() request: ScopedRequest, @Param('roleId', ParseUUIDPipe) roleId: string) {
    return this.customRolesService.remove(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      roleId,
    );
  }

  @Patch('organizations/:organizationId/members/:memberId/custom-role')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.manage')
  assignCustomRole(
    @Req() request: ScopedRequest,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() body: AssignCustomRoleDto,
  ) {
    return this.customRolesService.assign(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      memberId,
      body.customRoleId ?? null,
    );
  }

  @Get('organizations/:organizationId/security/mfa-policy')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  getMfaPolicy(@Req() request: ScopedRequest) {
    return this.organizationSecurity.mfaPolicy(
      request.membership.organizationId,
      request.membership.role,
    );
  }

  @Patch('organizations/:organizationId/security/mfa-policy')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  updateMfaPolicy(@Req() request: ScopedRequest, @Body() body: UpdateOrganizationMfaPolicyDto) {
    return this.organizationSecurity.updateMfaPolicy(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.enforcedAfter,
    );
  }

  @Get('organizations/:organizationId/invitations')
  @UseGuards(OrganizationGuard)
  @RequirePermission('invitations.revoke')
  invitations(@Req() request: ScopedRequest) {
    return this.organizations.invitations(request.membership.organizationId);
  }

  @Patch('organizations/:organizationId')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  update(@Req() request: ScopedRequest, @Body() body: UpdateOrganizationDto) {
    return this.organizations.update(request.user.id, request.membership.organizationId, body.name);
  }

  @Get('organizations/:organizationId/branding')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  branding(@Req() request: ScopedRequest) {
    return this.organizationDomain.branding(request.membership.organizationId);
  }

  @Patch('organizations/:organizationId/branding')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  updateBranding(@Req() request: ScopedRequest, @Body() body: UpdateOrganizationBrandingDto) {
    return this.organizationDomain.updateBranding(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.brandColor,
    );
  }

  @Get('organizations/:organizationId/widget-settings')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  widgetSettings(@Req() request: ScopedRequest) {
    return this.organizationDomain.widgetSettings(
      request.membership.organizationId,
      request.membership.role,
    );
  }

  @Patch('organizations/:organizationId/widget-settings')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  updateWidgetSettings(@Req() request: ScopedRequest, @Body() body: UpdateWidgetSettingsDto) {
    return this.organizationDomain.updateWidgetSettings(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.identityLinkingEnabled,
    );
  }

  @Get('organizations/:organizationId/domains')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  domains(@Req() request: ScopedRequest) {
    return this.organizationDomain.list(request.membership.organizationId, request.membership.role);
  }

  @Post('organizations/:organizationId/domains')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  addDomain(@Req() request: ScopedRequest, @Body() body: CreateOrganizationDomainDto) {
    return this.organizationDomain.beginVerification(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.domain,
    );
  }

  @Post('organizations/:organizationId/domains/:domainId/verify')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  verifyDomain(@Req() request: ScopedRequest, @Param('domainId', ParseUUIDPipe) domainId: string) {
    return this.organizationDomain.verify(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      domainId,
    );
  }

  @Delete('organizations/:organizationId/domains/:domainId')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  removeDomain(@Req() request: ScopedRequest, @Param('domainId', ParseUUIDPipe) domainId: string) {
    return this.organizationDomain.remove(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      domainId,
    );
  }

  @Get('organizations/:organizationId/security/oidc')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  oidcConfig(@Req() request: ScopedRequest) {
    return this.organizationOidc.config(request.membership.organizationId, request.membership.role);
  }

  @Patch('organizations/:organizationId/security/oidc')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  configureOidc(@Req() request: ScopedRequest, @Body() body: UpdateOrganizationOidcDto) {
    return this.organizationOidc.configure(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body,
    );
  }

  @Post('organizations/:organizationId/security/oidc/disable')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  disableOidc(@Req() request: ScopedRequest) {
    return this.organizationOidc.disable(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
    );
  }

  @Get('organizations/:organizationId/deletion-policy')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  deletionPolicy(@Req() request: ScopedRequest) {
    return this.organizationDeletion.policy(
      request.membership.organizationId,
      request.membership.role,
    );
  }

  @Patch('organizations/:organizationId/deletion-policy')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  updateDeletionPolicy(
    @Req() request: ScopedRequest,
    @Body() body: UpdateOrganizationDeletionPolicyDto,
  ) {
    return this.organizationDeletion.updatePolicy(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.gracePeriodDays,
    );
  }

  @Post('organizations/:organizationId/deletion/export')
  @UseGuards(OrganizationGuard)
  @RequirePermission('support.export')
  organizationDataExport(
    @Req() request: ScopedRequest,
    @Body() body: ReauthenticateOrganizationDto,
  ) {
    return this.organizationDeletion.createExport(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.password,
    );
  }

  @Post('organizations/:organizationId/deletion/request')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  requestOrganizationDeletion(
    @Req() request: ScopedRequest,
    @Body() body: RequestOrganizationDeletionDto,
  ) {
    return this.organizationDeletion.requestDeletion(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body,
    );
  }

  @Get('organizations/:organizationId/deletion/status')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  deletionStatus(@Req() request: ScopedRequest) {
    return this.organizationDeletion.status(
      request.membership.organizationId,
      request.membership.role,
    );
  }

  @Post('organizations/:organizationId/deletion/cancel')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  cancelOrganizationDeletion(
    @Req() request: ScopedRequest,
    @Body() body: ReauthenticateOrganizationDto,
  ) {
    return this.organizationDeletion.cancel(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body.password,
    );
  }

  @Post('organizations/:organizationId/deletion/restore')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.update')
  restoreOrganization(@Req() request: ScopedRequest, @Body() body: RestoreOrganizationDto) {
    return this.organizationDeletion.restore(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body,
    );
  }

  @Post('organizations/:organizationId/invitations')
  @UseGuards(OrganizationGuard)
  @RequirePermission('invitations.create')
  invite(
    @Req() request: ScopedRequest,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: InviteMemberDto,
  ) {
    return this.organizations.invite(
      user.id,
      request.membership.role,
      request.membership.organizationId,
      user.emailVerifiedAt,
      body.email,
      body.role,
      `${request.ip ?? 'unknown'}:invite:${request.membership.organizationId}`,
    );
  }

  @Delete('organizations/:organizationId/invitations/:invitationId')
  @UseGuards(OrganizationGuard)
  @RequirePermission('invitations.revoke')
  revokeInvitation(
    @Req() request: ScopedRequest,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ) {
    return this.organizations.revoke(
      request.user.id,
      request.membership.organizationId,
      invitationId,
    );
  }

  @Patch('organizations/:organizationId/members/:memberId/role')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.manage')
  updateRole(
    @Req() request: ScopedRequest,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() body: UpdateMemberRoleDto,
  ) {
    return this.organizations.updateMemberRole(
      request.user.id,
      request.membership.organizationId,
      memberId,
      body.role,
      request.membership.role,
    );
  }

  @Delete('organizations/:organizationId/members/:memberId')
  @UseGuards(OrganizationGuard)
  @RequirePermission('members.manage')
  removeMember(@Req() request: ScopedRequest, @Param('memberId', ParseUUIDPipe) memberId: string) {
    return this.organizations.removeMember(
      request.user.id,
      request.membership.organizationId,
      memberId,
      request.membership.role,
    );
  }

  @Post('organizations/:organizationId/ownership-transfer')
  @UseGuards(OrganizationGuard)
  @RequirePermission('ownership.transfer')
  transferOwnership(@Req() request: ScopedRequest, @Body() body: TransferOwnershipDto) {
    return this.organizations.transferOwnership(
      request.user.id,
      request.membership.organizationId,
      body.userId,
    );
  }

  @Delete('organizations/:organizationId/membership')
  @UseGuards(OrganizationGuard)
  @RequirePermission('organization.read')
  leave(@Req() request: ScopedRequest) {
    return this.organizations.deleteSelf(request.user.id, request.membership.organizationId);
  }
}
