import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { MuseAccountsController } from './muse-accounts.controller';
import { MuseAccountsService } from './muse-accounts.service';

@Module({
  imports: [MailModule],
  controllers: [MuseAccountsController],
  providers: [MuseAccountsService],
})
export class MuseAccountsModule {}
