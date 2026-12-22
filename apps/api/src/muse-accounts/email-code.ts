/**
 * 从验证邮件里提取 6 位验证码。
 * 优先找关键词（验证码 / verification code / código 等）附近的 6 位数字，
 * 其次找正文里独立出现的第一个 6 位数字；主题里带码时也能提
 * （如 "Use code 123456 to log in"、西语 "Usa el código 123456 para iniciar sesión"）。
 * Muse 登录验证邮件实际由 Meta 发出（notification@email.meta.com），主题语言随账号地区变，
 * 所以关键词要覆盖多语言，且发件人本身也是信号。提取不到返回 null。
 */

const KEYWORD_NEAR_CODE =
  /(?:验证码|校验码|verification code|confirmation code|security code|login code|código|codigo|codice|code(?:\s+is)?|码[是为：:])[^0-9]{0,24}?(\d{6})(?!\d)/i;
const CODE_NEAR_KEYWORD =
  /(?<!\d)(\d{6})(?!\d)[^0-9]{0,24}?(?:验证码|校验码|verification|confirmation|security code|to log in|to sign in|iniciar sesión|iniciar sesion)/i;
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
  // 弱信号邮件（只是提到 Muse、或 Meta 的普通通知）不接受独立数字，
  // 避免把普通邮件里的数字误当验证码
  if (options?.standalone === false) return null;
  return text.match(STANDALONE_CODE)?.[1] ?? null;
}

/**
 * 强信号：主题像登录验证邮件（多语言关键词：verification、验证码、código、log in 等）。
 * 取最新验证码时先只看这类，避免把普通邮件里的数字误当验证码。
 */
export function isVerificationMail(from: string, subject: string): boolean {
  const hay = `${from} ${subject}`.toLowerCase();
  return (
    hay.includes('verification') ||
    hay.includes('验证码') ||
    hay.includes('校验码') ||
    hay.includes('use code') ||
    hay.includes('confirmation code') ||
    hay.includes('security code') ||
    hay.includes('login code') ||
    hay.includes('sign-in code') ||
    hay.includes('código') ||
    hay.includes('codigo') ||
    hay.includes('codice') ||
    hay.includes('to log in') ||
    hay.includes('to sign in') ||
    hay.includes('iniciar sesión') ||
    hay.includes('iniciar sesion') ||
    hay.includes('one-time')
  );
}

/**
 * 账号通知发件人：Muse 登录验证邮件由 Meta 发出（notification@email.meta.com），
 * 但同一发件人也发普通账号通知（改邮箱提醒等），所以只作次级信号：
 * 这类邮件只接受关键词附近的码，不接受独立数字。
 */
export function isAccountNoticeSender(from: string): boolean {
  const hay = from.toLowerCase();
  return (
    hay.includes('@email.meta.com') ||
    hay.includes('@meta.com') ||
    hay.includes('facebookmail') ||
    hay.includes('@anthropic.com') ||
    hay.includes('@muse.ai')
  );
}

/** 弱信号：只是提到 Muse / Anthropic，不一定是验证邮件。 */
export function mentionsMuse(from: string, subject: string): boolean {
  const hay = `${from} ${subject}`.toLowerCase();
  return hay.includes('muse') || hay.includes('anthropic');
}
