import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { GoogleAccountsController } from './google-accounts.controller';
import { GoogleAccountsService } from './google-accounts.service';

@Module({
  imports: [MailModule],
  controllers: [GoogleAccountsController],
  providers: [GoogleAccountsService],
})
export class GoogleAccountsModule {}
