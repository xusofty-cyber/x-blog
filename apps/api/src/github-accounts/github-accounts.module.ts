import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { GithubAccountsController } from './github-accounts.controller';
import { GithubAccountsService } from './github-accounts.service';

@Module({
  imports: [MailModule],
  controllers: [GithubAccountsController],
  providers: [GithubAccountsService],
})
export class GithubAccountsModule {}
