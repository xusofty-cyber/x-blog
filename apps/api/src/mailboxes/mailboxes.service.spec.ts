import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MailboxesService } from './mailboxes.service';

jest.mock('mysql2/promise', () => ({
  createPool: jest.fn(),
}));

import { createPool } from 'mysql2/promise';

describe('MailboxesService', () => {
  const OLD_ENV = process.env;

  const imapMock = {
    listMessages: jest.fn(),
    getMessage: jest.fn(),
    markRead: jest.fn(),
    deleteMessage: jest.fn(),
    deleteAllMessages: jest.fn(),
    getAttachment: jest.fn(),
  };

  const queryMock = jest.fn();
  const poolMock = { query: queryMock };

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
      ...OLD_ENV,
      ULIFE_MAIL_DB_HOST: 'db-host',
      ULIFE_MAIL_DB_USER: 'xblog_mail',
      ULIFE_MAIL_DB_PASSWORD: 'db-pass',
      ULIFE_MAIL_MASTER_PASSWORD: 'master-pass',
    };
    (createPool as jest.Mock).mockReturnValue(poolMock as any);
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  function service() {
    return new MailboxesService(imapMock as any);
  }

  const row = {
    email: 'new@ulife.vip',
    quota_mb: 100,
    active: 1,
    created_at: new Date('2026-12-01T02:00:00.000Z'),
    muse_registered: 0,
    muse_registered_at: null,
  };

  it('列表：只查非密码列，返回分页与汇总', async () => {
    queryMock
      .mockResolvedValueOnce([[{ total: 1000 }]]) // count
      .mockResolvedValueOnce([[row]]) // page rows
      .mockResolvedValueOnce([[{ total: 1000, registered: 12 }]]); // summary
    const res = await service().listMailboxes({ page: 1, pageSize: 20, registered: 'all' });
    expect(res.total).toBe(1000);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].email).toBe('new@ulife.vip');
    expect(res.items[0].museRegistered).toBe(false);
    expect(res.summary).toEqual({ total: 1000, registered: 12, unregistered: 988 });
    // 三条 SQL 里都不出现密码列
    for (const call of queryMock.mock.calls) {
      expect(String(call[0])).not.toMatch(/password_plain|password_hash/);
    }
  });

  it('列表：搜索词里的 LIKE 通配符被转义（转义符为 !，不用反斜杠）', async () => {
    queryMock
      .mockResolvedValueOnce([[{ total: 0 }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ total: 0, registered: 0 }]]);
    await service().listMailboxes({ search: 'a%b_c!d', page: 1, pageSize: 20, registered: 'all' });
    const firstSql = String(queryMock.mock.calls[0][0]);
    expect(firstSql).toContain('email LIKE ?');
    // 转义符是 !，SQL 文本里不能出现反斜杠转义，否则 MariaDB 报语法错误
    expect(firstSql).toContain("ESCAPE '!'");
    expect(firstSql).not.toContain('\\');
    expect(queryMock.mock.calls[0][1][0]).toBe('%a!%b!_c!!d%');
  });

  it('单查：按邮箱精确取一行', async () => {
    queryMock.mockResolvedValueOnce([[row]]);
    const res = await service().getMailbox('new@ulife.vip');
    expect(res.email).toBe('new@ulife.vip');
    expect(String(queryMock.mock.calls[0][0])).not.toMatch(/password_plain|password_hash/);
  });

  it('单查：不存在的邮箱报 404', async () => {
    queryMock.mockResolvedValueOnce([[]]);
    await expect(service().getMailbox('ghost@ulife.vip')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('标识切换：非法邮箱直接拒绝，不碰数据库', async () => {
    await expect(service().setRegistered('admin@example.com', true)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('标识切换：不存在的邮箱报 404', async () => {
    queryMock.mockResolvedValueOnce([{ affectedRows: 0 }]);
    await expect(service().setRegistered('nope@ulife.vip', true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('标识切换：更新成功返回新行', async () => {
    queryMock
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([[{ ...row, muse_registered: 1, muse_registered_at: new Date() }]]);
    const res = await service().setRegistered('new@ulife.vip', true);
    expect(res.museRegistered).toBe(true);
    expect(queryMock.mock.calls[0][1]).toEqual([1, expect.any(Date), 'new@ulife.vip']);
  });

  it('收件查看：用 Dovecot 主用户登录，不读单邮箱密码', async () => {
    queryMock.mockResolvedValueOnce([[{ email: 'new@ulife.vip' }]]);
    imapMock.listMessages.mockResolvedValueOnce({ items: [], total: 0 });
    await service().listMessages('new@ulife.vip', 1, 20);
    const creds = imapMock.listMessages.mock.calls[0][0];
    expect(creds.username).toBe('new@ulife.vip*master');
    expect(creds.authCode).toBe('master-pass');
    expect(creds.imapPort).toBe(993);
    // 存在性校验的 SQL 不含密码列
    expect(String(queryMock.mock.calls[0][0])).not.toMatch(/password_plain|password_hash/);
  });

  it('删除全部：用 Dovecot 主用户登录，返回删除数', async () => {
    queryMock.mockResolvedValueOnce([[{ email: 'new@ulife.vip' }]]);
    imapMock.deleteAllMessages.mockResolvedValueOnce({ deleted: 3, failed: [] });
    const res = await service().deleteAllMessages('new@ulife.vip');
    expect(res).toEqual({ ok: true, deleted: 3, failed: [] });
    const creds = imapMock.deleteAllMessages.mock.calls[0][0];
    expect(creds.username).toBe('new@ulife.vip*master');
    expect(creds.authCode).toBe('master-pass');
  });

  it('收件查看：不存在的邮箱报 404，不连 IMAP', async () => {
    queryMock.mockResolvedValueOnce([[]]);
    await expect(service().listMessages('ghost@ulife.vip', 1, 20)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(imapMock.listMessages).not.toHaveBeenCalled();
  });
});
