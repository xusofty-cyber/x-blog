import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MailboxesService } from './mailboxes.service';
import { UpdateRegisteredDto } from './dto/update-registered.dto';

/**
 * 正式邮局后台管理（管理员专用），ulife.vip 与 xsofty.us.ci 两域名共用。
 * 邮箱地址含 @，前端用 encodeURIComponent 编码后放在路径里。
 */
@UseGuards(JwtAuthGuard)
@Controller('mailboxes')
export class MailboxesController {
  constructor(private readonly mailboxesService: MailboxesService) {}

  @Get()
  listMailboxes(
    @Query('search') search?: string,
    @Query('registered') registered?: string,
    @Query('harkRegistered') harkRegistered?: string,
    @Query('domain') domain?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const filter =
      registered === 'registered' || registered === 'unregistered' ? registered : 'all';
    const harkFilter =
      harkRegistered === 'registered' || harkRegistered === 'unregistered'
        ? harkRegistered
        : 'all';
    const page = Math.max(1, parseInt(pageRaw || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(pageSizeRaw || '20', 10) || 20));
    return this.mailboxesService.listMailboxes({
      search: search?.trim() || undefined,
      registered: filter,
      harkRegistered: harkFilter,
      domain: domain?.trim() || undefined,
      page,
      pageSize,
    });
  }

  @Get(':email')
  getMailbox(@Param('email') email: string) {
    return this.mailboxesService.getMailbox(email);
  }

  @Patch(':email/registered')
  setRegistered(@Param('email') email: string, @Body() dto: UpdateRegisteredDto) {
    return this.mailboxesService.setRegistered(email, dto.registered);
  }

  @Patch(':email/hark-registered')
  setHarkRegistered(@Param('email') email: string, @Body() dto: UpdateRegisteredDto) {
    return this.mailboxesService.setHarkRegistered(email, dto.registered);
  }

  @Get(':email/messages')
  listMessages(
    @Param('email') email: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
    @Query('q') q?: string,
  ) {
    const page = Math.max(1, parseInt(pageRaw || '1', 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(pageSizeRaw || '20', 10) || 20));
    return this.mailboxesService.listMessages(email, page, pageSize, q?.trim() || undefined);
  }

  @Get(':email/messages/:uid')
  getMessage(@Param('email') email: string, @Param('uid') uidRaw: string) {
    return this.mailboxesService.getMessage(email, parseInt(uidRaw, 10));
  }

  @Post(':email/messages/:uid/read')
  markRead(@Param('email') email: string, @Param('uid') uidRaw: string) {
    return this.mailboxesService.markRead(email, parseInt(uidRaw, 10));
  }

  @Delete(':email/messages')
  deleteAllMessages(@Param('email') email: string) {
    return this.mailboxesService.deleteAllMessages(email);
  }

  @Delete(':email/messages/:uid')
  deleteMessage(@Param('email') email: string, @Param('uid') uidRaw: string) {
    return this.mailboxesService.deleteMessage(email, parseInt(uidRaw, 10));
  }

  @Get(':email/messages/:uid/attachments/:index')
  async getAttachment(
    @Param('email') email: string,
    @Param('uid') uidRaw: string,
    @Param('index') indexRaw: string,
    @Res() res: Response,
  ) {
    const att = await this.mailboxesService.getAttachment(
      email,
      parseInt(uidRaw, 10),
      parseInt(indexRaw, 10),
    );
    res.setHeader('Content-Type', att.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(att.filename)}`,
    );
    res.send(att.buffer);
  }
}
