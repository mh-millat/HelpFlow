import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsIn } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import { NotificationPreferenceDto, TeamDto } from './teams.dto';
import { TeamsService } from './teams.service';

class PresenceDto {
  @IsIn(['online', 'away']) state!: 'online' | 'away';
}
class TypingDto {
  @IsIn([true, false]) typing!: boolean;
}

@Controller('api/v1/organizations/:organizationId/teams')
@UseGuards(AuthGuard, OrganizationGuard)
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @RequirePermission('teams.read')
  list(@Req() request: ScopedRequest) {
    return this.teams.listTeams(request.membership.organizationId);
  }

  @Post()
  @RequirePermission('teams.manage')
  create(@Req() request: ScopedRequest, @Body() body: TeamDto) {
    return this.teams.createTeam(request.membership.organizationId, body);
  }

  @Put(':teamId/members/:userId')
  @RequirePermission('teams.manage')
  add(
    @Req() request: ScopedRequest,
    @Param('teamId', ParseUUIDPipe) teamId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.teams.addMember(request.membership.organizationId, teamId, userId);
  }

  @Delete(':teamId/members/:userId')
  @RequirePermission('teams.manage')
  remove(
    @Req() request: ScopedRequest,
    @Param('teamId', ParseUUIDPipe) teamId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.teams.removeMember(request.membership.organizationId, teamId, userId);
  }

  @Post('presence')
  @RequirePermission('teams.read')
  presence(@Req() request: ScopedRequest, @Body() body: PresenceDto) {
    return this.teams.setPresence(request.membership.organizationId, request.user.id, body.state);
  }

  @Get('presence')
  @RequirePermission('teams.read')
  allPresence(@Req() request: ScopedRequest) {
    return this.teams.presence(request.membership.organizationId);
  }

  @Post('tickets/:ticketId/typing')
  @RequirePermission('support.update')
  typingState(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: TypingDto,
  ) {
    return this.teams.setTyping(
      request.membership.organizationId,
      ticketId,
      request.user.id,
      request.membership.role,
      body.typing,
    );
  }

  @Get('tickets/:ticketId/typing')
  @RequirePermission('support.read')
  typing(@Req() request: ScopedRequest, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.teams.typing(
      request.membership.organizationId,
      ticketId,
      request.user.id,
      request.membership.role,
    );
  }

  @Post('tickets/:ticketId/collision-lock')
  @RequirePermission('support.update')
  lock(@Req() request: ScopedRequest, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.teams.acquireLock(
      request.membership.organizationId,
      ticketId,
      request.user.id,
      request.membership.role,
    );
  }

  @Delete('tickets/:ticketId/collision-lock')
  @RequirePermission('support.update')
  unlock(@Req() request: ScopedRequest, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.teams.releaseLock(
      request.membership.organizationId,
      ticketId,
      request.user.id,
      request.membership.role,
    );
  }
}

@Controller('api/v1/organizations/:organizationId/notifications')
@UseGuards(AuthGuard, OrganizationGuard)
export class NotificationsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @RequirePermission('notifications.read')
  list(@Req() request: ScopedRequest) {
    return this.teams.notifications(request.membership.organizationId, request.user.id);
  }

  @Patch(':notificationId/read')
  @RequirePermission('notifications.manage')
  read(@Req() request: ScopedRequest, @Param('notificationId', ParseUUIDPipe) id: string) {
    return this.teams.markRead(request.membership.organizationId, request.user.id, id);
  }

  @Get('preferences')
  @RequirePermission('notifications.read')
  preferences(@Req() request: ScopedRequest) {
    return this.teams.preferences(request.membership.organizationId, request.user.id);
  }

  @Put('preferences')
  @RequirePermission('notifications.manage')
  updatePreferences(@Req() request: ScopedRequest, @Body() body: NotificationPreferenceDto) {
    return this.teams.updatePreferences(request.membership.organizationId, request.user.id, body);
  }
}
