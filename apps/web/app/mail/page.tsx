'use client';

import { useEffect, useState } from 'react';
import type { UlifeMailDetail, UlifeMailListItem } from '@/lib/types';

interface ListResponse {
  items: UlifeMailListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = (data as { message?: string | string[] }).message;
    throw new Error(Array.isArray(msg) ? msg.join('；') : msg || '请求失败，请稍后重试');
  }
  return (await res.json()) as T;
}

function formatDate(value: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('zh-CN', { hour12: false });
}

/**
 * 新域名邮箱公开查询：输入邮箱地址 + 邮箱密码，看最新邮件（只读）。
 * 密码只存在页面内存里随请求发送，不保存到本地存储。
 * 接口用相对路径：页面挂在长随机路径前缀后面时，请求自动带上前缀。
 */
export default function PublicMailPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [items, setItems] = useState<UlifeMailListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [queried, setQueried] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<UlifeMailDetail | null>(null);
  const [detailUid, setDetailUid] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // 只记住邮箱地址方便下次查询，密码绝不保存
  useEffect(() => {
    const saved = localStorage.getItem('xsofty_mail_email');
    if (saved) setEmail(saved);
  }, []);

  const query = async () => {
    const addr = email.trim().toLowerCase();
    if (!addr || !password) {
      setError('请输入邮箱地址和密码');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await postJson<ListResponse>('api/public/mail/messages', {
        email: addr,
        password,
        page: 1,
        pageSize: 20,
      });
      setItems(data.items);
      setTotal(data.total);
      setQueried(true);
      setDetail(null);
      setDetailUid(null);
      localStorage.setItem('xsofty_mail_email', addr);
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败，请稍后重试');
      setQueried(false);
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  const openDetail = async (uid: number) => {
    if (detailUid === uid) {
      setDetail(null);
      setDetailUid(null);
      return;
    }
    setDetailLoading(true);
    setError('');
    try {
      const data = await postJson<UlifeMailDetail>(`api/public/mail/messages/${uid}`, {
        email: email.trim().toLowerCase(),
        password,
      });
      setDetail(data);
      setDetailUid(uid);
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败，请稍后重试');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold text-foreground">邮箱查询</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          输入邮箱地址和邮箱密码，查看最新邮件。支持 xsofty.us.ci、agentslife.cc.cd、tmpemail.ccwu.cc、utime.cloud 邮箱。只读查询，不能删信；密码只用于本次验证，不会被保存。
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') query();
            }}
            placeholder="邮箱地址，如 jk@xsofty.us.ci"
            maxLength={64}
            autoComplete="username"
            className="flex-1 rounded-btn border border-border bg-background px-3 py-2 text-sm"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') query();
            }}
            placeholder="邮箱密码"
            maxLength={128}
            autoComplete="current-password"
            className="flex-1 rounded-btn border border-border bg-background px-3 py-2 text-sm"
          />
          <button
            onClick={query}
            disabled={loading}
            className="rounded-btn border border-foreground bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50"
          >
            {loading ? '查询中…' : queried ? '刷新' : '查询'}
          </button>
        </div>
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}
      </div>

      {queried && (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <p className="text-sm text-muted-foreground">共 {total} 封邮件，显示最新 {items.length} 封</p>
          {items.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">收件箱是空的，有新邮件后点「刷新」再看。</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {items.map((m) => (
                <li key={m.uid} className="py-3">
                  <button onClick={() => openDetail(m.uid)} className="w-full text-left">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className={`truncate text-sm ${m.seen ? '' : 'font-semibold'}`}>
                        {m.subject || '（无主题）'}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDate(m.date)}</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">{m.from}</div>
                  </button>
                  {detailUid === m.uid && (
                    <div className="mt-3 rounded-xl border border-border bg-background p-4">
                      {detailLoading ? (
                        <p className="text-sm text-muted-foreground">加载中…</p>
                      ) : detail ? (
                        <>
                          <p className="text-xs text-muted-foreground">
                            发件人：{detail.from}　时间：{formatDate(detail.date)}
                          </p>
                          {detail.text ? (
                            <pre className="mt-3 whitespace-pre-wrap break-words text-sm">{detail.text}</pre>
                          ) : detail.html ? (
                            <iframe
                              title="邮件正文"
                              sandbox=""
                              srcDoc={detail.html}
                              className="mt-3 h-96 w-full rounded-lg border border-border bg-white"
                            />
                          ) : (
                            <p className="mt-3 text-sm text-muted-foreground">（无正文）</p>
                          )}
                          {detail.attachments.length > 0 && (
                            <p className="mt-3 text-xs text-muted-foreground">
                              附件：{detail.attachments.map((a) => a.filename).join('、')}（公开查询不支持下载附件）
                            </p>
                          )}
                        </>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
