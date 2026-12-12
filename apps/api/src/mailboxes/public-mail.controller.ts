import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { PublicMailService } from './public-mail.service';
import { PublicMailDetailDto, PublicMailListDto } from './dto/public-mail.dto';

/**
 * xsofty.us.ci 邮箱公开查询（免登录，地址 + 邮箱密码验密，只读）。
 * 密码走 POST 请求体，不进 URL 与访问日志。
 */
@Controller('public/mail')
export class PublicMailController {
  constructor(private readonly publicMailService: PublicMailService) {}

  private clientIp(req: any): string {
    const forwarded = req?.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req?.ip || 'unknown';
  }

  @Post('messages')
  listMessages(@Req() req: any, @Body() dto: PublicMailListDto) {
    return this.publicMailService.listMessages(
      this.clientIp(req),
      dto.email,
      dto.password,
      dto.page || 1,
      dto.pageSize || 20,
    );
  }

  @Post('messages/:uid')
  getMessage(@Req() req: any, @Param('uid', ParseIntPipe) uid: number, @Body() dto: PublicMailDetailDto) {
    return this.publicMailService.getMessage(this.clientIp(req), dto.email, dto.password, uid);
  }
}
