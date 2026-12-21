// 批量导入粘贴解析：从飞书多维表格复制的行（列序任意）里识别
// QQ 号、数字/字母/Foxmail（及 163/yeah.net）邮箱与授权码。
// 授权码只留在浏览器内存里，提交时直达后端加密保存，不回显、不落本地存储。

export type ImportMailbox = { email: string; mailboxType: string };

export type ParsedImportRow = {
  label: string;
  authCode: string;
  mailboxes: ImportMailbox[];
  raw: string;
  // 有 problem 的行不提交导入，预览里标红说明原因
  problem?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const QQ_NUMBER_RE = /^\d{5,11}$/;
// QQ 授权码通常是 16 位字母；163/yeah.net 客户端授权密码为字母数字组合
const AUTH_CODE_RE = /^[A-Za-z0-9]{12,32}$/;

function classifyEmail(email: string): ImportMailbox | null {
  const e = email.toLowerCase();
  const [local, domain] = e.split('@');
  if (domain === 'foxmail.com') return { email: e, mailboxType: 'foxmail' };
  if (domain === 'qq.com') {
    return { email: e, mailboxType: /^\d+$/.test(local) ? 'numeric' : 'letter' };
  }
  if (domain === '163.com') return { email: e, mailboxType: '163' };
  if (domain === 'yeah.net') return { email: e, mailboxType: 'yeah' };
  return null;
}

export function parseImportText(text: string): ParsedImportRow[] {
  const rows: ParsedImportRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    const tokens = raw.split(/[\t,，;；\s]+/).filter(Boolean);
    let qqNumber = '';
    let authCode = '';
    let authCandidates = 0;
    const mailboxes: ImportMailbox[] = [];
    for (const token of tokens) {
      if (EMAIL_RE.test(token)) {
        const m = classifyEmail(token);
        if (m && !mailboxes.some((x) => x.email === m.email)) mailboxes.push(m);
        continue;
      }
      if (QQ_NUMBER_RE.test(token)) {
        if (!qqNumber) qqNumber = token;
        continue;
      }
      if (AUTH_CODE_RE.test(token) && !/^\d+$/.test(token)) {
        authCandidates += 1;
        if (!authCode) authCode = token;
        continue;
      }
      // 其他 token（绑定情况、备注、标了 unused 的地址等）一律忽略
    }
    // 表头行或无关行：既没有邮箱也没有 QQ 号，跳过
    if (mailboxes.length === 0 && !qqNumber) continue;
    // QQ 行若没粘到数字邮箱，用 QQ 号补上（数字邮箱就是 QQ 号本身）
    const isQqRow =
      mailboxes.some((m) => ['numeric', 'letter', 'foxmail'].includes(m.mailboxType)) ||
      Boolean(qqNumber);
    if (isQqRow && qqNumber && !mailboxes.some((m) => m.mailboxType === 'numeric')) {
      mailboxes.unshift({ email: `${qqNumber}@qq.com`, mailboxType: 'numeric' });
    }
    const label = qqNumber || mailboxes[0]?.email.split('@')[0] || '';
    let problem: string | undefined;
    if (mailboxes.length === 0) problem = '没有识别到邮箱';
    else if (!authCode) problem = '缺授权码';
    else if (authCandidates > 1) problem = '识别到多个疑似授权码，请检查这一行';
    rows.push({ label, authCode, mailboxes, raw, problem });
  }
  // 同一分组重复粘贴：保留第一行，其余标为重复不提交
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.label)) row.problem = row.problem || '与上面的行重复';
    seen.add(row.label);
  }
  return rows;
}
