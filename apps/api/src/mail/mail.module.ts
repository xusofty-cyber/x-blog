import { Module } from '@nestjs/common';
import { MailController } from './mail.controller';
import { MailService } from './mail.service';
import { ImapService } from './imap.service';
import { MailCryptoService } from './crypto.service';

@Module({
  controllers: [MailController],
  providers: [MailService, ImapService, MailCryptoService],
  // ImapService 供 ulife 邮局后台（MailboxesModule）复用：同一份 IMAP 访问层，
  // ulife 邮箱用 Dovecot 主用户登录，不走 QQ/163 的授权码
  exports: [MailService, ImapService],
})
export class MailModule {}
