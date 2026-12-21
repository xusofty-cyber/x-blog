import { decodeBase32Secret, isValidTotpSecret, totpCode, totpSecondsRemaining } from './totp';

// RFC 6238 附录 B 测试向量：密钥 ASCII "12345678901234567890"，
// base32 为 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ；8 位码截取后 6 位。
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('totp', () => {
  it('matches RFC 6238 vectors (6-digit truncation)', () => {
    expect(totpCode(RFC_SECRET, 59_000)).toBe('287082'); // 94287082
    expect(totpCode(RFC_SECRET, 1_111_111_109_000)).toBe('081804'); // 07081804
    expect(totpCode(RFC_SECRET, 1_111_111_111_000)).toBe('050471'); // 14050471
    expect(totpCode(RFC_SECRET, 1_234_567_890_000)).toBe('005924'); // 89005924
    expect(totpCode(RFC_SECRET, 2_000_000_000_000)).toBe('279037'); // 69279037
  });

  it('tolerates grouped secret with spaces, dashes and lowercase', () => {
    const grouped = 'gezd gnbv-gy3t qojq gezd gnbv gy3t qojq';
    expect(totpCode(grouped, 59_000)).toBe('287082');
    expect(decodeBase32Secret('JBSW Y3DP').toString('utf8')).toBe('Hello');
  });

  it('rejects non-base32 secrets', () => {
    expect(isValidTotpSecret('not!base32')).toBe(false);
    expect(isValidTotpSecret('')).toBe(false);
    expect(isValidTotpSecret(RFC_SECRET)).toBe(true);
  });

  it('reports seconds remaining in the 30s window', () => {
    expect(totpSecondsRemaining(59_000)).toBe(1);
    expect(totpSecondsRemaining(60_000)).toBe(30);
    expect(totpSecondsRemaining(61_500)).toBe(29);
  });
});
