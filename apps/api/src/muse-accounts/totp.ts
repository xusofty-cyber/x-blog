import * as crypto from 'crypto';

/**
 * TOTP（RFC 6238）：HMAC-SHA1、30 秒周期、6 位码。
 * 密钥为 base32，容忍空格/连字符分组与大小写（飞书表里是带空格的分组写法）。
 * 只算码，不保存、不记录密钥原文。
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function decodeBase32Secret(secret: string): Buffer {
  const cleaned = secret.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/, '');
  if (!cleaned || !/^[A-Z2-7]+$/.test(cleaned)) {
    throw new Error('2FA 密钥格式不正确，应为 base32');
  }
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (bytes.length === 0) {
    throw new Error('2FA 密钥格式不正确，应为 base32');
  }
  return Buffer.from(bytes);
}

export function totpCode(secret: string, atMs: number = Date.now()): string {
  const key = decodeBase32Secret(secret);
  const counter = Math.floor(atMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function totpSecondsRemaining(atMs: number = Date.now()): number {
  return 30 - (Math.floor(atMs / 1000) % 30);
}

/** 校验密钥能算出码（添加/导入时用），不返回码本身。 */
export function isValidTotpSecret(secret: string): boolean {
  try {
    totpCode(secret);
    return true;
  } catch {
    return false;
  }
}
