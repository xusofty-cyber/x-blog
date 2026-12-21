import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GithubAccountsService } from './github-accounts.service';
import { CreateGithubAccountDto, UpdateGithubAccountDto } from './dto/github-account.dto';

// GitHub 管理：用户名/邮箱/2FA 码提取台。全部接口需管理员登录；
// 2FA 密钥只进不出，接口只返回算好的当前码。
@UseGuards(JwtAuthGuard)
@Controller('github-accounts')
export class GithubAccountsController {
  constructor(private readonly githubAccounts: GithubAccountsService) {}

  @Get()
  list() {
    return this.githubAccounts.list();
  }

  @Post()
  create(@Body() dto: CreateGithubAccountDto) {
    return this.githubAccounts.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateGithubAccountDto) {
    return this.githubAccounts.update(id, dto);
  }

  @Delete(':id')
  delete(@Param('id') id: string) {
    return this.githubAccounts.delete(id);
  }
}
