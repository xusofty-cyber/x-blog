import { extractVerificationCode, isMuseVerificationMail } from './email-code';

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
});

describe('isMuseVerificationMail', () => {
  it('matches muse/anthropic/verification senders and subjects', () => {
    expect(isMuseVerificationMail('Muse <noreply@muse.ai>', 'Sign in')).toBe(true);
    expect(isMuseVerificationMail('noreply@anthropic.com', 'Your code')).toBe(true);
    expect(isMuseVerificationMail('someone@qq.com', '验证码通知')).toBe(true);
    expect(isMuseVerificationMail('news@example.com', '每周精选')).toBe(false);
  });
});
