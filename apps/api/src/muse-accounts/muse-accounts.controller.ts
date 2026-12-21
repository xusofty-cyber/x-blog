import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MuseAccountsService } from './muse-accounts.service';
import { CreateMuseAccountDto, UpdateMuseAccountDto } from './dto/muse-account.dto';

// MUSE 管理：登录信息提取台。全部接口需管理员登录；
// 2FA 密钥只进不出，接口只返回算好的当前码与邮箱验证码。
@UseGuards(JwtAuthGuard)
@Controller('muse-accounts')
export class MuseAccountsController {
  constructor(private readonly museAccounts: MuseAccountsService) {}

  @Get()
  list() {
    return this.museAccounts.list();
  }

  @Post()
  create(@Body() dto: CreateMuseAccountDto) {
    return this.museAccounts.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMuseAccountDto) {
    return this.museAccounts.update(id, dto);
  }

  @Delete(':id')
  delete(@Param('id') id: string) {
    return this.museAccounts.delete(id);
  }

  @Get(':id/email-code')
  emailCode(@Param('id') id: string) {
    return this.museAccounts.emailCode(id);
  }
}
