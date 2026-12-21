import { GoogleAccountsService } from './google-accounts.service';

// Google 管理单测：内存假 Prisma，验证密钥只进不出、列表只给算好的码。
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

function makeService() {
  const accounts: any[] = [];
  let seq = 0;
  const prisma: any = {
    googleAccount: {
      findMany: async () => accounts,
      findUnique: async ({ where }: any) =>
        accounts.find((a) => a.id === where.id || a.email === where.email) ?? null,
      create: async ({ data }: any) => {
        const a = { id: `g${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...data };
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
  };
  const crypto: any = {
    encrypt: (s: string) => `enc:${s}`,
    decrypt: (s: string) => s.replace(/^enc:/, ''),
  };
  return { service: new GoogleAccountsService(prisma, crypto), accounts };
}

describe('GoogleAccountsService', () => {
  it('creates with encrypted secret and lists only the computed code', async () => {
    const { service, accounts } = makeService();
    const created = await service.create({
      name: 'xu king',
      email: 'Xjchilli@Gmail.com',
      totpSecret: SECRET,
    });
    expect(accounts[0].encryptedTotpSecret).toBe(`enc:${SECRET}`);
    expect(created.email).toBe('xjchilli@gmail.com');
    expect(created.totpCode).toMatch(/^\d{6}$/);
    const { accounts: listed, secondsRemaining } = await service.list();
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(SECRET);
    expect(JSON.stringify(listed)).not.toContain('encryptedTotpSecret');
    expect(secondsRemaining).toBeGreaterThanOrEqual(1);
    expect(secondsRemaining).toBeLessThanOrEqual(30);
  });

  it('allows empty name, rejects invalid secret and duplicate email', async () => {
    const { service } = makeService();
    const created = await service.create({ email: 'a@gmail.com', totpSecret: SECRET });
    expect(created.name).toBe('');
    await expect(
      service.create({ email: 'b@gmail.com', totpSecret: 'not!base32' }),
    ).rejects.toThrow('2FA 密钥格式不正确');
    await expect(
      service.create({ email: 'a@gmail.com', totpSecret: SECRET }),
    ).rejects.toThrow('已经添加过');
  });
});
