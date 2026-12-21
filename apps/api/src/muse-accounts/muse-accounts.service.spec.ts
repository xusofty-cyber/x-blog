import { MuseAccountsService } from './muse-accounts.service';

// MUSE 管理单测：内存假 Prisma/IMAP，验证密钥只进不出、
// 列表只给算好的码、邮箱验证码按域名走对凭据路径。
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

function makeService() {
  const accounts: any[] = [];
  const mailboxes: any[] = [
    {
      email: 'someone@qq.com',
      imapHost: 'imap.qq.com',
      imapPort: 993,
      qqGroup: { encryptedAuthCode: 'enc:qq-auth-code' },
    },
  ];
  let seq = 0;
  const prisma: any = {
    museAccount: {
      findMany: async () => accounts,
      findUnique: async ({ where }: any) =>
        accounts.find((a) => a.id === where.id || a.email === where.email) ?? null,
      create: async ({ data }: any) => {
        const a = { id: `a${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        accounts.push(a);
        return a;
      },
      update: async ({ where, data }: any) => {
        const a = accounts.find((x) => x.id === where.id);
        Object.assign(a, data);
        return a;
      },
      delete: async ({ where }: any) => {
        const i = accounts.findIndex((x) => x.id === where.id);
        return accounts.splice(i, 1)[0];
      },
    },
    mailAccount: {
      findUnique: async ({ where }: any) =>
        mailboxes.find((m) => m.email === where.email) ?? null,
    },
  };
  const crypto: any = {
    encrypt: (s: string) => `enc:${s}`,
    decrypt: (s: string) => s.replace(/^enc:/, ''),
  };
  const imapCalls: any[] = [];
  const imap: any = {
    listMessages: async (creds: any, _page: number, _size: number, q?: string) => {
      imapCalls.push({ creds, q });
      return {
        items: [
          {
            uid: 42,
            from: 'Muse <noreply@muse.ai>',
            subject: 'Your Muse verification code',
            date: '2026-12-21T03:00:00.000Z',
            seen: false,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      };
    },
    getMessage: async () => ({
      uid: 42,
      from: 'Muse <noreply@muse.ai>',
      to: '',
      subject: 'Your Muse verification code',
      date: '2026-12-21T03:00:00.000Z',
      seen: false,
      text: 'Your verification code is 246810.',
      html: null,
      attachments: [],
    }),
  };
  return { service: new MuseAccountsService(prisma, crypto, imap), accounts, imapCalls };
}

describe('MuseAccountsService', () => {
  it('creates with encrypted secret and lists only the computed code', async () => {
    const { service, accounts } = makeService();
    const created = await service.create({
      name: '云测试',
      email: 'Test@Ulife.vip',
      totpSecret: SECRET,
    });
    expect(accounts[0].encryptedTotpSecret).toBe(`enc:${SECRET}`);
    expect(created.email).toBe('test@ulife.vip');
    expect(created.totpCode).toMatch(/^\d{6}$/);
    const { accounts: listed, secondsRemaining } = await service.list();
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(SECRET);
    expect(JSON.stringify(listed)).not.toContain('encryptedTotpSecret');
    expect(secondsRemaining).toBeGreaterThanOrEqual(1);
    expect(secondsRemaining).toBeLessThanOrEqual(30);
  });

  it('rejects invalid secret and duplicate email', async () => {
    const { service } = makeService();
    await expect(
      service.create({ name: 'x', email: 'a@ulife.vip', totpSecret: 'not!base32' }),
    ).rejects.toThrow('2FA 密钥格式不正确');
    await service.create({ name: 'x', email: 'a@ulife.vip', totpSecret: SECRET });
    await expect(
      service.create({ name: 'y', email: 'a@ulife.vip', totpSecret: SECRET }),
    ).rejects.toThrow('已经添加过');
  });

  it('fetches email code via QQ group credentials', async () => {
    const { service, imapCalls } = makeService();
    const created = await service.create({
      name: '云QQ',
      email: 'someone@qq.com',
      totpSecret: SECRET,
    });
    const result = await service.emailCode(created.id);
    expect(result.code).toBe('246810');
    expect(imapCalls[0].creds.username).toBe('someone@qq.com');
    expect(imapCalls[0].creds.authCode).toBe('qq-auth-code');
    expect(imapCalls[0].q).toBe('muse');
  });

  it('fetches email code via mail-server master user for ulife.vip', async () => {
    process.env.ULIFE_MAIL_MASTER_PASSWORD = 'master-pass';
    const { service, imapCalls } = makeService();
    const created = await service.create({
      name: '云邮局',
      email: 'someone@ulife.vip',
      totpSecret: SECRET,
    });
    const result = await service.emailCode(created.id);
    expect(result.code).toBe('246810');
    expect(imapCalls[0].creds.username).toBe('someone@ulife.vip*master');
    delete process.env.ULIFE_MAIL_MASTER_PASSWORD;
  });

  it('errors clearly when the mailbox is not configured in mail admin', async () => {
    const { service } = makeService();
    const created = await service.create({
      name: '云未配',
      email: 'nobody@qq.com',
      totpSecret: SECRET,
    });
    await expect(service.emailCode(created.id)).rejects.toThrow('还没有配置');
  });
});
