'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  UlifeMailbox,
  UlifeMailboxListResponse,
  UlifeMailDetail,
  UlifeMailListItem,
} from '@/lib/types';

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

function errText(err: unknown): string {
  return err instanceof Error ? err.message : '请求失败';
}

type Filter = 'all' | 'registered' | 'unregistered';
type DomainFilter = 'all' | 'ulife.vip' | 'xsofty.us.ci' | 'agentslife.cc.cd' | 'tmpemail.ccwu.cc' | 'utime.cloud';

const PAGE_SIZE = 20;

// 常驻置顶的常用邮箱（用户 2026-12-11 指定）：不受翻页/筛选/搜索影响，一直显示在列表上方，点开即看收件
const PINNED_EMAILS = [
  'xjchilli@ulife.vip',
  'xusofty@ulife.vip',
  'xsofty1983@ulife.vip',
  'mail5xhl@ulife.vip',
  'xujiahong22@ulife.vip',
];
const PINNED_SET = new Set(PINNED_EMAILS);

export default function AdminMailboxesPage() {
  const [mailboxes, setMailboxes] = useState<UlifeMailbox[]>([]);
  const [pinned, setPinned] = useState<UlifeMailbox[]>([]);
  const [summary, setSummary] = useState({ total: 0, registered: 0, unregistered: 0, harkRegistered: 0, harkUnregistered: 0 });
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>('all');
  const [harkFilter, setHarkFilter] = useState<Filter>('all');
  const [domain, setDomain] = useState<DomainFilter>('all');
  const [domainCounts, setDomainCounts] = useState<{ domain: string; total: number; registered: number; harkRegistered: number }[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // 收件查看
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [messages, setMessages] = useState<UlifeMailListItem[]>([]);
  const [msgTotal, setMsgTotal] = useState(0);
  const [msgTotalPages, setMsgTotalPages] = useState(0);
  const [msgPage, setMsgPage] = useState(1);
  const [msgQueryInput, setMsgQueryInput] = useState('');
  const [msgQuery, setMsgQuery] = useState('');
  const [msgLoading, setMsgLoading] = useState(false);
  const [msgRefreshNonce, setMsgRefreshNonce] = useState(0);
  const [deletingAll, setDeletingAll] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [detail, setDetail] = useState<UlifeMailDetail | null>(null);
  const [detailUid, setDetailUid] = useState<number | null>(null);

  const refresh = useCallback(async (p: number, f: Filter, s: string, d: DomainFilter, hf: Filter) => {
    setIsLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
      if (f !== 'all') qs.set('registered', f);
      if (hf !== 'all') qs.set('harkRegistered', hf);
      if (d !== 'all') qs.set('domain', d);
      if (s.trim()) qs.set('search', s.trim());
      const data = await apiFetch<UlifeMailboxListResponse>(`/api/mailboxes?${qs.toString()}`);
      setMailboxes(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setSummary(data.summary);
      setDomainCounts(data.domains || []);
    } catch (err) {
      setError(errText(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh(page, filter, search, domain, harkFilter);
  }, [refresh, page, filter, search, domain, harkFilter]);

  // 常用邮箱逐个精确拉取；某个不存在就跳过，不影响其他几个与主列表
  const refreshPinned = useCallback(async () => {
    const rows = await Promise.all(
      PINNED_EMAILS.map((email) =>
        apiFetch<UlifeMailbox>(`/api/mailboxes/${encodeURIComponent(email)}`).catch(() => null),
      ),
    );
    setPinned(rows.filter((r): r is UlifeMailbox => r !== null));
  }, []);

  useEffect(() => {
    refreshPinned();
  }, [refreshPinned]);

  const loadMessages = useCallback(async (email: string, p: number, q: string) => {
    setMsgLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
      if (q.trim()) qs.set('q', q.trim());
      const data = await apiFetch<{ items: UlifeMailListItem[]; total: number; totalPages: number }>(
        `/api/mailboxes/${encodeURIComponent(email)}/messages?${qs.toString()}`,
      );
      setMessages(data.items);
      setMsgTotal(data.total);
      setMsgTotalPages(data.totalPages);
      setDetail(null);
      setDetailUid(null);
    } catch (err) {
      setError(errText(err));
    } finally {
      setMsgLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedEmail) loadMessages(selectedEmail, msgPage, msgQuery);
  }, [selectedEmail, msgPage, msgQuery, msgRefreshNonce, loadMessages]);

  const closeInbox = () => {
    setSelectedEmail(null);
    setMessages([]);
    setDetail(null);
    setDetailUid(null);
  };

  // 刷新：回到第 1 页重新拉取，点刷新即能看到最新收到的邮件
  const refreshInbox = () => {
    if (!selectedEmail) return;
    setMsgPage(1);
    setMsgRefreshNonce((n) => n + 1);
  };

  const openInbox = (email: string) => {
    // 再点一次同一行即收起
    if (selectedEmail === email) {
      closeInbox();
      return;
    }
    setSelectedEmail(email);
    setMsgPage(1);
    setMsgQuery('');
    setMsgQueryInput('');
    setDetail(null);
    setDetailUid(null);
  };

  const toggleRegistered = async (mailbox: UlifeMailbox) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/mailboxes/${encodeURIComponent(mailbox.email)}/registered`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registered: !mailbox.museRegistered }),
      });
      setNotice(
        mailbox.museRegistered
          ? `已取消 ${mailbox.email} 的 Muse 注册标记`
          : `已把 ${mailbox.email} 标记为已注册 Muse`,
      );
      await refresh(page, filter, search, domain, harkFilter);
      await refreshPinned();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleHarkRegistered = async (mailbox: UlifeMailbox) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/mailboxes/${encodeURIComponent(mailbox.email)}/hark-registered`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registered: !mailbox.harkRegistered }),
      });
      setNotice(
        mailbox.harkRegistered
          ? `已取消 ${mailbox.email} 的 hark.com 注册标记`
          : `已把 ${mailbox.email} 标记为已注册 hark.com`,
      );
      await refresh(page, filter, search, domain, harkFilter);
      await refreshPinned();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const openMessage = async (uid: number) => {
    if (!selectedEmail) return;
    try {
      const data = await apiFetch<UlifeMailDetail>(
        `/api/mailboxes/${encodeURIComponent(selectedEmail)}/messages/${uid}`,
      );
      setDetail(data);
      setDetailUid(uid);
      await apiFetch(`/api/mailboxes/${encodeURIComponent(selectedEmail)}/messages/${uid}/read`, {
        method: 'POST',
      });
      setMessages((prev) => prev.map((m) => (m.uid === uid ? { ...m, seen: true } : m)));
    } catch (err) {
      setError(errText(err));
    }
  };

  // 点邮箱地址即复制到剪贴板
  const copyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      // 兜底：剪贴板 API 不可用时用传统方式复制
      const ta = document.createElement('textarea');
      ta.value = email;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedEmail(email);
    window.setTimeout(() => {
      setCopiedEmail((cur) => (cur === email ? null : cur));
    }, 1500);
  };

  const deleteAllMessages = async () => {
    if (!selectedEmail || msgTotal === 0 || deletingAll) return;
    if (
      !confirm(
        `确定删除 ${selectedEmail} 的全部邮件吗？共 ${msgTotal} 封，不限于当前搜索结果，删除后无法恢复，可释放 Oracle 上的存储空间。`,
      )
    )
      return;
    setDeletingAll(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; deleted: number; failed: { uid: number; error: string }[] }>(
        `/api/mailboxes/${encodeURIComponent(selectedEmail)}/messages`,
        { method: 'DELETE' },
      );
      setDetail(null);
      setDetailUid(null);
      setMsgPage(1);
      setMsgRefreshNonce((n) => n + 1);
      setNotice(
        res.failed.length > 0
          ? `已删除 ${res.deleted} 封邮件，${res.failed.length} 封删除失败`
          : `已删除 ${res.deleted} 封邮件`,
      );
    } catch (err) {
      setError(errText(err));
    } finally {
      setDeletingAll(false);
    }
  };

  const deleteMessage = async (uid: number) => {
    if (!selectedEmail || !confirm('确定删除这封邮件吗？')) return;
    try {
      await apiFetch(`/api/mailboxes/${encodeURIComponent(selectedEmail)}/messages/${uid}`, {
        method: 'DELETE',
      });
      setNotice('邮件已删除');
      if (detailUid === uid) {
        setDetail(null);
        setDetailUid(null);
      }
      await loadMessages(selectedEmail, msgPage, msgQuery);
    } catch (err) {
      setError(errText(err));
    }
  };

  const downloadAttachment = async (uid: number, index: number, filename: string) => {
    if (!selectedEmail) return;
    try {
      const token = localStorage.getItem('xblog_token');
      const res = await fetch(
        `/api/mailboxes/${encodeURIComponent(selectedEmail)}/messages/${uid}/attachments/${index}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error('下载附件失败');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errText(err));
    }
  };

  const applySearch = () => {
    closeInbox();
    setPage(1);
    setSearch(searchInput);
  };

  const filterButton = (f: Filter, label: string, count: number, active: boolean) => (
    <button
      key={f}
      onClick={() => {
        closeInbox();
        setFilter(f);
        setPage(1);
      }}
      className={`rounded-btn border px-4 py-2 text-sm ${
        active
          ? 'border-foreground bg-foreground text-background font-semibold'
          : 'border-border bg-background hover:bg-muted'
      }`}
    >
      {label}（{count}）
    </button>
  );

  const harkFilterButton = (f: Filter, label: string, count: number, active: boolean) => (
    <button
      key={f}
      onClick={() => {
        closeInbox();
        setHarkFilter(f);
        setPage(1);
      }}
      className={`rounded-btn border px-4 py-2 text-sm ${
        active
          ? 'border-foreground bg-foreground text-background font-semibold'
          : 'border-border bg-background hover:bg-muted'
      }`}
    >
      {label}（{count}）
    </button>
  );

  const domainButton = (d: DomainFilter, label: string, count: number) => (
    <button
      key={d}
      onClick={() => {
        closeInbox();
        setDomain(d);
        setPage(1);
      }}
      className={`rounded-btn border px-4 py-2 text-sm ${
        domain === d
          ? 'border-foreground bg-foreground text-background font-semibold'
          : 'border-border bg-background hover:bg-muted'
      }`}
    >
      {label}（{count}）
    </button>
  );

  const domainTotal = (d: string) => domainCounts.find((c) => c.domain === d)?.total ?? 0;
  const allDomainsTotal = domainCounts.reduce((sum, c) => sum + c.total, 0);

  const inboxPanel = selectedEmail ? (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">收件箱：{selectedEmail}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                共 {msgTotal} 封。邮件按需从邮局拉取，不存入博客数据库；正文在沙箱 iframe 里显示。
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                disabled={msgLoading}
                onClick={refreshInbox}
                className="rounded-btn border border-border px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50"
              >
                {msgLoading ? '刷新中…' : '刷新'}
              </button>
              <button
                disabled={msgLoading || deletingAll || msgTotal === 0}
                onClick={deleteAllMessages}
                className="rounded-btn border border-red-200 px-3 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
              >
                {deletingAll ? '删除中…' : '删除全部'}
              </button>
              <button
                onClick={closeInbox}
                className="rounded-btn border border-border px-3 py-1.5 text-xs hover:bg-muted"
              >
                关闭收件箱
              </button>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <input
              value={msgQueryInput}
              onChange={(e) => setMsgQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setMsgPage(1);
                  setMsgQuery(msgQueryInput);
                }
              }}
              placeholder="按发件人或主题搜索"
              maxLength={100}
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background flex-1"
            />
            <button
              onClick={() => {
                setMsgPage(1);
                setMsgQuery(msgQueryInput);
              }}
              className="rounded-btn border border-border px-4 py-2 text-sm bg-background hover:bg-muted"
            >
              搜索
            </button>
          </div>

          <div className="mt-4 grid gap-6 lg:grid-cols-5">
            <div className="lg:col-span-2 space-y-1">
              {msgLoading ? (
                <p className="text-sm text-muted-foreground">加载中…</p>
              ) : messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">收件箱是空的。</p>
              ) : (
                messages.map((msg) => (
                  <button
                    key={msg.uid}
                    onClick={() => openMessage(msg.uid)}
                    className={`block w-full text-left rounded-xl border px-3 py-2.5 hover:bg-muted ${
                      detailUid === msg.uid ? 'border-foreground bg-muted' : 'border-border'
                    }`}
                  >
                    <span className={`block text-sm truncate ${msg.seen ? '' : 'font-bold'}`}>
                      {msg.subject}
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      {msg.from}
                    </span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      {msg.date ? new Date(msg.date).toLocaleString('zh-CN') : ''}
                    </span>
                  </button>
                ))
              )}
              {msgTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-sm text-muted-foreground">
                  <span>
                    第 {msgPage} / {msgTotalPages} 页
                  </span>
                  <div className="flex gap-2">
                    <button
                      disabled={msgPage <= 1}
                      onClick={() => setMsgPage(msgPage - 1)}
                      className="rounded-btn border border-border px-3 py-1 disabled:opacity-50"
                    >
                      上一页
                    </button>
                    <button
                      disabled={msgPage >= msgTotalPages}
                      onClick={() => setMsgPage(msgPage + 1)}
                      className="rounded-btn border border-border px-3 py-1 disabled:opacity-50"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-3 rounded-2xl border border-border bg-card p-6 shadow-sm min-h-[300px]">
              {!detail ? (
                <p className="text-sm text-muted-foreground">点左侧一封邮件查看正文。</p>
              ) : (
                <article>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold">{detail.subject}</h3>
                    <button
                      onClick={() => deleteMessage(detail.uid)}
                      className="shrink-0 rounded-btn border border-red-200 px-3 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      删除这封邮件
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground break-words">
                    发件人：{detail.from}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground break-words">
                    收件人：{detail.to || selectedEmail}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    时间：{detail.date ? new Date(detail.date).toLocaleString('zh-CN') : ''}
                  </p>
                  {detail.attachments.length > 0 && (
                    <div className="mt-4 border-t border-border pt-3">
                      <p className="text-sm font-semibold mb-2">
                        附件（{detail.attachments.length} 个，超过 30MB 请去邮局下载）
                      </p>
                      <ul className="space-y-1">
                        {detail.attachments.map((a) => (
                          <li key={a.index}>
                            <button
                              onClick={() => downloadAttachment(detail.uid, a.index, a.filename)}
                              className="text-sm text-blue-600 hover:underline break-words"
                            >
                              {a.filename}（{(a.size / 1024).toFixed(1)} KB）
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-4 border-t border-border pt-4">
                    {detail.html ? (
                      <iframe
                        title="邮件正文"
                        sandbox=""
                        srcDoc={detail.html}
                        className="w-full border-0"
                        style={{ height: 640 }}
                      />
                    ) : detail.text ? (
                      <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                        {detail.text}
                      </pre>
                    ) : (
                      <p className="text-sm text-muted-foreground">这封邮件没有可显示的正文。</p>
                    )}
                  </div>
                </article>
              )}
            </div>
          </div>
        </div>
  ) : null;

  // 邮箱行（含行内展开的收件箱）。常用邮箱与主列表共用：同一邮箱被选中时，
  // 收件箱只在常用区展开一次，主列表里该行不再重复展开
  const mailboxRow = (m: UlifeMailbox, inboxHere: boolean) => (
    <Fragment key={m.email}>
      <tr className="border-b border-border last:border-0">
        <td className="py-2.5 pr-3 font-medium break-all">
          <button
            type="button"
            title="点击复制邮箱地址"
            onClick={() => copyEmail(m.email)}
            className="text-left hover:text-blue-600 hover:underline"
          >
            {m.email}
            {copiedEmail === m.email && (
              <span className="ml-2 text-xs font-normal text-emerald-600">已复制</span>
            )}
          </button>
        </td>
        <td className="py-2.5 pr-3 text-muted-foreground">{m.quotaMb} MB</td>
        <td className="py-2.5 pr-3 text-muted-foreground">
          {m.createdAt ? new Date(m.createdAt).toLocaleDateString('zh-CN') : '—'}
        </td>
        <td className="py-2.5 pr-3">
          {m.museRegistered ? (
            <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-xs font-semibold">
              已注册
              {m.museRegisteredAt
                ? ` · ${new Date(m.museRegisteredAt).toLocaleDateString('zh-CN')}`
                : ''}
            </span>
          ) : (
            <span className="rounded-full bg-muted text-muted-foreground px-2.5 py-0.5 text-xs">
              未注册
            </span>
          )}
        </td>
        <td className="py-2.5 pr-3">
          {m.harkRegistered ? (
            <span className="rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 px-2.5 py-0.5 text-xs font-semibold">
              已注册
              {m.harkRegisteredAt
                ? ` · ${new Date(m.harkRegisteredAt).toLocaleDateString('zh-CN')}`
                : ''}
            </span>
          ) : (
            <span className="rounded-full bg-muted text-muted-foreground px-2.5 py-0.5 text-xs">
              未注册
            </span>
          )}
        </td>
        <td className="py-2.5 whitespace-nowrap">
          <button
            onClick={() => openInbox(m.email)}
            className="mr-3 text-blue-600 hover:underline"
          >
            {selectedEmail === m.email ? '收起' : '查看收件'}
          </button>
          <button
            disabled={busy}
            onClick={() => toggleRegistered(m)}
            className="text-blue-600 hover:underline disabled:opacity-50"
          >
            {m.museRegistered ? '取消 Muse 标记' : '标记 Muse 已注册'}
          </button>
          <button
            disabled={busy}
            onClick={() => toggleHarkRegistered(m)}
            className="ml-3 text-blue-600 hover:underline disabled:opacity-50"
          >
            {m.harkRegistered ? '取消 hark 标记' : '标记 hark 已注册'}
          </button>
        </td>
      </tr>
      {selectedEmail === m.email && inboxHere && (
        <tr className="border-b border-border">
          <td colSpan={6} className="px-1 py-4">
            {inboxPanel}
          </td>
        </tr>
      )}
    </Fragment>
  );

  return (
    <div className="space-y-8 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">邮箱管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          ulife.vip、xsofty.us.ci、agentslife.cc.cd、tmpemail.ccwu.cc、utime.cloud 五个域名的邮箱，专用于注册 Muse。点“查看收件”按需拉取该邮箱的收件箱（走 Dovecot
          主用户登录，不读单邮箱密码）；点邮箱地址可复制；“Muse 注册”一列标记该邮箱是否已经注册过 Muse，点按钮即可切换。
          列表里不显示任何邮箱密码。
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-4 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
          {error}{' '}
          {error.includes('401') && (
            <Link href="/admin/login" className="underline font-semibold">
              去重新登录
            </Link>
          )}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-4 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {pinned.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-base font-semibold">常用邮箱</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            常用的 5 个邮箱一直放在这里，不受下方翻页、筛选与搜索影响，点“查看收件”直接看邮件。
          </p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground border-b border-border">
                <th className="py-2 pr-3 font-medium">邮箱</th>
                <th className="py-2 pr-3 font-medium">配额</th>
                <th className="py-2 pr-3 font-medium">创建时间</th>
                <th className="py-2 pr-3 font-medium">Muse 注册</th>
                <th className="py-2 pr-3 font-medium">hark.com 注册</th>
                <th className="py-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>{pinned.map((m) => mailboxRow(m, true))}</tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {domainButton('all', '全部域名', allDomainsTotal)}
        {domainButton('ulife.vip', 'ulife.vip', domainTotal('ulife.vip'))}
        {domainButton('xsofty.us.ci', 'xsofty.us.ci', domainTotal('xsofty.us.ci'))}
        {domainButton('agentslife.cc.cd', 'agentslife.cc.cd', domainTotal('agentslife.cc.cd'))}
        {domainButton('tmpemail.ccwu.cc', 'tmpemail.ccwu.cc', domainTotal('tmpemail.ccwu.cc'))}
        {domainButton('utime.cloud', 'utime.cloud', domainTotal('utime.cloud'))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {filterButton('all', '全部', summary.total, filter === 'all')}
        {filterButton('registered', '已注册 Muse', summary.registered, filter === 'registered')}
        {filterButton('unregistered', '未注册 Muse', summary.unregistered, filter === 'unregistered')}
        {harkFilterButton('all', 'hark 全部', summary.total, harkFilter === 'all')}
        {harkFilterButton('registered', '已注册 hark', summary.harkRegistered, harkFilter === 'registered')}
        {harkFilterButton('unregistered', '未注册 hark', summary.harkUnregistered, harkFilter === 'unregistered')}
        <div className="ml-auto flex gap-2">
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applySearch();
            }}
            placeholder="搜索邮箱，例如 new"
            maxLength={64}
            className="rounded-btn border border-border px-3 py-2 text-sm bg-background w-56"
          />
          <button
            onClick={applySearch}
            className="rounded-btn border border-border px-4 py-2 text-sm bg-background hover:bg-muted"
          >
            搜索
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">加载中…</p>
        ) : mailboxes.length === 0 ? (
          <p className="text-sm text-muted-foreground">没有符合条件的邮箱。</p>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3 font-medium">邮箱</th>
                  <th className="py-2 pr-3 font-medium">配额</th>
                  <th className="py-2 pr-3 font-medium">创建时间</th>
                  <th className="py-2 pr-3 font-medium">Muse 注册</th>
                  <th className="py-2 pr-3 font-medium">hark.com 注册</th>
                  <th className="py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>{mailboxes.map((m) => mailboxRow(m, !PINNED_SET.has(m.email)))}</tbody>
            </table>
            <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
              <span>
                共 {total} 个邮箱，第 {page} / {totalPages || 1} 页
              </span>
              <div className="flex gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => {
                    closeInbox();
                    setPage(page - 1);
                  }}
                  className="rounded-btn border border-border px-3 py-1.5 disabled:opacity-50"
                >
                  上一页
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => {
                    closeInbox();
                    setPage(page + 1);
                  }}
                  className="rounded-btn border border-border px-3 py-1.5 disabled:opacity-50"
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        )}
      </div>

    </div>
  );
}
