import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ImapService, MailAccountCredentials } from '../mail/imap.service';

/** 公开查询开放的域名（云中君定：地址 + 邮箱密码访问；ulife.vip 不开放） */
export const PUBLIC_MAIL_DOMAINS = ['xsofty.us.ci', 'agentslife.cc.cd', 'tmpemail.ccwu.cc', 'utime.cloud'] as const;

const EMAIL_RE = /^[a-z0-9]{2,12}@(xsofty\.us\.ci|agentslife\.cc\.cd|tmpemail\.ccwu\.cc|utime\.cloud)$/;

/** 限流参数：单 IP 每分钟请求上限；单邮箱 10 分钟内验密失败上限（防爆破） */
const IP_LIMIT_PER_MINUTE = 60;
const EMAIL_FAIL_LIMIT = 10;
const EMAIL_FAIL_WINDOW_MS = 10 * 60 * 1000;

/**
 * 新域名邮箱公开查询（只读，xsofty.us.ci / agentslife.cc.cd / tmpemail.ccwu.cc / utime.cloud）。
 *
 * 安全边界：
 * - 验密走 IMAP 登录本身（用户名=邮箱地址，密码=该邮箱自己的密码），
 *   不读数据库密码列；地址不存在与密码错误返回同一句提示，不泄露哪边错。
 * - 只开放列表与详情两个只读操作：不能删信、不能标已读、不能取附件。
 * - 密码只在请求体内传输、只用于本次 IMAP 登录，绝不写日志、不落库。
 * - 内存限流：单 IP 频率上限 + 单邮箱验密失败锁定，挡住在线爆破
 *   （邮箱密码为 12 位随机，本身强度足够，限流是第二道防线）。
 */
@Injectable()
export class PublicMailService {
  private readonly ipHits = new Map<string, number[]>();
  private readonly emailFailures = new Map<string, number[]>();

  constructor(private readonly imap: ImapService) {}

  private assertEmail(email: string): string {
    const normalized = (email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      throw new BadRequestException(`仅支持 ${PUBLIC_MAIL_DOMAINS.join(' / ')} 邮箱查询`);
    }
    return normalized;
  }

  private checkRateLimit(ip: string, email: string): void {
    const now = Date.now();
    const hits = (this.ipHits.get(ip) || []).filter((t) => now - t < 60_000);
    if (hits.length >= IP_LIMIT_PER_MINUTE) {
      throw new HttpException('请求太频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }
    hits.push(now);
    this.ipHits.set(ip, hits);

    const failures = (this.emailFailures.get(email) || []).filter(
      (t) => now - t < EMAIL_FAIL_WINDOW_MS,
    );
    this.emailFailures.set(email, failures);
    if (failures.length >= EMAIL_FAIL_LIMIT) {
      throw new HttpException('尝试次数过多，请 10 分钟后再试', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private credsFor(email: string, password: string): MailAccountCredentials {
    return {
      imapHost: process.env.ULIFE_MAIL_IMAP_HOST || 'host.docker.internal',
      imapPort: Number(process.env.ULIFE_MAIL_IMAP_PORT || 993),
      username: email,
      authCode: password,
      rejectUnauthorized: true,
      label: `${email.split('@')[1]} 邮箱`,
    };
  }

  private async withAuth<T>(ip: string, emailRaw: string, password: string, fn: (creds: MailAccountCredentials) => Promise<T>): Promise<T> {
    const email = this.assertEmail(emailRaw);
    this.checkRateLimit(ip, email);
    try {
      const result = await fn(this.credsFor(email, password));
      this.emailFailures.delete(email);
      return result;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        const failures = this.emailFailures.get(email) || [];
        failures.push(Date.now());
        this.emailFailures.set(email, failures);
        // 地址不存在与密码错误不区分，避免被用来枚举邮箱
        throw new UnauthorizedException('邮箱地址或密码不正确');
      }
      throw err;
    }
  }

  async listMessages(ip: string, email: string, password: string, page: number, pageSize: number) {
    return this.withAuth(ip, email, password, (creds) =>
      this.imap.listMessages(creds, Math.max(1, page || 1), Math.min(50, Math.max(1, pageSize || 20))),
    );
  }

  async getMessage(ip: string, email: string, password: string, uid: number) {
    return this.withAuth(ip, email, password, (creds) => this.imap.getMessage(creds, uid));
  }
}
