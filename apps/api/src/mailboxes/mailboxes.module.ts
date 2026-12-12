import { Module } from '@nestjs/common';
import { MailboxesController } from './mailboxes.controller';
import { MailboxesService } from './mailboxes.service';
import { PublicMailController } from './public-mail.controller';
import { PublicMailService } from './public-mail.service';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [MailModule],
  controllers: [MailboxesController, PublicMailController],
  providers: [MailboxesService, PublicMailService],
})
export class MailboxesModule {}
