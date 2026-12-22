import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CreateWidgetReplyDto, CreateWidgetSessionDto, CreateWidgetTicketDto } from './widget.dto';
import { WidgetService } from './widget.service';

@Controller('api/v1/widget')
export class WidgetController {
  constructor(private readonly widget: WidgetService) {}

  @Post(':organizationSlug/session')
  createSession(
    @Param('organizationSlug') organizationSlug: string,
    @Headers('origin') origin: string | undefined,
    @Req() request: Request,
    @Body() body: CreateWidgetSessionDto,
  ) {
    return this.widget.createSession(
      organizationSlug,
      origin,
      request.ip ?? 'unknown',
      body.anonymousId,
    );
  }

  @Post('session/tickets')
  createTicket(
    @Headers('authorization') authorization: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Body() body: CreateWidgetTicketDto,
  ) {
    return this.widget.createTicket(this.token(authorization), origin, body);
  }

  @Get('session/tickets')
  listTickets(
    @Headers('authorization') authorization: string | undefined,
    @Headers('origin') origin: string | undefined,
  ) {
    return this.widget.listTickets(this.token(authorization), origin);
  }

  @Get('session/tickets/:ticketId/replies')
  listReplies(
    @Headers('authorization') authorization: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Query('after') after?: string,
  ) {
    return this.widget.listReplies(this.token(authorization), origin, ticketId, after);
  }

  @Post('session/tickets/:ticketId/replies')
  createReply(
    @Headers('authorization') authorization: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() body: CreateWidgetReplyDto,
  ) {
    return this.widget.createReply(this.token(authorization), origin, ticketId, body);
  }

  private token(header: string | undefined) {
    const match = /^Bearer ([A-Za-z0-9_-]{40,60})$/.exec(header ?? '');
    if (!match) return '';
    return match[1];
  }
}
