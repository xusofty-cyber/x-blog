import { BadRequestException, HttpException, UnauthorizedException } from '@nestjs/common';
import { PublicMailService } from './public-mail.service';

describe('PublicMailService', () => {
  const imapMock = {
    listMessages: jest.fn(),
    getMessage: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  function service() {
    return new PublicMailService(imapMock as any);
  }

  it('只开放三个新域名，ulife.vip 等其他域名直接拒绝，不连 IMAP', async () => {
    await expect(
      service().listMessages('1.2.3.4', 'new@ulife.vip', 'whatever', 1, 20),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service().listMessages('1.2.3.4', 'admin@example.com', 'whatever', 1, 20),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(imapMock.listMessages).not.toHaveBeenCalled();
  });

  it('地址大小写与空格归一化后验密', async () => {
    imapMock.listMessages.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 });
    await service().listMessages('1.2.3.4', '  JK@XSOFTY.US.CI ', 'secret-pass', 1, 20);
    const creds = imapMock.listMessages.mock.calls[0][0];
    expect(creds.username).toBe('jk@xsofty.us.ci');
    expect(creds.authCode).toBe('secret-pass');
    expect(creds.imapPort).toBe(993);
    expect(creds.rejectUnauthorized).toBe(true);
  });

  it('密码错误返回统一提示，不区分地址不存在', async () => {
    imapMock.listMessages.mockRejectedValueOnce(
      new UnauthorizedException('xsofty.us.ci 邮箱 IMAP 登录失败，请检查该邮箱是否开启 IMAP 服务与授权码是否正确'),
    );
    await expect(
      service().listMessages('1.2.3.4', 'jk@xsofty.us.ci', 'wrong', 1, 20),
    ).rejects.toThrow('邮箱地址或密码不正确');
  });

  it('同一邮箱验密失败 10 次后锁定，不再连 IMAP', async () => {
    const svc = service();
    imapMock.listMessages.mockRejectedValue(new UnauthorizedException('login failed'));
    for (let i = 0; i < 10; i++) {
      await expect(
        svc.listMessages('1.2.3.4', 'jk@xsofty.us.ci', 'wrong', 1, 20),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
    await expect(
      svc.listMessages('1.2.3.4', 'jk@xsofty.us.ci', 'wrong', 1, 20),
    ).rejects.toBeInstanceOf(HttpException);
    expect(imapMock.listMessages).toHaveBeenCalledTimes(10);
  });

  it('验密成功清除失败计数', async () => {
    const svc = service();
    imapMock.listMessages
      .mockRejectedValueOnce(new UnauthorizedException('login failed'))
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 });
    await expect(
      svc.listMessages('1.2.3.4', 'jk@xsofty.us.ci', 'wrong', 1, 20),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const res = await svc.listMessages('1.2.3.4', 'jk@xsofty.us.ci', 'right', 1, 20);
    expect(res.total).toBe(0);
  });

  it('新域名 agentslife.cc.cd / tmpemail.ccwu.cc 可查询', async () => {
    imapMock.listMessages.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 });
    await service().listMessages('1.2.3.4', 'ab1@agentslife.cc.cd', 'secret-pass', 1, 20);
    expect(imapMock.listMessages.mock.calls[0][0].username).toBe('ab1@agentslife.cc.cd');
    await service().listMessages('1.2.3.4', 'cd2@tmpemail.ccwu.cc', 'secret-pass', 1, 20);
    expect(imapMock.listMessages.mock.calls[1][0].username).toBe('cd2@tmpemail.ccwu.cc');
  });

  it('详情走同一套验密', async () => {
    imapMock.getMessage.mockResolvedValueOnce({ uid: 5, subject: 'hi' });
    const res = await service().getMessage('1.2.3.4', 'jk@xsofty.us.ci', 'secret-pass', 5);
    expect(res.uid).toBe(5);
    expect(imapMock.getMessage.mock.calls[0][1]).toBe(5);
  });
});
