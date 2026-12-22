import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImapService, MailAccountCredentials } from '../mail/imap.service';
import { MailCryptoService } from '../mail/crypto.service';
import { CreateMuseAccountDto, UpdateMuseAccountDto } from './dto/muse-account.dto';
import { isValidTotpSecret, totpCode, totpSecondsRemaining } from '../common/totp';
import {
  extractVerificationCode,
  isAccountNoticeSender,
  isVerificationMail,
  mentionsMuse,
} from './email-code';

// 自建邮局四域名：收件走 Dovecot 主用户，与 ulife 邮箱后台同一套环境变量
const MAIL_DOMAINS = ['ulife.vip', 'xsofty.us.ci', 'agentslife.cc.cd', 'tmpemail.ccwu.cc'];

/**
 * MUSE 管理：每个 Muse 的登录邮箱 + 加密的 2FA 密钥。
 * - 密钥与 QQ 授权码同一套 AES-256-GCM（MAIL_ENCRYPTION_KEY，绝不更换），
 *   接口永远只返回算好的当前 6 位码，密钥本身不回显、不写日志。
 * - 邮箱验证码按需现取：登录哪个 Muse 就登哪个邮箱找最新验证邮件，
 *   不做全量轮询（123 个邮箱轮询太慢，也容易触发 QQ 限制）。
 */
@Injectable()
export class MuseAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: MailCryptoService,
    private readonly imap: ImapService,
  ) {}

  private publicAccount(a: any, atMs: number) {
    let code: string | null = null;
    try {
      code = totpCode(this.crypto.decrypt(a.encryptedTotpSecret), atMs);
    } catch {
      code = null;
    }
    return {
      id: a.id,
      name: a.name,
      email: a.email,
      totpCode: code,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    };
  }

  async list() {
    const accounts = await this.prisma.museAccount.findMany({
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
    });
    const now = Date.now();
    return {
      accounts: accounts.map((a: any) => this.publicAccount(a, now)),
      secondsRemaining: totpSecondsRemaining(now),
    };
  }

  async create(dto: CreateMuseAccountDto) {
    const email = dto.email.trim().toLowerCase();
    const secret = dto.totpSecret.trim();
    if (!isValidTotpSecret(secret)) {
      throw new BadRequestException('2FA 密钥格式不正确，应为 base32（可带空格分组）');
    }
    const existing = await this.prisma.museAccount.findUnique({ where: { email } });
    if (existing) throw new ConflictException('该邮箱的 Muse 已经添加过');
    const created = await this.prisma.museAccount.create({
      data: {
        name: dto.name.trim(),
        email,
        encryptedTotpSecret: this.crypto.encrypt(secret),
      },
    });
    return this.publicAccount(created, Date.now());
  }

  async update(id: string, dto: UpdateMuseAccountDto) {
    const account = await this.getOrThrow(id);
    const data: any = {};
    if (dto.name !== undefined && dto.name.trim() !== '') data.name = dto.name.trim();
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== account.email) {
        const existing = await this.prisma.museAccount.findUnique({ where: { email } });
        if (existing) throw new ConflictException('该邮箱的 Muse 已经添加过');
        data.email = email;
      }
    }
    if (dto.totpSecret !== undefined && dto.totpSecret.trim() !== '') {
      const secret = dto.totpSecret.trim();
      if (!isValidTotpSecret(secret)) {
        throw new BadRequestException('2FA 密钥格式不正确，应为 base32（可带空格分组）');
      }
      data.encryptedTotpSecret = this.crypto.encrypt(secret);
    }
    const updated = await this.prisma.museAccount.update({ where: { id }, data });
    return this.publicAccount(updated, Date.now());
  }

  async delete(id: string) {
    await this.getOrThrow(id);
    await this.prisma.museAccount.delete({ where: { id } });
    return { ok: true };
  }

  private async getOrThrow(id: string) {
    const account = await this.prisma.museAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('未找到该 Muse');
    return account;
  }

  /** 按登录邮箱域名拼 IMAP 凭据：自建邮局走主用户，QQ 系走邮箱分组的总授权码。 */
  private async credsForEmail(email: string): Promise<MailAccountCredentials> {
    const domain = email.split('@')[1] || '';
    if (MAIL_DOMAINS.includes(domain)) {
      const masterPassword = process.env.ULIFE_MAIL_MASTER_PASSWORD;
      if (!masterPassword) {
        throw new BadRequestException('自建邮局主用户未配置，无法读取该邮箱');
      }
      return {
        imapHost: process.env.ULIFE_MAIL_IMAP_HOST || 'host.docker.internal',
        imapPort: Number(process.env.ULIFE_MAIL_IMAP_PORT || 993),
        username: `${email}*${process.env.ULIFE_MAIL_MASTER_USER || 'master'}`,
        authCode: masterPassword,
        label: `${domain} 邮箱`,
        // mail.ulife.vip 是 Let's Encrypt 证书，与 ulife 邮箱后台一致校验证书
        rejectUnauthorized: true,
      };
    }
    const mailbox = await this.prisma.mailAccount.findUnique({
      where: { email },
      include: { qqGroup: true },
    });
    if (!mailbox) {
      throw new BadRequestException(
        `博客邮箱管理里还没有配置 ${email}，先在邮箱管理里添加该邮箱，才能自动取验证码`,
      );
    }
    return {
      imapHost: mailbox.imapHost,
      imapPort: mailbox.imapPort,
      username: mailbox.email,
      authCode: this.crypto.decrypt(mailbox.qqGroup.encryptedAuthCode),
    };
  }

  /**
   * 取该 Muse 邮箱里最新一封验证邮件的 6 位验证码，只返回码和收到时间。
   * 候选按时间从新到旧排，分三档逐封提取：主题像验证邮件的（强信号）→
   * Meta 等账号通知发件人的（次级，只认关键词附近的码）→ 只是提到 Muse 的（弱信号）。
   * 验证邮件实际由 Meta 发出、主题语言随账号地区变（如西语），
   * 所以搜索要带 meta.com 且合并最近 20 封，保证最新一封一定在候选里。
   */
  async emailCode(id: string) {
    const account = await this.getOrThrow(id);
    const creds = await this.credsForEmail(account.email);
    const byUid = new Map<number, { uid: number; from: string; subject: string; date: string | null }>();
    for (const q of ['muse', 'verification', 'meta.com']) {
      try {
        const searched = await this.imap.listMessages(creds, 1, 20, q);
        for (const item of searched.items) byUid.set(item.uid, item);
      } catch {
        // 单路搜索失败不影响其他路
      }
    }
    try {
      const recent = await this.imap.listMessages(creds, 1, 20);
      for (const item of recent.items) byUid.set(item.uid, item);
    } catch {
      // 最近列表失败时用搜索结果兜底
    }
    const candidates = [...byUid.values()];
    candidates.sort(
      (a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime(),
    );
    const strong = candidates.filter((m) => isVerificationMail(m.from, m.subject));
    const notice = candidates.filter(
      (m) => !strong.includes(m) && isAccountNoticeSender(m.from),
    );
    const weak = candidates.filter(
      (m) => !strong.includes(m) && !notice.includes(m) && mentionsMuse(m.from, m.subject),
    );
    for (const [pool, standalone] of [
      [strong, true],
      [notice, false],
      [weak, false],
    ] as const) {
      for (const item of pool.slice(0, 5)) {
        const detail = await this.imap.getMessage(creds, item.uid);
        const body = detail.text || (detail.html || '').replace(/<[^>]+>/g, ' ');
        const code = extractVerificationCode(detail.subject, body, { standalone });
        if (code) {
          return { code, receivedAt: detail.date };
        }
      }
    }
    return { code: null, receivedAt: null };
  }
}
