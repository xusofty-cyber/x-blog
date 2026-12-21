import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailCryptoService } from './crypto.service';
import { ImapService } from './imap.service';
import { CreateMailAccountDto } from './dto/create-mail-account.dto';
import { UpdateMailAccountDto } from './dto/update-mail-account.dto';
import { AddMailboxDto, CreateQqGroupDto } from './dto/create-qq-group.dto';
import { ImportGroupItemDto } from './dto/import-groups.dto';
import { UpdateMailboxDto, UpdateQqGroupDto } from './dto/update-qq-group.dto';
import { dedupeUnifiedItems, UnifiedItem } from './unified-dedupe';
import { groupBatchDeleteItems, normalizeBatchDeleteItems } from './batch-delete';

function publicAccount(a: any) {
  return a;
}

function publicGroup(g: any) {
  const { encryptedAuthCode, mailAccounts, ...rest } = g;
  return { ...rest, mailboxes: mailAccounts.map(publicAccount) };
}

export type ImportGroupResult = {
  label: string;
  status: 'created' | 'partial' | 'updated' | 'exists' | 'failed';
  message: string;
};

// 服务商由邮箱域名推断，不新增数据库迁移：
// - @163.com -> imap.163.com（网易 163，客户端授权密码，非登录密码）
// - @yeah.net -> imap.yeah.net（网易 yeah.net，客户端授权密码，非登录密码）
// - QQ 系（@qq.com、@foxmail.com）-> imap.qq.com，与之前保持一致
// 163 / yeah.net 分组与 QQ 分组绝不能混在一个组里，否则共用一个授权码时必有一方登录失败。
export function imapHostForEmail(email: string): string {
  const e = email.trim().toLowerCase();
  if (e.endsWith('@163.com')) return 'imap.163.com';
  if (e.endsWith('@yeah.net')) return 'imap.yeah.net';
  return 'imap.qq.com';
}

function is163Email(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@163.com');
}

export function isYeahEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@yeah.net');
}

function is163Mailbox(m: any): boolean {
  return m.mailboxType === '163' || is163Email(m.email);
}

function isYeahMailbox(m: any): boolean {
  return m.mailboxType === 'yeah' || isYeahEmail(m.email);
}

// 邮箱所属服务商：qq / 163 / yeah（yeah.net）
export function providerOf(email: string): 'qq' | '163' | 'yeah' {
  const e = email.trim().toLowerCase();
  if (e.endsWith('@163.com')) return '163';
  if (e.endsWith('@yeah.net')) return 'yeah';
  return 'qq';
}

export function providerOfMailbox(m: any): 'qq' | '163' | 'yeah' {
  if (m.mailboxType === '163' || is163Email(m.email)) return '163';
  if (m.mailboxType === 'yeah' || isYeahEmail(m.email)) return 'yeah';
  return 'qq';
}

@Injectable()
export class MailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: MailCryptoService,
    private readonly imap: ImapService,
  ) {}

  async listAccounts() {
    const accounts = await this.prisma.mailAccount.findMany({ orderBy: { createdAt: 'asc' } });
    return accounts.map(publicAccount);
  }

  private async getAccountOrThrow(id: string) {
    const account = await this.prisma.mailAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('未找到该邮箱账号');
    return account;
  }

  async createAccount(dto: CreateMailAccountDto) {
    // 旧接口保留兼容：新账号自动成为一个只有 1 个邮箱的 QQ 分组
    const group = await this.createGroup({
      label: dto.label,
      email: dto.email,
      authCode: dto.authCode,
      mailboxType: 'numeric',
    } as any);
    return group.mailboxes[0];
  }

  async listGroups() {
    const groups = await this.prisma.qqGroup.findMany({
      orderBy: { createdAt: 'asc' },
      include: { mailAccounts: { orderBy: { createdAt: 'asc' } } },
    });
    return groups.map(publicGroup);
  }

  private async getGroupOrThrow(id: string) {
    const group = await this.prisma.qqGroup.findUnique({
      where: { id },
      include: { mailAccounts: { orderBy: { createdAt: 'asc' } } },
    });
    if (!group) throw new NotFoundException('未找到该 QQ');
    return group;
  }

  async createGroup(dto: CreateQqGroupDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.mailAccount.findUnique({ where: { email } });
    if (existing) throw new ConflictException('该邮箱已经添加过');
    // 类型与域名必须一致，防止把 163 / yeah.net 邮箱建进 QQ 组（或反之），否则共用授权码必失败
    if (dto.mailboxType === '163' && !is163Email(email)) {
      throw new BadRequestException('163 类型的邮箱必须以 @163.com 结尾');
    }
    if (dto.mailboxType !== '163' && is163Email(email)) {
      throw new BadRequestException('163 邮箱请用 163 类型新建分组，不能放进 QQ 分组');
    }
    if (dto.mailboxType === 'yeah' && !isYeahEmail(email)) {
      throw new BadRequestException('yeah.net 类型的邮箱必须以 @yeah.net 结尾');
    }
    if (dto.mailboxType !== 'yeah' && isYeahEmail(email)) {
      throw new BadRequestException('yeah.net 邮箱请用 yeah.net 类型新建分组，不能放进 QQ 分组');
    }
    const creds = { imapHost: imapHostForEmail(email), imapPort: 993, username: email, authCode: dto.authCode.trim() };
    // 先测 IMAP 登录，通了才保存；失败时不落库，避免存错授权码
    await this.imap.testConnection(creds);
    const group = await this.prisma.qqGroup.create({
      data: {
        label: dto.label.trim(),
        encryptedAuthCode: this.crypto.encrypt(creds.authCode),
        mailAccounts: {
          create: {
            label: dto.label.trim(),
            email,
            imapHost: creds.imapHost,
            imapPort: creds.imapPort,
            username: email,
            mailboxType: dto.mailboxType,
            lastTestedAt: new Date(),
            lastError: null,
          },
        },
      },
      include: { mailAccounts: { orderBy: { createdAt: 'asc' } } },
    });
    return publicGroup(group);
  }

  async updateGroup(id: string, dto: UpdateQqGroupDto) {
    const group = await this.getGroupOrThrow(id);
    const data: any = {};
    if (dto.label !== undefined && dto.label.trim() !== '') data.label = dto.label.trim();
    if (dto.authCode !== undefined && dto.authCode.trim() !== '') {
      const newAuthCode = dto.authCode.trim();
      // 总授权码换了：用组下所有邮箱各测一次登录，任何一个失败都不保存
      for (const m of group.mailAccounts) {
        try {
          await this.imap.testConnection({
            imapHost: m.imapHost,
            imapPort: m.imapPort,
            username: m.email,
            authCode: newAuthCode,
          });
        } catch {
          throw new BadRequestException(`用新授权码登录 ${m.email} 失败，请检查该邮箱是否属于该组、或授权码是否正确`);
        }
      }
      data.encryptedAuthCode = this.crypto.encrypt(newAuthCode);
    }
    const updated = await this.prisma.qqGroup.update({
      where: { id },
      data,
      include: { mailAccounts: { orderBy: { createdAt: 'asc' } } },
    });
    if (data.encryptedAuthCode) {
      await this.prisma.mailAccount.updateMany({
        where: { qqGroupId: id },
        data: { lastTestedAt: new Date(), lastError: null },
      });
    }
    return publicGroup(updated);
  }

  async deleteGroup(id: string) {
    await this.getGroupOrThrow(id);
    // 级联删除其下邮箱，授权码随行删除，不留孤儿
    await this.prisma.qqGroup.delete({ where: { id } });
    return { ok: true };
  }

  async addMailbox(groupId: string, dto: AddMailboxDto) {
    const group = await this.getGroupOrThrow(groupId);
    const groupIs163 = group.mailAccounts.some((m: any) => is163Mailbox(m));
    const groupIsYeah = group.mailAccounts.some((m: any) => isYeahMailbox(m));
    const groupProvider = groupIs163 ? '163' : groupIsYeah ? 'yeah' : 'qq';
    const groupIsSingle = groupProvider !== 'qq';
    // 163 / yeah.net 分组只能有 1 个邮箱，且不能与 QQ 邮箱混组；QQ 分组最多 3 个、每类型一个
    if (groupIsSingle) {
      if (dto.mailboxType !== groupProvider || group.mailAccounts.length >= 1) {
        throw new BadRequestException(
          `${groupProvider === '163' ? '163' : 'yeah.net'} 分组只能有 1 个邮箱，不能再加其他邮箱`,
        );
      }
    } else {
      if (dto.mailboxType === '163') {
        throw new BadRequestException('163 邮箱请新建 163 分组，不能加进 QQ 分组');
      }
      if (dto.mailboxType === 'yeah') {
        throw new BadRequestException('yeah.net 邮箱请新建 yeah.net 分组，不能加进 QQ 分组');
      }
      if (group.mailAccounts.length >= 3) {
        throw new BadRequestException('一个 QQ 最多配置 3 个邮箱');
      }
    }
    if (group.mailAccounts.some((m: any) => m.mailboxType === dto.mailboxType)) {
      throw new BadRequestException('该组下已有同类型的邮箱');
    }
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.mailAccount.findUnique({ where: { email } });
    if (existing) throw new ConflictException('该邮箱已经添加过');
    if (groupProvider !== providerOf(email)) {
      throw new BadRequestException('不能把不同服务商的邮箱加进同一个分组');
    }
    // 新邮箱共用该组的总授权码，不再单独填授权码
    const groupAuthCode = this.crypto.decrypt(group.encryptedAuthCode);
    try {
      await this.imap.testConnection({ imapHost: imapHostForEmail(email), imapPort: 993, username: email, authCode: groupAuthCode });
    } catch {
      throw new BadRequestException(`用该组的授权码登录 ${email} 失败，请检查该邮箱是否属于该组、或先更新该组的授权码`);
    }
    const created = await this.prisma.mailAccount.create({
      data: {
        label: group.label,
        email,
        imapHost: imapHostForEmail(email),
        imapPort: 993,
        username: email,
        mailboxType: dto.mailboxType,
        qqGroupId: groupId,
        lastTestedAt: new Date(),
        lastError: null,
      },
    });
    return publicAccount(created);
  }

  // 批量导入：逐行处理，单行失败不影响其他行；已存在的分组只补缺失的邮箱，
  // 绝不修改已有分组的授权码（改码走更新分组，那里会用组下所有邮箱各测一次）。
  // 授权码只在请求里出现，加密保存，结果与日志里都不包含它。
  async importGroups(items: ImportGroupItemDto[]): Promise<{ results: ImportGroupResult[] }> {
    const results: ImportGroupResult[] = [];
    for (const item of items) {
      try {
        results.push(await this.importOneGroup(item));
      } catch (err) {
        results.push({
          label: item.label,
          status: 'failed',
          message: err instanceof Error ? err.message : '导入失败',
        });
      }
    }
    return { results };
  }

  private async importOneGroup(item: ImportGroupItemDto): Promise<ImportGroupResult> {
    const mailboxes = item.mailboxes.map((m) => ({
      email: m.email.trim().toLowerCase(),
      mailboxType: m.mailboxType,
    }));
    const existing = await this.prisma.mailAccount.findMany({
      where: { email: { in: mailboxes.map((m) => m.email) } },
      select: { email: true, qqGroupId: true },
    });
    if (existing.length > 0) {
      // 分组已存在：只补缺失的邮箱（用组里已存的授权码测登录），不改授权码
      const groupId = existing[0].qqGroupId;
      const missing = mailboxes.filter((m) => !existing.some((e: any) => e.email === m.email));
      if (missing.length === 0) {
        return { label: item.label, status: 'exists', message: '该分组已存在，跳过' };
      }
      const added: string[] = [];
      const failed: { email: string; message: string }[] = [];
      for (const m of missing) {
        try {
          await this.addMailbox(groupId, m);
          added.push(m.email);
        } catch (err) {
          failed.push({ email: m.email, message: err instanceof Error ? err.message : '添加失败' });
        }
      }
      return {
        label: item.label,
        status: added.length > 0 ? 'updated' : 'failed',
        message:
          added.length > 0
            ? `该分组已存在，补加了 ${added.join('、')}` +
              (failed.length
                ? `；${failed.map((f) => `${f.email} 添加失败：${f.message}`).join('；')}`
                : '')
            : failed.map((f) => `${f.email} 添加失败：${f.message}`).join('；'),
      };
    }
    // 新分组：按数字、字母、Foxmail 的顺序挑第一个能登录的邮箱建组，其余再逐个加；
    // 某个邮箱登录失败不拖垮整组，修正后再次导入即可补齐缺失的邮箱
    const order: Record<string, number> = { numeric: 0, letter: 1, foxmail: 2, '163': 0, yeah: 0 };
    const sorted = [...mailboxes].sort(
      (a, b) => (order[a.mailboxType] ?? 9) - (order[b.mailboxType] ?? 9),
    );
    let group: any = null;
    let lastError: unknown = null;
    for (const first of sorted) {
      try {
        group = await this.createGroup({
          label: item.label,
          email: first.email,
          authCode: item.authCode,
          mailboxType: first.mailboxType,
        } as CreateQqGroupDto);
        break;
      } catch (err) {
        lastError = err;
      }
    }
    if (!group) {
      throw lastError instanceof Error ? lastError : new BadRequestException('导入失败');
    }
    const rest = sorted.filter((m) => !group.mailboxes.some((g: any) => g.email === m.email));
    const failed: { email: string; message: string }[] = [];
    for (const m of rest) {
      try {
        await this.addMailbox(group.id, m);
      } catch (err) {
        failed.push({ email: m.email, message: err instanceof Error ? err.message : '添加失败' });
      }
    }
    return {
      label: item.label,
      status: failed.length === 0 ? 'created' : 'partial',
      message:
        failed.length === 0
          ? '已添加，IMAP 登录测试通过'
          : `分组已添加，但 ${failed
              .map((f) => `${f.email} 添加失败：${f.message}`)
              .join('；')}（可修正后再次导入补齐）`,
    };
  }

  async updateMailbox(id: string, dto: UpdateMailboxDto) {
    const account = await this.getAccountOrThrow(id);
    const data: any = {};
    let newEmail = account.email;
    if (dto.email !== undefined) {
      newEmail = dto.email.trim().toLowerCase();
      if (newEmail !== account.email) {
        const existing = await this.prisma.mailAccount.findUnique({ where: { email: newEmail } });
        if (existing) throw new ConflictException('该邮箱已经添加过');
        data.email = newEmail;
        data.username = newEmail;
      }
    }
    if (dto.mailboxType !== undefined) {
      const siblings = await this.prisma.mailAccount.findMany({ where: { qqGroupId: account.qqGroupId } });
      if (siblings.some((m: any) => m.id !== id && m.mailboxType === dto.mailboxType)) {
        throw new BadRequestException('该组下已有同类型的邮箱');
      }
      // 不能把类型改成不同服务商的类型（QQ <-> 163 <-> yeah.net），否则共用授权码必失败
      if (providerOfMailbox({ mailboxType: dto.mailboxType, email: account.email }) !== providerOfMailbox(account)) {
        throw new BadRequestException('不能把邮箱类型改成不同服务商的类型，请删除后按新服务商重新添加');
      }
      data.mailboxType = dto.mailboxType;
    }
    // 邮箱变了才重测 IMAP，用该组的总授权码测；只改类型不重测
    if (newEmail !== account.email) {
      // 不能把邮箱改成不同服务商的邮箱
      if (providerOf(newEmail) !== providerOfMailbox(account)) {
        throw new BadRequestException('不能把邮箱改成不同服务商的邮箱，请删除后按新服务商重新添加');
      }
      const group = await this.prisma.qqGroup.findUnique({ where: { id: account.qqGroupId } });
      if (!group) throw new NotFoundException('未找到该组');
      const groupAuthCode = this.crypto.decrypt(group.encryptedAuthCode);
      try {
        await this.imap.testConnection({
          imapHost: imapHostForEmail(newEmail),
          imapPort: account.imapPort,
          username: newEmail,
          authCode: groupAuthCode,
        });
      } catch {
        throw new BadRequestException(`用该组的授权码登录 ${newEmail} 失败，请检查该邮箱是否属于该组、或先更新该组的授权码`);
      }
      data.lastTestedAt = new Date();
      data.lastError = null;
    }
    const updated = await this.prisma.mailAccount.update({ where: { id }, data });
    return publicAccount(updated);
  }

  async deleteMailbox(id: string) {
    const account = await this.getAccountOrThrow(id);
    await this.prisma.mailAccount.delete({ where: { id } });
    // 删掉最后一个邮箱后，分组自动消失，不留空分组
    const remaining = await this.prisma.mailAccount.count({ where: { qqGroupId: account.qqGroupId } });
    if (remaining === 0) {
      await this.prisma.qqGroup.delete({ where: { id: account.qqGroupId } }).catch(() => undefined);
    }
    return { ok: true };
  }

  async updateAccount(id: string, dto: UpdateMailAccountDto) {
    // 旧接口保留兼容：授权码现在是分组总码，改码走分组更新（用组下所有邮箱各测一次）
    const account = await this.getAccountOrThrow(id);
    if (dto.authCode !== undefined && dto.authCode.trim() !== '') {
      await this.updateGroup(account.qqGroupId, { authCode: dto.authCode });
    }
    const data: any = {};
    if (dto.label !== undefined) data.label = dto.label.trim();
    const updated = await this.prisma.mailAccount.update({ where: { id }, data });
    return publicAccount(updated);
  }

  async deleteAccount(id: string) {
    // 旧接口保留兼容：走统一的邮箱删除逻辑（含空分组清理）
    return this.deleteMailbox(id);
  }

  private async credsFor(id: string) {
    const account = await this.getAccountOrThrow(id);
    const group = await this.prisma.qqGroup.findUnique({ where: { id: account.qqGroupId } });
    if (!group) throw new NotFoundException('未找到该 QQ');
    return {
      account,
      creds: {
        imapHost: account.imapHost,
        imapPort: account.imapPort,
        username: account.username,
        authCode: this.crypto.decrypt(group.encryptedAuthCode),
      },
    };
  }

  async listRecent(sinceRaw?: string, limitPerMailboxRaw?: number, maxTotalRaw?: number) {
    const now = new Date();
    let since = sinceRaw ? new Date(sinceRaw) : new Date(now.getTime() - 24 * 60 * 60 * 1000);
    if (Number.isNaN(since.getTime())) {
      since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }
    // 防滥用：最多回溯 30 天，不接受未来时间
    const oldest = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    if (since < oldest) since = oldest;
    if (since > now) since = now;
    const limitPerMailbox = Math.min(50, Math.max(1, limitPerMailboxRaw || 20));
    const maxTotal = Math.min(200, Math.max(20, maxTotalRaw || 100));

    const groups = await this.prisma.qqGroup.findMany({
      orderBy: { createdAt: 'asc' },
      include: { mailAccounts: { orderBy: { createdAt: 'asc' } } },
    });
    const items: UnifiedItem[] = [];
    const failed: { mailboxId: string; email: string; groupLabel: string; error: string }[] = [];
    let mailboxesTotal = 0;

    // 每个邮箱都要单独登一次 IMAP（用户名不同，不能复用连接），
    // 11 个分组约 30 个邮箱：4 路并发，既不把 QQ/163 登录打爆，也不用等一分多钟
    const jobs: { account: any; group: any; authCode: string }[] = [];
    for (const group of groups) {
      let authCode: string;
      try {
        authCode = this.crypto.decrypt(group.encryptedAuthCode);
      } catch {
        for (const m of group.mailAccounts) {
          mailboxesTotal += 1;
          failed.push({ mailboxId: m.id, email: m.email, groupLabel: group.label, error: '该组授权码无法解密，请重新更新授权码' });
        }
        continue;
      }
      for (const m of group.mailAccounts) {
        mailboxesTotal += 1;
        jobs.push({ account: m, group, authCode });
      }
    }
    const CONCURRENCY = 4;
    for (let i = 0; i < jobs.length; i += CONCURRENCY) {
      const chunk = jobs.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        chunk.map(async ({ account, group, authCode }) => {
          const list = await this.imap.listRecent(
            { imapHost: account.imapHost, imapPort: account.imapPort, username: account.username, authCode },
            since,
            limitPerMailbox,
          );
          return { account, group, list };
        }),
      );
      results.forEach((r, idx) => {
        const { account, group } = chunk[idx];
        if (r.status === 'fulfilled') {
          for (const m of r.value.list) {
            items.push({
              mailboxId: account.id,
              mailboxEmail: account.email,
              mailboxType: account.mailboxType,
              groupId: group.id,
              groupLabel: group.label,
              uid: m.uid,
              from: m.from,
              subject: m.subject,
              date: m.date,
              seen: m.seen,
              messageId: m.messageId,
            });
          }
        } else {
          // 单个邮箱失败（最常见是授权码过期）只记进 failed，不让整个聚合失败
          const msg = (r.reason as Error)?.message || '无法连接邮箱，请稍后重试';
          failed.push({ mailboxId: account.id, email: account.email, groupLabel: group.label, error: msg.slice(0, 120) });
        }
      });
    }
    items.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    // 同一 QQ 的三个别名邮箱会拉到同一封：同一分组内去重，只留一份（代表份通常是数字邮箱）
    const deduped = dedupeUnifiedItems(items);
    return {
      items: deduped.items.slice(0, maxTotal),
      total: deduped.items.length,
      duplicatesRemoved: deduped.duplicatesRemoved,
      since: since.toISOString(),
      checkedAt: now.toISOString(),
      mailboxesTotal,
      mailboxesOk: mailboxesTotal - failed.length,
      mailboxesFailed: failed.length,
      failed,
    };
  }

  async listMessages(id: string, page: number, pageSize: number, q?: string) {
    const { creds } = await this.credsFor(id);
    return this.imap.listMessages(creds, page, pageSize, q);
  }

  async getMessage(id: string, uid: number) {
    const { creds } = await this.credsFor(id);
    return this.imap.getMessage(creds, uid);
  }

  async markRead(id: string, uid: number) {
    const { creds } = await this.credsFor(id);
    await this.imap.markRead(creds, uid);
    return { ok: true };
  }

  async deleteMessage(id: string, uid: number) {
    const { creds } = await this.credsFor(id);
    await this.imap.deleteMessage(creds, uid);
    return { ok: true };
  }

  /**
   * 批量删除：按邮箱分组，每邮箱一次 IMAP 连接逐封删。
   * 单个邮箱整体失败（例如授权码过期）或单封失败，都只记进 failed，不让整个批量失败；
   * 同一 QQ 三个别名去重后只剩一份代表份，删它即删共享收件箱里的那封，不会残留副本。
   */
  async batchDelete(rawItems: unknown) {
    const items = normalizeBatchDeleteItems(rawItems);
    const groups = groupBatchDeleteItems(items);
    const deleted: { mailboxId: string; email: string; uid: number }[] = [];
    const failed: { mailboxId: string; email: string; uid: number; error: string }[] = [];
    for (const { mailboxId, uids } of groups) {
      let account: any;
      let creds: any;
      try {
        ({ account, creds } = await this.credsFor(mailboxId));
      } catch (err) {
        const msg = (err as Error)?.message || '未找到该邮箱';
        for (const uid of uids) failed.push({ mailboxId, email: '', uid, error: msg.slice(0, 120) });
        continue;
      }
      let results: { uid: number; ok: boolean; error?: string }[];
      try {
        results = await this.imap.deleteMessages(creds, uids);
      } catch (err) {
        const msg = (err as Error)?.message || '无法连接邮箱，请稍后重试';
        for (const uid of uids) failed.push({ mailboxId, email: account.email, uid, error: msg.slice(0, 120) });
        continue;
      }
      for (const r of results) {
        if (r.ok) deleted.push({ mailboxId, email: account.email, uid: r.uid });
        else failed.push({ mailboxId, email: account.email, uid: r.uid, error: (r.error || '删除失败').slice(0, 120) });
      }
    }
    return {
      total: groups.reduce((n, g) => n + g.uids.length, 0),
      deletedCount: deleted.length,
      failedCount: failed.length,
      deleted,
      failed,
    };
  }

  async getAttachment(id: string, uid: number, index: number) {
    const { creds } = await this.credsFor(id);
    return this.imap.getAttachment(creds, uid, index);
  }
}
