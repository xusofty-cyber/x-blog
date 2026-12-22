import {
  extractVerificationCode,
  isAccountNoticeSender,
  isVerificationMail,
  mentionsMuse,
} from './email-code';

describe('extractVerificationCode', () => {
  it('extracts code after Chinese keyword', () => {
    expect(extractVerificationCode('Muse 登录验证', '您的验证码是 123456，5 分钟内有效。')).toBe('123456');
  });

  it('extracts code after English keyword', () => {
    expect(
      extractVerificationCode('Your verification code', 'Your Muse verification code is 654321.'),
    ).toBe('654321');
  });

  it('prefers keyword-near code over other numbers', () => {
    expect(
      extractVerificationCode('Muse', '订单号 998877。验证码：112233，请勿泄露。'),
    ).toBe('112233');
  });

  it('falls back to standalone 6-digit number', () => {
    expect(extractVerificationCode('Muse sign-in', 'Enter 445566 to continue.')).toBe('445566');
  });

  it('does not take part of a longer digit string', () => {
    expect(extractVerificationCode('Muse', '编号 1234567890')).toBeNull();
  });

  it('returns null when no code present', () => {
    expect(extractVerificationCode('Muse 周报', '本周更新内容……')).toBeNull();
  });

  it('weak-signal mode rejects standalone digits but keeps keyword-near codes', () => {
    expect(
      extractVerificationCode('继续送10个muse账号', '账号编号 123456 先到先得', { standalone: false }),
    ).toBeNull();
    expect(
      extractVerificationCode('muse 登录', '您的验证码是 123456', { standalone: false }),
    ).toBe('123456');
  });
});

describe('isVerificationMail / mentionsMuse', () => {
  it('strong signal: verification-style subjects', () => {
    expect(isVerificationMail('Muse <noreply@muse.ai>', 'Use code 123456 to log in')).toBe(true);
    expect(isVerificationMail('noreply@anthropic.com', 'Your verification code')).toBe(true);
    expect(isVerificationMail('someone@qq.com', '验证码通知')).toBe(true);
    // 只是提到 muse 的普通邮件不是强信号，避免误提数字
    expect(isVerificationMail('福利羊毛 <x@qq.com>', '继续送10个muse账号')).toBe(false);
    expect(isVerificationMail('news@example.com', '每周精选')).toBe(false);
  });

  it('weak signal: mentions muse/anthropic', () => {
    expect(mentionsMuse('福利羊毛 <x@qq.com>', '继续送10个muse账号')).toBe(true);
    expect(mentionsMuse('news@example.com', '每周精选')).toBe(false);
  });

  it('extracts code from Muse login subject', () => {
    expect(extractVerificationCode('Use code 123456 to log in', '')).toBe('123456');
  });

  // 2026-12-22 云帆实测：验证邮件由 Meta 发出、主题是西语，旧规则整封漏掉，
  // 卡片刷出的是上个月的旧码
  it('strong signal: Meta Spanish login subject and confirmation code', () => {
    expect(
      isVerificationMail(
        'Meta <notification@email.meta.com>',
        'Usa el código 123456 para iniciar sesión',
      ),
    ).toBe(true);
    expect(
      isVerificationMail(
        'Meta <notification@email.meta.com>',
        'Your confirmation code for Meta Account email change',
      ),
    ).toBe(true);
    expect(extractVerificationCode('Usa el código 123456 para iniciar sesión', '')).toBe(
      '123456',
    );
  });

  it('account notice sender: Meta ordinary notices are only secondary signal', () => {
    expect(isAccountNoticeSender('Meta <notification@email.meta.com>')).toBe(true);
    expect(
      isVerificationMail('Meta <notification@email.meta.com>', 'Did you just add an email address?'),
    ).toBe(false);
    expect(isAccountNoticeSender('news@example.com')).toBe(false);
  });
});
