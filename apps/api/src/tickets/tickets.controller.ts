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
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationGuard, type ScopedRequest } from '../organizations/organization.guard';
import { RequirePermission } from '../organizations/permissions';
import {
  AssignTicketDto,
  CreateCustomerTicketDto,
  CreateReplyDto,
  CreateSupportTagDto,
  CreateTicketDto,
  ListTicketsQueryDto,
  HandoffTicketDto,
  ListRepliesQueryDto,
  SaveInboxViewDto,
  TicketSatisfactionDto,
  UpdateTicketDto,
} from './tickets.dto';
import { TicketsService } from './tickets.service';
import { CoBrowsingService } from './co-browsing.service';
import { TicketAttachmentsService, MAX_ATTACHMENT_FILE_BYTES } from './ticket-attachments.service';

@Controller('api/v1/organizations/:organizationId')
@UseGuards(AuthGuard, OrganizationGuard)
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly coBrowsing: CoBrowsingService,
    private readonly attachments: TicketAttachmentsService,
  ) {}

  @Post('tickets/:ticketId/replies/:replyId/attachments')
  @RequirePermission('support.update')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_ATTACHMENT_FILE_BYTES, files: 1, fields: 0 },
    }),
  )
  uploadTicketAttachment(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('replyId', ParseUUIDPipe) replyId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.attachments.upload(
      request.membership.organizationId,
      ticketId,
      replyId,
      request.user.id,
      request.membership.role,
      file,
    );
  }

  @Get('tickets/:ticketId/attachments/:attachmentId/download')
  @RequirePermission('support.read')
  async downloadTicketAttachment(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    const file = await this.attachments.download(
      request.membership.organizationId,
      ticketId,
      attachmentId,
      request.user.id,
      request.membership.role,
    );
    return new StreamableFile(file.bytes, {
      type: file.mediaType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.byteSize,
    });
  }

  @Post('customers/me/tickets/:ticketId/replies/:replyId/attachments')
  @RequirePermission('customer.self')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_ATTACHMENT_FILE_BYTES, files: 1, fields: 0 },
    }),
  )
  uploadCustomerTicketAttachment(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('replyId', ParseUUIDPipe) replyId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.attachments.upload(
      request.membership.organizationId,
      ticketId,
      replyId,
      request.user.id,
      request.membership.role,
      file,
    );
  }

  @Get('customers/me/tickets/:ticketId/attachments/:attachmentId/download')
  @RequirePermission('customer.self')
  async downloadCustomerTicketAttachment(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    const file = await this.attachments.download(
      request.membership.organizationId,
      ticketId,
      attachmentId,
      request.user.id,
      request.membership.role,
    );
    return new StreamableFile(file.bytes, {
      type: file.mediaType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.byteSize,
    });
  }

  @Post('tickets/:ticketId/cobrowsing/requests')
  @RequirePermission('support.update')
  requestCoBrowsing(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.coBrowsing.request(
      request.membership.organizationId,
      ticketId,
      request.user.id,
      request.membership.role,
    );
  }

  @Get('tickets/:ticketId/cobrowsing/requests')
  @RequirePermission('support.read')
  listCoBrowsingRequests(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.coBrowsing.listForStaff(
      request.membership.organizationId,
      ticketId,
      request.user.id,
      request.membership.role,
    );
  }

  @Post('tickets/:ticketId/cobrowsing/requests/:requestId/close')
  @RequirePermission('support.update')
  closeCoBrowsingRequest(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.coBrowsing.close(
      request.membership.organizationId,
      ticketId,
      requestId,
      request.user.id,
      request.membership.role,
    );
  }

  @Get('tickets/:ticketId/cobrowsing/customer-requests')
  @RequirePermission('customer.self')
  listCustomerCoBrowsingRequests(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.coBrowsing.listForCustomer(
      request.membership.organizationId,
      ticketId,
      request.user.id,
    );
  }

  @Post('tickets/:ticketId/cobrowsing/requests/:requestId/consent')
  @RequirePermission('customer.self')
  consentCoBrowsing(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.coBrowsing.consent(
      request.membership.organizationId,
      ticketId,
      requestId,
      request.user.id,
    );
  }

  @Post('tickets/:ticketId/cobrowsing/requests/:requestId/withdraw')
  @RequirePermission('customer.self')
  withdrawCoBrowsingConsent(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.coBrowsing.withdraw(
      request.membership.organizationId,
      ticketId,
      requestId,
      request.user.id,
    );
  }

  @Get('tickets/tags')
  @RequirePermission('support.read')
  tags(@Req() request: ScopedRequest) {
    return this.tickets.listTags(request.membership.organizationId);
  }

  @Get('inbox-views')
  @RequirePermission('support.read')
  savedInboxViews(@Req() request: ScopedRequest) {
    return this.tickets.savedInboxViews(request.membership.organizationId);
  }

  @Post('inbox-views')
  @RequirePermission('support.update')
  createSavedInboxView(@Req() request: ScopedRequest, @Body() body: SaveInboxViewDto) {
    return this.tickets.createSavedInboxView(
      request.membership.organizationId,
      request.user.id,
      body,
    );
  }

  @Delete('inbox-views/:viewId')
  @RequirePermission('support.update')
  deleteSavedInboxView(
    @Req() request: ScopedRequest,
    @Param('viewId', ParseUUIDPipe) viewId: string,
  ) {
    return this.tickets.deleteSavedInboxView(
      request.membership.organizationId,
      request.user.id,
      viewId,
    );
  }

  @Post('tickets/tags')
  @RequirePermission('support.tags.manage')
  createTag(@Req() request: ScopedRequest, @Body() body: CreateSupportTagDto) {
    return this.tickets.createTag(request.membership.organizationId, body);
  }

  @Delete('tickets/tags/:tagId')
  @RequirePermission('support.tags.manage')
  deleteTag(@Req() request: ScopedRequest, @Param('tagId', ParseUUIDPipe) tagId: string) {
    return this.tickets.deleteTag(request.membership.organizationId, tagId);
  }

  @Get('tickets')
  @RequirePermission('support.read')
  list(@Req() request: ScopedRequest, @Query() query: ListTicketsQueryDto) {
    return this.tickets.list(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      query,
    );
  }

  @Post('tickets')
  @RequirePermission('support.create')
  create(@Req() request: ScopedRequest, @Body() body: CreateTicketDto) {
    return this.tickets.create(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      body,
    );
  }

  @Get('tickets/:ticketId')
  @RequirePermission('support.read')
  get(@Req() request: ScopedRequest, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.tickets.get(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
    );
  }

  @Patch('tickets/:ticketId')
  @RequirePermission('support.update')
  update(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: UpdateTicketDto,
  ) {
    return this.tickets.update(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      body,
    );
  }

  @Patch('tickets/:ticketId/assignment')
  @RequirePermission('support.assign')
  assign(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: AssignTicketDto,
  ) {
    return this.tickets.assign(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      body.assignedUserId ?? null,
      body.overrideReason,
    );
  }

  @Post('tickets/:ticketId/handoff')
  @RequirePermission('support.update')
  handoff(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: HandoffTicketDto,
  ) {
    return this.tickets.handoff(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      body.teamId,
      body.assignedUserId,
      body.reason,
    );
  }

  @Post('tickets/:ticketId/replies')
  @RequirePermission('support.update')
  reply(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: CreateReplyDto,
  ) {
    return this.tickets.reply(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      body,
    );
  }

  @Get('tickets/:ticketId/replies')
  @RequirePermission('support.read')
  replies(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Query() query: ListRepliesQueryDto,
  ) {
    return this.tickets.listReplies(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      query.after,
      query.limit,
    );
  }

  @Post('tickets/:ticketId/replies/read')
  @RequirePermission('support.read')
  markRepliesRead(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.tickets.markRepliesRead(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
    );
  }

  @Get('customers/me/tickets')
  @RequirePermission('customer.self')
  customerTickets(@Req() request: ScopedRequest) {
    return this.tickets.listCustomerTickets(request.membership.organizationId, request.user.id);
  }

  @Post('customers/me/tickets/:ticketId/satisfaction')
  @RequirePermission('customer.self')
  submitCustomerSatisfaction(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: TicketSatisfactionDto,
  ) {
    return this.tickets.submitCustomerSatisfaction(
      request.membership.organizationId,
      request.user.id,
      ticketId,
      body,
    );
  }

  @Post('customers/me/tickets')
  @RequirePermission('customer.self')
  createCustomerTicket(@Req() request: ScopedRequest, @Body() body: CreateCustomerTicketDto) {
    return this.tickets.createCustomerTicket(
      request.membership.organizationId,
      request.user.id,
      body,
    );
  }

  @Get('customers/me/tickets/:ticketId')
  @RequirePermission('customer.self')
  getCustomerTicket(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.tickets.getCustomerTicket(
      request.membership.organizationId,
      request.user.id,
      ticketId,
    );
  }

  @Post('customers/me/tickets/:ticketId/replies')
  @RequirePermission('customer.self')
  customerReply(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: CreateReplyDto,
  ) {
    return this.tickets.reply(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      body,
    );
  }

  @Get('customers/me/tickets/:ticketId/replies')
  @RequirePermission('customer.self')
  customerReplies(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Query() query: ListRepliesQueryDto,
  ) {
    return this.tickets.listReplies(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
      query.after,
      query.limit,
    );
  }

  @Post('customers/me/tickets/:ticketId/replies/read')
  @RequirePermission('customer.self')
  markCustomerRepliesRead(
    @Req() request: ScopedRequest,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.tickets.markRepliesRead(
      request.membership.organizationId,
      request.user.id,
      request.membership.role,
      ticketId,
    );
  }
}
