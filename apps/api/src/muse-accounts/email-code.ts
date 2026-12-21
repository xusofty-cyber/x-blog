/**
 * 从验证邮件里提取 6 位验证码。
 * 优先找关键词（验证码 / verification code / code is 等）附近的 6 位数字，
 * 其次找正文里独立出现的第一个 6 位数字；主题里带码时也能提
 * （Muse 登录邮件主题就是 "Use code 123456 to log in"）。
 * 提取不到返回 null。
 */

const KEYWORD_NEAR_CODE =
  /(?:验证码|校验码|verification code|security code|login code|code(?:\s+is)?|码[是为：:])[^0-9]{0,24}?(\d{6})(?!\d)/i;
const CODE_NEAR_KEYWORD = /(?<!\d)(\d{6})(?!\d)[^0-9]{0,24}?(?:验证码|校验码|verification|security code|to log in|to sign in)/i;
const STANDALONE_CODE = /(?<!\d)(\d{6})(?!\d)/;

export function extractVerificationCode(
  subject: string,
  body: string,
  options?: { standalone?: boolean },
): string | null {
  const text = `${subject}\n${body}`;
  const near =
    text.match(KEYWORD_NEAR_CODE)?.[1] ?? text.match(CODE_NEAR_KEYWORD)?.[1];
  if (near) return near;
  // 弱信号邮件（只是提到 Muse）不接受独立数字，避免把普通邮件里的数字误当验证码
  if (options?.standalone === false) return null;
  return text.match(STANDALONE_CODE)?.[1] ?? null;
}

/**
 * 强信号：像登录验证邮件（主题/发件人带 verification、验证码、use code、log in 等）。
 * 取最新验证码时先只看这类，避免把提到 Muse 的普通邮件里的数字误当验证码。
 */
export function isVerificationMail(from: string, subject: string): boolean {
  const hay = `${from} ${subject}`.toLowerCase();
  return (
    hay.includes('verification') ||
    hay.includes('验证码') ||
    hay.includes('校验码') ||
    hay.includes('use code') ||
    hay.includes('security code') ||
    hay.includes('login code') ||
    hay.includes('to log in') ||
    hay.includes('to sign in') ||
    hay.includes('sign-in code') ||
    hay.includes('one-time')
  );
}

/** 弱信号：只是提到 Muse / Anthropic，不一定是验证邮件。 */
export function mentionsMuse(from: string, subject: string): boolean {
  const hay = `${from} ${subject}`.toLowerCase();
  return hay.includes('muse') || hay.includes('anthropic');
}
