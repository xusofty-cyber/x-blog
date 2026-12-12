import { BadGatewayException, UnauthorizedException } from '@nestjs/common';
import { ImapService } from './imap.service';
import { ImapFlow } from 'imapflow';

const connectMock = jest.fn();

jest.mock('imapflow', () => ({
  ImapFlow: jest.fn(),
}));

describe('ImapService 错误映射', () => {
  const creds = {
    imapHost: 'mail.ulife.vip',
    imapPort: 993,
    username: 'jk@xsofty.us.ci',
    authCode: 'wrong',
    label: 'xsofty.us.ci 邮箱',
  };

  beforeEach(() => {
    connectMock.mockReset();
    (ImapFlow as unknown as jest.Mock).mockImplementation(() => ({
      connect: connectMock,
      logout: jest.fn().mockResolvedValue(undefined),
      mailboxOpen: jest.fn().mockResolvedValue({ exists: 0 }),
    }));
  });

  it('Dovecot 验密失败（message 只有 Command failed）映射为 401', async () => {
    const err: any = new Error('Command failed');
    err.authenticationFailed = true;
    err.responseText = 'Authentication failed.';
    connectMock.mockRejectedValueOnce(err);
    await expect(new ImapService().testConnection(creds)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('只有 responseText 带 Authentication failed 也映射为 401', async () => {
    const err: any = new Error('Command failed');
    err.responseText = 'Authentication failed.';
    connectMock.mockRejectedValueOnce(err);
    await expect(new ImapService().testConnection(creds)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('连接类错误映射为 502', async () => {
    connectMock.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:993'));
    await expect(new ImapService().testConnection(creds)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });
});
