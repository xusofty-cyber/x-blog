import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GoogleAccountsService } from './google-accounts.service';
import { CreateGoogleAccountDto, UpdateGoogleAccountDto } from './dto/google-account.dto';

// Google 管理：邮箱/2FA 码提取台。全部接口需管理员登录；
// 2FA 密钥只进不出，接口只返回算好的当前码。
@UseGuards(JwtAuthGuard)
@Controller('google-accounts')
export class GoogleAccountsController {
  constructor(private readonly googleAccounts: GoogleAccountsService) {}

  @Get()
  list() {
    return this.googleAccounts.list();
  }

  @Post()
  create(@Body() dto: CreateGoogleAccountDto) {
    return this.googleAccounts.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateGoogleAccountDto) {
    return this.googleAccounts.update(id, dto);
  }

  @Delete(':id')
  delete(@Param('id') id: string) {
    return this.googleAccounts.delete(id);
  }
}
