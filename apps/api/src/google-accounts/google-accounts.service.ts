import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailCryptoService } from '../mail/crypto.service';
import { CreateGoogleAccountDto, UpdateGoogleAccountDto } from './dto/google-account.dto';
import { isValidTotpSecret, totpCode, totpSecondsRemaining } from '../common/totp';

/**
 * Google 管理：每个账号的名称（可空）、邮箱 + 加密的 2FA 密钥。
 * 与 MUSE/GitHub 管理同一套口径：密钥 AES-256-GCM 加密（MAIL_ENCRYPTION_KEY，绝不更换），
 * 接口永远只返回算好的当前 6 位码，密钥本身不回显、不写日志；密码不入库。
 */
@Injectable()
export class GoogleAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: MailCryptoService,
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
    const accounts = await this.prisma.googleAccount.findMany({
      orderBy: [{ email: 'asc' }],
    });
    const now = Date.now();
    return {
      accounts: accounts.map((a: any) => this.publicAccount(a, now)),
      secondsRemaining: totpSecondsRemaining(now),
    };
  }

  async create(dto: CreateGoogleAccountDto) {
    const email = dto.email.trim().toLowerCase();
    const secret = dto.totpSecret.trim();
    if (!isValidTotpSecret(secret)) {
      throw new BadRequestException('2FA 密钥格式不正确，应为 base32（可带空格分组）');
    }
    const existing = await this.prisma.googleAccount.findUnique({ where: { email } });
    if (existing) throw new ConflictException('该邮箱的 Google 账号已经添加过');
    const created = await this.prisma.googleAccount.create({
      data: {
        name: (dto.name || '').trim(),
        email,
        encryptedTotpSecret: this.crypto.encrypt(secret),
      },
    });
    return this.publicAccount(created, Date.now());
  }

  async update(id: string, dto: UpdateGoogleAccountDto) {
    const account = await this.getOrThrow(id);
    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== account.email) {
        const existing = await this.prisma.googleAccount.findUnique({ where: { email } });
        if (existing) throw new ConflictException('该邮箱的 Google 账号已经添加过');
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
    const updated = await this.prisma.googleAccount.update({ where: { id }, data });
    return this.publicAccount(updated, Date.now());
  }

  async delete(id: string) {
    await this.getOrThrow(id);
    await this.prisma.googleAccount.delete({ where: { id } });
    return { ok: true };
  }

  private async getOrThrow(id: string) {
    const account = await this.prisma.googleAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('未找到该 Google 账号');
    return account;
  }
}
