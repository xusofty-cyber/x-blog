import { imapHostForEmail, isYeahEmail, providerOf, providerOfMailbox } from './mail.service';

describe('mail provider helpers (yeah.net)', () => {
  it('maps domains to IMAP hosts', () => {
    expect(imapHostForEmail('a@yeah.net')).toBe('imap.yeah.net');
    expect(imapHostForEmail('A@YEAH.NET')).toBe('imap.yeah.net');
    expect(imapHostForEmail('a@163.com')).toBe('imap.163.com');
    expect(imapHostForEmail('123456@qq.com')).toBe('imap.qq.com');
    expect(imapHostForEmail('a@foxmail.com')).toBe('imap.qq.com');
  });

  it('detects yeah.net addresses', () => {
    expect(isYeahEmail('xjchilli@yeah.net')).toBe(true);
    expect(isYeahEmail('xjchilli@163.com')).toBe(false);
    expect(isYeahEmail('xjchilli@qq.com')).toBe(false);
  });

  it('classifies providers by email', () => {
    expect(providerOf('a@yeah.net')).toBe('yeah');
    expect(providerOf('a@163.com')).toBe('163');
    expect(providerOf('a@qq.com')).toBe('qq');
    expect(providerOf('a@foxmail.com')).toBe('qq');
  });

  it('classifies providers by mailbox record', () => {
    expect(providerOfMailbox({ mailboxType: 'yeah', email: 'a@yeah.net' })).toBe('yeah');
    expect(providerOfMailbox({ mailboxType: '163', email: 'a@163.com' })).toBe('163');
    expect(providerOfMailbox({ mailboxType: 'letter', email: 'a@qq.com' })).toBe('qq');
    // 类型缺失时按域名兜底
    expect(providerOfMailbox({ mailboxType: '', email: 'a@yeah.net' })).toBe('yeah');
  });
});
