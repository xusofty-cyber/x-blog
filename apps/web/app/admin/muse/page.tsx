'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

type MuseAccount = {
  id: string;
  name: string;
  email: string;
  totpCode: string | null;
};

type EmailCodeState = {
  code: string | null;
  receivedAt: string | null;
  subject: string | null;
  loading: boolean;
  error: string;
  fetched: boolean;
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

export default function AdminMusePage() {
  const [accounts, setAccounts] = useState<MuseAccount[]>([]);
  const [search, setSearch] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [emailCodes, setEmailCodes] = useState<Record<string, EmailCodeState>>({});
  const [copiedKey, setCopiedKey] = useState('');

  // 2FA 倒计时：以服务器返回的剩余秒数为准，本地每秒递减，到 0 自动刷新全部码
  const [secondsLeft, setSecondsLeft] = useState(30);
  const deadlineRef = useRef<number>(Date.now() + 30_000);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formSecret, setFormSecret] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    try {
      const data = await apiFetch<{ accounts: MuseAccount[]; secondsRemaining: number }>(
        '/api/muse-accounts',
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
      (a) => a.name.toLowerCase().includes(kw) || a.email.toLowerCase().includes(kw),
    );
  }, [accounts, search]);

  const handleCopy = async (key: string, text: string) => {
    if (await copyText(text)) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? '' : k)), 1500);
    }
  };

  const refreshEmailCode = async (account: MuseAccount) => {
    setEmailCodes((prev) => ({
      ...prev,
      [account.id]: {
        code: prev[account.id]?.code ?? null,
        receivedAt: prev[account.id]?.receivedAt ?? null,
        subject: prev[account.id]?.subject ?? null,
        loading: true,
        error: '',
        fetched: prev[account.id]?.fetched ?? false,
      },
    }));
    try {
      const data = await apiFetch<{
        code: string | null;
        receivedAt: string | null;
        subject: string | null;
      }>(`/api/muse-accounts/${account.id}/email-code`);
      setEmailCodes((prev) => ({
        ...prev,
        [account.id]: { ...data, loading: false, error: '', fetched: true },
      }));
    } catch (err) {
      setEmailCodes((prev) => ({
        ...prev,
        [account.id]: {
          code: prev[account.id]?.code ?? null,
          receivedAt: prev[account.id]?.receivedAt ?? null,
          subject: prev[account.id]?.subject ?? null,
          loading: false,
          error: errText(err),
          fetched: true,
        },
      }));
    }
  };

  const openAddForm = () => {
    setEditingId(null);
    setFormName('');
    setFormEmail('');
    setFormSecret('');
    setShowForm((v) => !v);
  };

  const openEditForm = (account: MuseAccount) => {
    setEditingId(account.id);
    setFormName(account.name);
    setFormEmail(account.email);
    setFormSecret('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    if (!formName.trim() || !formEmail.trim() || (!editingId && !formSecret.trim())) {
      setErrorMessage(editingId ? '名称和邮箱都要填' : '名称、邮箱和 2FA 密钥都要填');
      return;
    }
    setIsSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/api/muse-accounts/${editingId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName.trim(),
            email: formEmail.trim(),
            ...(formSecret.trim() ? { totpSecret: formSecret.trim() } : {}),
          }),
        });
        setSuccessMessage('已更新该 Muse');
      } else {
        await apiFetch('/api/muse-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formName.trim(),
            email: formEmail.trim(),
            totpSecret: formSecret.trim(),
          }),
        });
        setSuccessMessage('已添加该 Muse，2FA 密钥已加密保存');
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

  const handleDelete = async (account: MuseAccount) => {
    if (!window.confirm(`确定要删除 ${account.name}（${account.email}）吗？只删后台记录，不影响 Muse 账号本身。`)) return;
    setErrorMessage('');
    try {
      await apiFetch(`/api/muse-accounts/${account.id}`, { method: 'DELETE' });
      await loadAccounts();
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">MUSE 管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          登录 Muse 的两步都在这里取：先复制邮箱去登录，验证码发到邮箱后点卡片上的“刷新”取最新邮箱验证码，再输入卡片上的 2FA 码（30 秒滚动，点一下复制）。
          2FA 密钥加密存在服务器上，页面只显示算好的码；邮箱验证码是点刷新时现登邮箱取的，不做全量轮询。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索 Muse 名称或邮箱，例如 云舒 或 xjchilli"
          className="flex-1 min-w-[220px] rounded-btn border border-border px-3 py-2 text-sm bg-background"
        />
        <span className="text-xs text-muted-foreground">
          {search.trim() ? `匹配 ${filtered.length} / ${accounts.length} 个` : `共 ${accounts.length} 个 Muse`}
          {' · '}2FA 还剩 {secondsLeft} 秒
        </span>
        <button
          onClick={openAddForm}
          className="rounded-btn border border-border px-4 py-2 text-sm font-semibold"
        >
          添加 Muse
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
          <h2 className="text-base font-semibold mb-4">{editingId ? '编辑 Muse' : '添加 Muse'}</h2>
          <form onSubmit={handleSave} className="grid gap-3 sm:grid-cols-4">
            <input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Muse 名称，例如：云舒"
              maxLength={50}
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
            />
            <input
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              placeholder="登录邮箱"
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
            2FA 密钥只在提交时发给后端加密保存，页面上不回显；邮箱验证码能自动取的前提是该邮箱已在邮箱管理或自建邮局里配置好。
          </p>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          还没有 Muse 记录。点上方“添加 Muse”单个添加，或让云舒从飞书表批量同步进来。
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          没有匹配“{search.trim()}”的 Muse，换个关键词试试。
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((a) => {
            const ec = emailCodes[a.id];
            return (
              <div key={a.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="min-w-0 truncate text-base font-bold" title={a.name}>
                    {a.name}
                  </h2>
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
                    <span className="text-[11px] font-medium text-muted-foreground">邮箱验证码</span>
                    <button
                      onClick={() => refreshEmailCode(a)}
                      disabled={ec?.loading}
                      className="rounded-btn border border-border px-2 py-0.5 text-[11px] disabled:opacity-50"
                    >
                      {ec?.loading ? '收取中…' : '刷新'}
                    </button>
                  </div>
                  {ec?.code ? (
                    <button
                      onClick={() => handleCopy(`mailcode-${a.id}`, ec.code!)}
                      title="点击复制验证码"
                      className="mt-1 block font-mono text-2xl font-bold tracking-[0.2em]"
                    >
                      {copiedKey === `mailcode-${a.id}` ? '已复制' : ec.code}
                    </button>
                  ) : (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {ec?.loading
                        ? '正在登录邮箱收取…'
                        : ec?.error
                          ? ec.error
                          : ec?.fetched
                            ? '没找到验证码邮件'
                            : '点刷新取最新验证码'}
                    </p>
                  )}
                  {ec?.fetched && ec.receivedAt && (
                    <p className="mt-1 truncate text-[11px] text-muted-foreground" title={ec.subject || ''}>
                      {new Date(ec.receivedAt).toLocaleString('zh-CN')}
                      {ec.subject ? ` · ${ec.subject}` : ''}
                    </p>
                  )}
                </div>

                <div className="mt-2 rounded-xl border border-border p-3">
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
            );
          })}
        </div>
      )}
    </div>
  );
}
