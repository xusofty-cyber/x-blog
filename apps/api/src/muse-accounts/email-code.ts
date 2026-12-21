/**
 * 从验证邮件里提取 6 位验证码。
 * 优先找关键词（验证码 / verification code / code is 等）附近的 6 位数字，
 * 其次找正文里独立出现的第一个 6 位数字；主题里带码时也能提。
 * 提取不到返回 null，由调用方把最新邮件主题/时间给用户自己判断。
 */

const KEYWORD_NEAR_CODE =
  /(?:验证码|校验码|verification code|security code|login code|code(?:\s+is)?|码[是为：:])[^0-9]{0,24}?(\d{6})(?!\d)/i;
const CODE_NEAR_KEYWORD = /(?<!\d)(\d{6})(?!\d)[^0-9]{0,24}?(?:验证码|校验码|verification|security code)/i;
const STANDALONE_CODE = /(?<!\d)(\d{6})(?!\d)/;

export function extractVerificationCode(subject: string, body: string): string | null {
  const text = `${subject}\n${body}`;
  const near =
    text.match(KEYWORD_NEAR_CODE)?.[1] ?? text.match(CODE_NEAR_KEYWORD)?.[1];
  if (near) return near;
  return text.match(STANDALONE_CODE)?.[1] ?? null;
}

/** 是否像 Muse 登录验证邮件（发件人或主题命中）。 */
export function isMuseVerificationMail(from: string, subject: string): boolean {
  const hay = `${from} ${subject}`.toLowerCase();
  return (
    hay.includes('muse') ||
    hay.includes('anthropic') ||
    hay.includes('verification') ||
    hay.includes('验证码')
  );
}
