import { MailService } from './mail.service';

// 批量导入单测：内存假 Prisma + 假 IMAP，验证建组/跳过/补邮箱/单行失败隔离，
// 且结果里绝不出现授权码原文。
function makeService(failUsernames: Set<string> = new Set()) {
  const groups: any[] = [];
  const accounts: any[] = [];
  let seq = 0;
  const prisma: any = {
    mailAccount: {
      findMany: async ({ where }: any) => {
        if (where?.email?.in) return accounts.filter((a) => where.email.in.includes(a.email));
        if (where?.qqGroupId) return accounts.filter((a) => a.qqGroupId === where.qqGroupId);
        return accounts;
      },
      findUnique: async ({ where }: any) =>
        accounts.find((a) => a.email === where.email) ?? null,
      create: async ({ data }: any) => {
        const account = { id: `m${++seq}`, createdAt: new Date(), ...data };
        accounts.push(account);
        return account;
      },
    },
    qqGroup: {
      create: async ({ data }: any) => {
        const group: any = {
          id: `g${++seq}`,
          label: data.label,
          encryptedAuthCode: data.encryptedAuthCode,
          createdAt: new Date(),
        };
        groups.push(group);
        const first = {
          id: `m${++seq}`,
          createdAt: new Date(),
          qqGroupId: group.id,
          ...data.mailAccounts.create,
        };
        accounts.push(first);
        return { ...group, mailAccounts: [first] };
      },
      findUnique: async ({ where }: any) => {
        const group = groups.find((g) => g.id === where.id);
        if (!group) return null;
        return { ...group, mailAccounts: accounts.filter((a) => a.qqGroupId === group.id) };
      },
    },
  };
  const crypto: any = {
    encrypt: (s: string) => `enc:${s}`,
    decrypt: (s: string) => s.replace(/^enc:/, ''),
  };
  const imap: any = {
    testConnection: async ({ username, authCode }: any) => {
      if (authCode === 'wrong-code' || failUsernames.has(username)) {
        throw new Error('IMAP 登录失败');
      }
    },
  };
  return { service: new MailService(prisma, crypto, imap), groups, accounts };
}

const qqItem = (label: string, authCode = 'code-abc-123') => ({
  label,
  authCode,
  mailboxes: [
    { email: `${label}@qq.com`, mailboxType: 'numeric' as const },
    { email: `letter${label}@qq.com`, mailboxType: 'letter' as const },
    { email: `fox${label}@foxmail.com`, mailboxType: 'foxmail' as const },
  ],
});

describe('MailService.importGroups', () => {
  it('creates a new QQ group with all three mailboxes, storing only the encrypted code', async () => {
    const { service, groups, accounts } = makeService();
    const { results } = await service.importGroups([qqItem('10001')]);
    expect(results).toEqual([
      { label: '10001', status: 'created', message: '已添加，IMAP 登录测试通过' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].encryptedAuthCode).toBe('enc:code-abc-123');
    expect(accounts.map((a) => a.email).sort()).toEqual([
      '10001@qq.com',
      'fox10001@foxmail.com',
      'letter10001@qq.com',
    ]);
  });

  it('skips an existing group and never overwrites its stored auth code', async () => {
    const { service, groups, accounts } = makeService();
    await service.importGroups([qqItem('10002', 'original-code')]);
    const { results } = await service.importGroups([qqItem('10002', 'different-code')]);
    expect(results[0].status).toBe('exists');
    expect(groups).toHaveLength(1);
    expect(groups[0].encryptedAuthCode).toBe('enc:original-code');
    expect(accounts).toHaveLength(3);
  });

  it('adds only the missing mailbox to an existing group', async () => {
    const { service, accounts } = makeService();
    await service.importGroups([
      {
        label: '10003',
        authCode: 'code-abc-123',
        mailboxes: [{ email: '10003@qq.com', mailboxType: 'numeric' as const }],
      },
    ]);
    const { results } = await service.importGroups([qqItem('10003')]);
    expect(results[0].status).toBe('updated');
    expect(results[0].message).toContain('letter10003@qq.com');
    expect(accounts).toHaveLength(3);
  });

  it('isolates a failing row: wrong auth code fails that row only', async () => {
    const { service, groups } = makeService();
    const { results } = await service.importGroups([
      qqItem('10004', 'wrong-code'),
      qqItem('10005'),
    ]);
    expect(results.map((r) => r.status)).toEqual(['failed', 'created']);
    expect(groups.map((g) => g.label)).toEqual(['10005']);
  });

  it('falls back to the next mailbox when the numeric login fails, reporting partial', async () => {
    const { service, accounts } = makeService(new Set(['10006@qq.com']));
    const { results } = await service.importGroups([qqItem('10006')]);
    expect(results[0].status).toBe('partial');
    expect(results[0].message).toContain('10006@qq.com');
    expect(accounts.map((a) => a.email).sort()).toEqual([
      'fox10006@foxmail.com',
      'letter10006@qq.com',
    ]);
  });

  it('never includes the auth code in results', async () => {
    const { service } = makeService();
    const { results } = await service.importGroups([
      qqItem('10007', 'secret-code-xyz'),
      qqItem('10008', 'wrong-code'),
    ]);
    expect(JSON.stringify(results)).not.toContain('secret-code-xyz');
    expect(JSON.stringify(results)).not.toContain('wrong-code');
  });
});
