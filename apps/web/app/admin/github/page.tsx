'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

type GithubAccount = {
  id: string;
  username: string;
  email: string;
  totpCode: string | null;
};

function errText(err: unknown): string {
  return err instanceof Error ? err.message : '请求失败';
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem('xblog_token');
  if (!token) throw new Error('未检测到管理员登录状态，请先登录');
  const res = await fetch(path, {
    ...init,
    headers: { ...(init?.headers || {}), Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new Error('登录已过期（401），请重新登录');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = (data as { message?: string | string[] }).message;
    throw new Error(Array.isArray(msg) ? msg.join('；') : msg || '请求失败');
  }
  return (await res.json()) as T;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

export default function AdminGithubPage() {
  const [accounts, setAccounts] = useState<GithubAccount[]>([]);
  const [search, setSearch] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // 2FA 倒计时：以服务器返回的剩余秒数为准，本地每秒递减，到 0 自动刷新全部码
  const [secondsLeft, setSecondsLeft] = useState(30);
  const deadlineRef = useRef<number>(Date.now() + 30_000);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formSecret, setFormSecret] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    try {
      const data = await apiFetch<{ accounts: GithubAccount[]; secondsRemaining: number }>(
        '/api/github-accounts',
      );
      setAccounts(data.accounts);
      deadlineRef.current = Date.now() + data.secondsRemaining * 1000;
      setSecondsLeft(data.secondsRemaining);
    } catch (err) {
      setErrorMessage(errText(err));
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    const timer = setInterval(() => {
      const left = Math.ceil((deadlineRef.current - Date.now()) / 1000);
      if (left <= 0) {
        loadAccounts();
      } else {
        setSecondsLeft(left);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [loadAccounts]);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return accounts;
    return accounts.filter(
      (a) => a.username.toLowerCase().includes(kw) || a.email.toLowerCase().includes(kw),
    );
  }, [accounts, search]);

  const handleCopy = async (key: string, text: string) => {
    if (await copyText(text)) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? '' : k)), 1500);
    }
  };

  const openAddForm = () => {
    setEditingId(null);
    setFormUsername('');
    setFormEmail('');
    setFormSecret('');
    setShowForm((v) => !v);
  };

  const openEditForm = (account: GithubAccount) => {
    setEditingId(account.id);
    setFormUsername(account.username);
    setFormEmail(account.email);
    setFormSecret('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    if (!formUsername.trim() || !formEmail.trim() || (!editingId && !formSecret.trim())) {
      setErrorMessage(editingId ? '用户名和邮箱都要填' : '用户名、邮箱和 2FA 密钥都要填');
      return;
    }
    setIsSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/api/github-accounts/${editingId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: formUsername.trim(),
            email: formEmail.trim(),
            ...(formSecret.trim() ? { totpSecret: formSecret.trim() } : {}),
          }),
        });
        setSuccessMessage('已更新该 GitHub 账号');
      } else {
        await apiFetch('/api/github-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: formUsername.trim(),
            email: formEmail.trim(),
            totpSecret: formSecret.trim(),
          }),
        });
        setSuccessMessage('已添加该 GitHub 账号，2FA 密钥已加密保存');
      }
      setShowForm(false);
      setFormSecret('');
      await loadAccounts();
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (account: GithubAccount) => {
    if (!window.confirm(`确定要删除 ${account.username}（${account.email}）吗？只删后台记录，不影响 GitHub 账号本身。`)) return;
    setErrorMessage('');
    try {
      await apiFetch(`/api/github-accounts/${account.id}`, { method: 'DELETE' });
      await loadAccounts();
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">GitHub 管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          每个 GitHub 账号的用户名、邮箱和 2FA 验证码都在这里取：用户名和邮箱点一下复制，2FA 码 30 秒滚动带倒计时，点一下复制。
          2FA 密钥加密存在服务器上，页面只显示算好的码；密码和 recovery codes 不存在后台。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索用户名或邮箱，例如 xusofty 或 xjchilli"
          className="flex-1 min-w-[220px] rounded-btn border border-border px-3 py-2 text-sm bg-background"
        />
        <span className="text-xs text-muted-foreground">
          {search.trim() ? `匹配 ${filtered.length} / ${accounts.length} 个` : `共 ${accounts.length} 个账号`}
          {' · '}2FA 还剩 {secondsLeft} 秒
        </span>
        <button
          onClick={openAddForm}
          className="rounded-btn border border-border px-4 py-2 text-sm font-semibold"
        >
          添加账号
        </button>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-4 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
          {errorMessage}{' '}
          {errorMessage.includes('401') && (
            <Link href="/admin/login" className="underline font-semibold">
              去重新登录
            </Link>
          )}
        </div>
      )}
      {successMessage && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-4 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-700 dark:text-emerald-300">
          {successMessage}
        </div>
      )}

      {showForm && (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-base font-semibold mb-4">{editingId ? '编辑 GitHub 账号' : '添加 GitHub 账号'}</h2>
          <form onSubmit={handleSave} className="grid gap-3 sm:grid-cols-4">
            <input
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              placeholder="GitHub 用户名"
              maxLength={50}
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
            />
            <input
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              placeholder="邮箱"
              maxLength={100}
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
            />
            <input
              type="password"
              value={formSecret}
              onChange={(e) => setFormSecret(e.target.value)}
              placeholder={editingId ? '新 2FA 密钥，留空保留原密钥' : '2FA 密钥（base32，可带空格）'}
              maxLength={200}
              autoComplete="off"
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-btn bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {isSaving ? '保存中...' : editingId ? '保存' : '添加'}
            </button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            2FA 密钥只在提交时发给后端加密保存，页面上不回显。
          </p>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          还没有 GitHub 账号记录。点上方“添加账号”单个添加，或让云舒从飞书表批量同步进来。
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          没有匹配“{search.trim()}”的账号，换个关键词试试。
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((a) => (
            <div key={a.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={() => handleCopy(`user-${a.id}`, a.username)}
                  title="点击复制用户名"
                  className="min-w-0 truncate text-left text-base font-bold hover:underline"
                >
                  {copiedKey === `user-${a.id}` ? '已复制用户名' : a.username}
                </button>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => openEditForm(a)}
                    className="rounded-btn border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => handleDelete(a)}
                    className="rounded-btn border border-border px-2 py-0.5 text-[11px] text-red-500"
                  >
                    删除
                  </button>
                </div>
              </div>
              <button
                onClick={() => handleCopy(`email-${a.id}`, a.email)}
                title="点击复制邮箱"
                className="mt-1 block max-w-full truncate text-left text-xs text-muted-foreground hover:text-foreground"
              >
                {copiedKey === `email-${a.id}` ? '已复制邮箱' : a.email}
              </button>

              <div className="mt-3 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted-foreground">2FA 验证码</span>
                  <span
                    className={`text-[11px] ${secondsLeft <= 5 ? 'font-semibold text-red-500' : 'text-muted-foreground'}`}
                  >
                    {secondsLeft} 秒后刷新
                  </span>
                </div>
                {a.totpCode ? (
                  <button
                    onClick={() => handleCopy(`totp-${a.id}`, a.totpCode!)}
                    title="点击复制 2FA 码"
                    className="mt-1 block font-mono text-2xl font-bold tracking-[0.2em]"
                  >
                    {copiedKey === `totp-${a.id}` ? '已复制' : a.totpCode}
                  </button>
                ) : (
                  <p className="mt-1 text-sm text-red-500">2FA 密钥异常，请编辑重填</p>
                )}
                <div className="mt-2 h-1 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className={`h-full transition-[width] duration-500 ${secondsLeft <= 5 ? 'bg-red-500' : 'bg-primary'}`}
                    style={{ width: `${(secondsLeft / 30) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
