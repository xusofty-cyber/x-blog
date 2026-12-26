import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createPool, type Pool } from 'mysql2/promise';
import { ImapService } from '../mail/imap.service';

export interface UlifeMailboxRow {
  email: string;
  domain: string;
  quotaMb: number;
  active: boolean;
  createdAt: string | null;
  museRegistered: boolean;
  museRegisteredAt: string | null;
  harkRegistered: boolean;
  harkRegisteredAt: string | null;
}

export interface MailboxesListResult {
  items: UlifeMailboxRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: { total: number; registered: number; unregistered: number; harkRegistered: number; harkUnregistered: number };
  domains: { domain: string; total: number; registered: number; harkRegistered: number }[];
}

export const MAIL_DOMAINS = ['ulife.vip', 'xsofty.us.ci', 'agentslife.cc.cd', 'tmpemail.ccwu.cc', 'utime.cloud'] as const;

const EMAIL_RE = /^[a-z0-9]{2,12}@(ulife\.vip|xsofty\.us\.ci|agentslife\.cc\.cd|tmpemail\.ccwu\.cc|utime\.cloud)$/;

/**
 * 正式邮局（MariaDB mailserver.accounts）的后台管理，两个域名共用一套：
 * ulife.vip、xsofty.us.ci、agentslife.cc.cd、tmpemail.ccwu.cc、utime.cloud（同机多域托管）。
 *
 * 安全边界：
 * - 只读邮箱、域名、配额、状态与 Muse / hark.com 注册标识字段，绝不 SELECT 密码列
 *   （password_plain / password_hash）；数据库用户也只授予这些列的权限。
 * - 收件查看不走单邮箱密码：用 Dovecot 主用户（master user）登录
 *   `邮箱*master`，主密码只存在服务器 .env（ULIFE_MAIL_MASTER_PASSWORD）。
 * - 邮箱地址只接受两个域名的小写本地段，且一律用参数化查询，杜绝注入。
 */
@Injectable()
export class MailboxesService {
  private readonly logger = new Logger(MailboxesService.name);
  private pool: Pool | null = null;
  private poolError: string | null = null;

  constructor(private readonly imap: ImapService) {}

  private getPool(): Pool {
    if (this.pool) return this.pool;
    const host = process.env.ULIFE_MAIL_DB_HOST;
    const user = process.env.ULIFE_MAIL_DB_USER;
    const password = process.env.ULIFE_MAIL_DB_PASSWORD;
    if (!host || !user || !password) {
      throw new BadGatewayException('ulife 邮箱数据库未配置（ULIFE_MAIL_DB_HOST/USER/PASSWORD）');
    }
    try {
      this.pool = createPool({
        host,
        port: Number(process.env.ULIFE_MAIL_DB_PORT || 3306),
        user,
        password,
        database: process.env.ULIFE_MAIL_DB_NAME || 'mailserver',
        connectionLimit: 3,
        // 列表查询是只读 SELECT + 标识 UPDATE，不需要多语句
        multipleStatements: false,
      });
    } catch (err) {
      this.poolError = (err as Error)?.message || '创建数据库连接池失败';
      throw new BadGatewayException(`ulife 邮箱数据库连接失败：${this.poolError}`);
    }
    return this.pool;
  }

  private assertEmail(email: string): void {
    if (!EMAIL_RE.test(email)) {
      throw new BadRequestException('邮箱地址不合法，仅支持 ulife.vip / xsofty.us.ci / agentslife.cc.cd / tmpemail.ccwu.cc / utime.cloud 邮箱');
    }
  }

  private static toRow(r: any): UlifeMailboxRow {
    return {
      email: r.email,
      domain: r.domain || String(r.email).split('@')[1] || '',
      quotaMb: Number(r.quota_mb) || 0,
      active: r.active === 1 || r.active === true,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
      museRegistered: r.muse_registered === 1 || r.muse_registered === true,
      museRegisteredAt: r.muse_registered_at ? new Date(r.muse_registered_at).toISOString() : null,
      harkRegistered: r.hark_registered === 1 || r.hark_registered === true,
      harkRegisteredAt: r.hark_registered_at ? new Date(r.hark_registered_at).toISOString() : null,
    };
  }

  // LIKE 转义改用 '!' 做转义符：反斜杠在 JS 字符串与 SQL 字符串里要各转一次，
  // 写成 ESCAPE '\' 会发到 MariaDB 变成未闭合的 '\''，搜索必报语法错误（2026-12-11 实测）
  private static escapeLike(s: string): string {
    return s.replace(/[!%_]/g, (c) => `!${c}`);
  }

  async listMailboxes(opts: {
    search?: string;
    registered?: 'all' | 'registered' | 'unregistered';
    harkRegistered?: 'all' | 'registered' | 'unregistered';
    domain?: string;
    page: number;
    pageSize: number;
  }): Promise<MailboxesListResult> {
    const pool = this.getPool();
    const domain = (opts.domain || '').trim();
    if (domain && !(MAIL_DOMAINS as readonly string[]).includes(domain)) {
      throw new BadRequestException('不支持的邮箱域名');
    }
    const search = (opts.search || '').trim().slice(0, 64);
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (domain) {
      conditions.push('domain = ?');
      params.push(domain);
    }
    if (search) {
      conditions.push("email LIKE ? ESCAPE '!'");
      params.push(`%${MailboxesService.escapeLike(search)}%`);
    }
    if (opts.registered === 'registered') conditions.push('muse_registered = 1');
    if (opts.registered === 'unregistered') conditions.push('muse_registered = 0');
    if (opts.harkRegistered === 'registered') conditions.push('hark_registered = 1');
    if (opts.harkRegistered === 'unregistered') conditions.push('hark_registered = 0');
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const page = Math.max(1, opts.page || 1);
    const pageSize = Math.min(100, Math.max(1, opts.pageSize || 20));
    const offset = (page - 1) * pageSize;

    try {
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM accounts ${where}`,
        params,
      );
      const total = Number((countRows as any[])[0]?.total || 0);
      const [rows] = await pool.query(
        'SELECT email, domain, quota_mb, active, created_at, muse_registered, muse_registered_at, hark_registered, hark_registered_at ' +
          `FROM accounts ${where} ORDER BY email ASC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
      // 汇总只跟域名筛选走（不跟搜索/注册筛选），页面上的计数与当前域名一致
      const [summaryRows] = await pool.query(
        'SELECT COUNT(*) AS total, COALESCE(SUM(muse_registered = 1), 0) AS registered, COALESCE(SUM(hark_registered = 1), 0) AS hark_registered FROM accounts' +
          (domain ? ' WHERE domain = ?' : ''),
        domain ? [domain] : [],
      );
      const summaryTotal = Number((summaryRows as any[])[0]?.total || 0);
      const summaryRegistered = Number((summaryRows as any[])[0]?.registered || 0);
      const summaryHarkRegistered = Number((summaryRows as any[])[0]?.hark_registered || 0);
      const [domainRows] = await pool.query(
        'SELECT domain, COUNT(*) AS total, COALESCE(SUM(muse_registered = 1), 0) AS registered, COALESCE(SUM(hark_registered = 1), 0) AS hark_registered ' +
          'FROM accounts GROUP BY domain ORDER BY domain ASC',
      );
      return {
        items: (rows as any[]).map(MailboxesService.toRow),
        total,
        page,
        pageSize,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        summary: {
          total: summaryTotal,
          registered: summaryRegistered,
          unregistered: summaryTotal - summaryRegistered,
          harkRegistered: summaryHarkRegistered,
          harkUnregistered: summaryTotal - summaryHarkRegistered,
        },
        domains: (domainRows as any[]).map((r) => ({
          domain: r.domain,
          total: Number(r.total || 0),
          registered: Number(r.registered || 0),
          harkRegistered: Number(r.hark_registered || 0),
        })),
      };
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      this.logger.warn(`邮箱列表查询失败: ${(err as Error)?.message?.slice(0, 200)}`);
      throw new BadGatewayException('无法读取邮箱列表，请稍后重试');
    }
  }

  async getMailbox(email: string): Promise<UlifeMailboxRow> {
    this.assertEmail(email);
    const pool = this.getPool();
    try {
      const [rows] = await pool.query(
        'SELECT email, domain, quota_mb, active, created_at, muse_registered, muse_registered_at, hark_registered, hark_registered_at FROM accounts WHERE email = ?',
        [email],
      );
      const row = (rows as any[])[0];
      if (!row) throw new NotFoundException('未找到该邮箱');
      return MailboxesService.toRow(row);
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.warn(`邮箱查询失败: ${(err as Error)?.message?.slice(0, 200)}`);
      throw new BadGatewayException('无法读取邮箱列表，请稍后重试');
    }
  }

  async setRegistered(email: string, registered: boolean): Promise<UlifeMailboxRow> {
    return this.setFlag(email, registered, 'muse');
  }

  async setHarkRegistered(email: string, registered: boolean): Promise<UlifeMailboxRow> {
    return this.setFlag(email, registered, 'hark');
  }

  private async setFlag(
    email: string,
    registered: boolean,
    kind: 'muse' | 'hark',
  ): Promise<UlifeMailboxRow> {
    this.assertEmail(email);
    const pool = this.getPool();
    // 列名是内部固定枚举，不来自用户输入
    const flagCol = kind === 'muse' ? 'muse_registered' : 'hark_registered';
    const atCol = kind === 'muse' ? 'muse_registered_at' : 'hark_registered_at';
    try {
      const [result] = await pool.query(
        `UPDATE accounts SET ${flagCol} = ?, ${atCol} = ? WHERE email = ?`,
        [registered ? 1 : 0, registered ? new Date() : null, email],
      );
      if ((result as any).affectedRows === 0) {
        throw new NotFoundException('未找到该邮箱');
      }
      const [rows] = await pool.query(
        'SELECT email, domain, quota_mb, active, created_at, muse_registered, muse_registered_at, hark_registered, hark_registered_at FROM accounts WHERE email = ?',
        [email],
      );
      const row = (rows as any[])[0];
      if (!row) throw new NotFoundException('未找到该邮箱');
      return MailboxesService.toRow(row);
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.warn(`邮箱标识更新失败: ${(err as Error)?.message?.slice(0, 200)}`);
      throw new BadGatewayException(
        kind === 'muse' ? '更新 Muse 注册标识失败，请稍后重试' : '更新 hark.com 注册标识失败，请稍后重试',
      );
    }
  }

  private async credsFor(email: string) {
    this.assertEmail(email);
    const pool = this.getPool();
    let exists = false;
    try {
      const [rows] = await pool.query('SELECT email FROM accounts WHERE email = ? AND active = 1', [email]);
      exists = (rows as any[]).length > 0;
    } catch (err) {
      this.logger.warn(`邮箱存在性校验失败: ${(err as Error)?.message?.slice(0, 200)}`);
      throw new BadGatewayException('无法读取邮箱列表，请稍后重试');
    }
    if (!exists) throw new NotFoundException('未找到该邮箱');
    const masterPassword = process.env.ULIFE_MAIL_MASTER_PASSWORD;
    if (!masterPassword) {
      throw new BadGatewayException('ulife 邮箱主用户未配置（ULIFE_MAIL_MASTER_PASSWORD）');
    }
    return {
      imapHost: process.env.ULIFE_MAIL_IMAP_HOST || 'host.docker.internal',
      imapPort: Number(process.env.ULIFE_MAIL_IMAP_PORT || 993),
      // Dovecot 主用户登录：<邮箱>*<主用户名>，主密码一次登录任意邮箱
      username: `${email}*${process.env.ULIFE_MAIL_MASTER_USER || 'master'}`,
      authCode: masterPassword,
      // mail.ulife.vip 已换 Let's Encrypt，IMAP 校验证书（两域名共用此主机登录）
      rejectUnauthorized: true,
      label: `${email.split('@')[1]} 邮箱`,
    };
  }

  async listMessages(email: string, page: number, pageSize: number, q?: string) {
    const creds = await this.credsFor(email);
    return this.imap.listMessages(creds, page, pageSize, q);
  }

  async getMessage(email: string, uid: number) {
    const creds = await this.credsFor(email);
    return this.imap.getMessage(creds, uid);
  }

  async markRead(email: string, uid: number) {
    const creds = await this.credsFor(email);
    await this.imap.markRead(creds, uid);
    return { ok: true };
  }

  async deleteMessage(email: string, uid: number) {
    const creds = await this.credsFor(email);
    await this.imap.deleteMessage(creds, uid);
    return { ok: true };
  }

  async deleteAllMessages(email: string) {
    const creds = await this.credsFor(email);
    const result = await this.imap.deleteAllMessages(creds);
    return { ok: true, deleted: result.deleted, failed: result.failed };
  }

  async getAttachment(email: string, uid: number, index: number) {
    const creds = await this.credsFor(email);
    return this.imap.getAttachment(creds, uid, index);
  }
}
