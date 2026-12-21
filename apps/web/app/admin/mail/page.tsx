'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { mailboxTypeLabel, useMailContext } from '../mail-context';
import { parseImportText } from './import-parse';

type MailListItem = {
  uid: number;
  from: string;
  subject: string;
  date: string | null;
  seen: boolean;
};

type MailDetail = MailListItem & {
  to: string;
  text: string | null;
  html: string | null;
  attachments: { index: number; filename: string; contentType: string; size: number }[];
};

type UnifiedItem = MailListItem & {
  mailboxId: string;
  mailboxEmail: string;
  mailboxType: string;
  groupId: string;
  groupLabel: string;
};

type UnifiedFailed = { mailboxId: string; email: string; groupLabel: string; error: string };

const LAST_CHECK_KEY = 'xblog_unified_last_check';
const RANGE_LABELS: Record<string, string> = {
  last: '自上次查看以来',
  '24h': '最近 24 小时',
  '72h': '最近 3 天',
  '7d': '最近 7 天',
};

const MAILBOX_ORDER: Record<string, number> = {
  numeric: 0,
  letter: 1,
  foxmail: 2,
  '163': 0,
  yeah: 0,
};

function mailboxOrder(t: string): number {
  return MAILBOX_ORDER[t] ?? 9;
}

function groupProviderLabel(mailboxes: { mailboxType: string }[]): string {
  if (mailboxes.some((m) => m.mailboxType === '163')) return '163';
  if (mailboxes.some((m) => m.mailboxType === 'yeah')) return 'yeah.net';
  return 'QQ';
}

function computeSince(range: string): Date {
  const now = Date.now();
  if (range === '72h') return new Date(now - 72 * 60 * 60 * 1000);
  if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000);
  if (range === 'last') {
    try {
      const saved = localStorage.getItem(LAST_CHECK_KEY);
      if (saved) {
        const d = new Date(saved);
        if (!Number.isNaN(d.getTime())) return d;
      }
    } catch {
      // 忽略本地存储异常
    }
  }
  return new Date(now - 24 * 60 * 60 * 1000);
}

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

export default function AdminMailPage() {
  const {
    groups,
    selectedMailboxId,
    setSelectedMailboxId,
    selectedMailbox,
    selectedGroup,
    refreshGroups,
    editGroupId,
    setEditGroupId,
    unifiedMode,
    setUnifiedMode,
  } = useMailContext();

  // 卡片墙是邮箱管理的主视图：搜索找分组，点卡片上的邮箱进阅读视图；
  // 全部新邮件是另一个视图（unifiedMode），三者互斥
  const [view, setView] = useState<'cards' | 'mailbox'>('cards');
  const [groupSearch, setGroupSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importResults, setImportResults] = useState<
    { label: string; status: string; message: string }[] | null
  >(null);
  const [isImporting, setIsImporting] = useState(false);

  const [messages, setMessages] = useState<MailListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [detail, setDetail] = useState<MailDetail | null>(null);
  const [detailMailboxId, setDetailMailboxId] = useState<string | null>(null);
  const [isMsgLoading, setIsMsgLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // 全部新邮件（统一视图）状态
  const [unifiedItems, setUnifiedItems] = useState<UnifiedItem[]>([]);
  const [unifiedTotal, setUnifiedTotal] = useState(0);
  const [unifiedDuplicates, setUnifiedDuplicates] = useState(0);
  const [unifiedSince, setUnifiedSince] = useState('');
  const [unifiedCheckedAt, setUnifiedCheckedAt] = useState('');
  const [unifiedMailboxes, setUnifiedMailboxes] = useState({ total: 0, ok: 0, failed: 0 });
  const [unifiedFailed, setUnifiedFailed] = useState<UnifiedFailed[]>([]);
  const [unifiedRange, setUnifiedRange] = useState('last');
  const [unifiedLoading, setUnifiedLoading] = useState(false);
  const [unifiedLoaded, setUnifiedLoaded] = useState(false);
  const [lastCheck, setLastCheck] = useState('');

  // 批量删除选中状态：统一视图用 "mailboxId:uid"，单个邮箱视图用 uid
  const [unifiedSelected, setUnifiedSelected] = useState<Set<string>>(new Set());
  const [singleSelected, setSingleSelected] = useState<Set<number>>(new Set());
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);

  const [newLabel, setNewLabel] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newType, setNewType] = useState('numeric');
  const [newAuthCode, setNewAuthCode] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  // 编辑面板本地状态：组名、总授权码（空 = 保留原授权码）、每个邮箱的邮箱/类型
  const editGroup = groups.find((g) => g.id === editGroupId) || null;
  const [editLabel, setEditLabel] = useState('');
  const [editGroupAuthCode, setEditGroupAuthCode] = useState('');
  const [editMailboxEmail, setEditMailboxEmail] = useState<Record<string, string>>({});
  const [editMailboxType, setEditMailboxType] = useState<Record<string, string>>({});
  const [addEmail, setAddEmail] = useState('');
  const [addType, setAddType] = useState('letter');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (editGroup) {
      setEditLabel(editGroup.label);
      setEditGroupAuthCode('');
      setEditMailboxEmail(Object.fromEntries(editGroup.mailboxes.map((m) => [m.id, m.email])));
      setEditMailboxType(Object.fromEntries(editGroup.mailboxes.map((m) => [m.id, m.mailboxType])));
      setAddEmail('');
      setAddType(editGroup.mailboxes.length === 0 ? 'numeric' : 'letter');
    }
  }, [editGroup]);

  // 点卡片上的“更新”后，把编辑面板滚到眼前
  useEffect(() => {
    if (editGroupId) {
      document
        .getElementById('mail-edit-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [editGroupId]);

  // 卡片墙搜索：按分组名（QQ 号）或任意邮箱地址片段过滤
  const filteredGroups = useMemo(() => {
    const kw = groupSearch.trim().toLowerCase();
    if (!kw) return groups;
    return groups.filter(
      (g) =>
        g.label.toLowerCase().includes(kw) ||
        g.mailboxes.some((m) => m.email.toLowerCase().includes(kw)),
    );
  }, [groups, groupSearch]);

  // 批量导入预览：粘贴即解析，已存在的分组标出来（提交后后端跳过或补缺失邮箱）
  const importRows = useMemo(() => parseImportText(importText), [importText]);
  const existingEmails = useMemo(
    () => new Set(groups.flatMap((g) => g.mailboxes.map((m) => m.email.toLowerCase()))),
    [groups],
  );
  const importSubmittable = importRows.filter((r) => !r.problem);

  const openMailboxFromCard = (mailboxId: string) => {
    setSelectedMailboxId(mailboxId);
    setDetail(null);
    setDetailMailboxId(null);
    setView('mailbox');
  };

  const handleImport = async () => {
    if (importSubmittable.length === 0 || isImporting) return;
    setErrorMessage('');
    setSuccessMessage('');
    setImportResults(null);
    setIsImporting(true);
    try {
      const data = await apiFetch<{
        results: { label: string; status: string; message: string }[];
      }>('/api/mail/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: importSubmittable.map((r) => ({
            label: r.label,
            authCode: r.authCode,
            mailboxes: r.mailboxes,
          })),
        }),
      });
      setImportResults(data.results);
      // 导入完立刻清空输入框，授权码不留在页面上
      setImportText('');
      const created = data.results.filter((r) => r.status === 'created' || r.status === 'partial').length;
      const updated = data.results.filter((r) => r.status === 'updated').length;
      const exists = data.results.filter((r) => r.status === 'exists').length;
      const failed = data.results.filter((r) => r.status === 'failed').length;
      setSuccessMessage(
        `批量导入完成：新建 ${created} 组，补邮箱 ${updated} 组，已存在跳过 ${exists} 组，失败 ${failed} 组。逐行结果见下方。`,
      );
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsImporting(false);
    }
  };

  const loadMessages = useCallback(async () => {
    // 只在阅读单个邮箱时拉邮件，卡片墙和全部新邮件视图不触发
    if (view !== 'mailbox' || unifiedMode) return;
    if (!selectedMailboxId) {
      setMessages([]);
      setTotal(0);
      setTotalPages(0);
      setDetail(null);
      return;
    }
    setIsMsgLoading(true);
    setErrorMessage('');
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (q) qs.set('q', q);
      const data = await apiFetch<{
        items: MailListItem[];
        total: number;
        totalPages: number;
      }>(`/api/mail/accounts/${selectedMailboxId}/messages?${qs.toString()}`);
      setMessages(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsMsgLoading(false);
    }
  }, [selectedMailboxId, page, q, view, unifiedMode]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // 全部新邮件：按时间范围一次拉所有邮箱的新邮件。
  // 注意：这里不自动改“上次查看时间”，否则一刷新列表就丢了；
  // 看完后点“已看完，更新上次查看时间”，下次“自上次查看以来”才从那时开始算。
  const loadUnified = useCallback(async (range: string, reuseSince?: string) => {
    setUnifiedLoading(true);
    setErrorMessage('');
    try {
      const saved = (() => {
        try {
          return localStorage.getItem(LAST_CHECK_KEY) || '';
        } catch {
          return '';
        }
      })();
      setLastCheck(saved);
      const since = reuseSince || computeSince(range).toISOString();
      const qs = new URLSearchParams({ since, limitPerMailbox: '20', maxTotal: '100' });
      const data = await apiFetch<{
        items: UnifiedItem[];
        total: number;
        duplicatesRemoved?: number;
        since: string;
        checkedAt: string;
        mailboxesTotal: number;
        mailboxesOk: number;
        mailboxesFailed: number;
        failed: UnifiedFailed[];
      }>(`/api/mail/recent?${qs.toString()}`);
      setUnifiedItems(data.items);
      setUnifiedTotal(data.total);
      setUnifiedDuplicates(data.duplicatesRemoved || 0);
      setUnifiedSince(data.since);
      setUnifiedCheckedAt(data.checkedAt);
      setUnifiedMailboxes({ total: data.mailboxesTotal, ok: data.mailboxesOk, failed: data.mailboxesFailed });
      setUnifiedFailed(data.failed || []);
      setUnifiedLoaded(true);
      setUnifiedSelected(new Set());
      setDetail(null);
      setDetailMailboxId(null);
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setUnifiedLoading(false);
    }
  }, []);

  useEffect(() => {
    if (unifiedMode && !unifiedLoaded) {
      loadUnified(unifiedRange);
    }
  }, [unifiedMode, unifiedLoaded, unifiedRange, loadUnified]);

  const handleUnifiedRange = (range: string) => {
    setUnifiedRange(range);
    loadUnified(range);
  };

  const handleMarkViewed = () => {
    if (!unifiedCheckedAt) return;
    try {
      localStorage.setItem(LAST_CHECK_KEY, unifiedCheckedAt);
      setLastCheck(unifiedCheckedAt);
      setSuccessMessage(`已更新上次查看时间（${new Date(unifiedCheckedAt).toLocaleString('zh-CN')}），下次“自上次查看以来”从这时开始算。`);
    } catch {
      setErrorMessage('本地存储失败，上次查看时间没有更新');
    }
  };

  const openUnifiedMessage = async (item: UnifiedItem) => {
    setErrorMessage('');
    try {
      const data = await apiFetch<MailDetail>(`/api/mail/accounts/${item.mailboxId}/messages/${item.uid}`);
      setDetail(data);
      setDetailMailboxId(item.mailboxId);
      if (!data.seen) {
        await apiFetch(`/api/mail/accounts/${item.mailboxId}/messages/${item.uid}/read`, { method: 'POST' });
        setUnifiedItems((prev) =>
          prev.map((m) => (m.mailboxId === item.mailboxId && m.uid === item.uid ? { ...m, seen: true } : m)),
        );
      }
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  useEffect(() => {
    setPage(1);
    setDetail(null);
    setSingleSelected(new Set());
  }, [selectedMailboxId]);

  const openMessage = async (uid: number) => {
    if (!selectedMailboxId) return;
    setErrorMessage('');
    try {
      const data = await apiFetch<MailDetail>(`/api/mail/accounts/${selectedMailboxId}/messages/${uid}`);
      setDetail(data);
      setDetailMailboxId(selectedMailboxId);
      if (!data.seen) {
        await apiFetch(`/api/mail/accounts/${selectedMailboxId}/messages/${uid}/read`, { method: 'POST' });
        setMessages((prev) => prev.map((m) => (m.uid === uid ? { ...m, seen: true } : m)));
      }
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    if (!newLabel.trim() || !newEmail.trim() || !newAuthCode.trim()) {
      setErrorMessage('备注名、邮箱与授权码都要填');
      return;
    }
    setIsAdding(true);
    try {
      await apiFetch('/api/mail/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newLabel.trim(),
          email: newEmail.trim(),
          mailboxType: newType,
          authCode: newAuthCode.trim(),
        }),
      });
      setNewLabel('');
      setNewEmail('');
      setNewAuthCode('');
      setShowAddForm(false);
      setSuccessMessage(
        newType === '163'
          ? '已添加该 163 邮箱，IMAP 登录测试通过，在卡片墙里点它即可看邮件'
          : newType === 'yeah'
            ? '已添加该 yeah.net 邮箱，IMAP 登录测试通过，在卡片墙里点它即可看邮件'
            : '已添加该 QQ，IMAP 登录测试通过，在卡片墙里点它的邮箱即可看邮件',
      );
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsAdding(false);
    }
  };

  const handleSaveGroup = async () => {
    if (!editGroup || !editLabel.trim()) return;
    setErrorMessage('');
    setSuccessMessage('');
    setIsEditing(true);
    try {
      const body: Record<string, string> = { label: editLabel.trim() };
      if (editGroupAuthCode.trim()) body.authCode = editGroupAuthCode.trim();
      await apiFetch(`/api/mail/groups/${editGroup.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setEditGroupAuthCode('');
      setSuccessMessage('分组信息已更新（换授权码时会用组下所有邮箱各测一次登录）');
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsEditing(false);
    }
  };

  const handleSaveMailbox = async (mailboxId: string) => {
    if (!editGroup) return;
    setErrorMessage('');
    setSuccessMessage('');
    setIsEditing(true);
    try {
      const body: Record<string, string> = {};
      if (editMailboxEmail[mailboxId] !== undefined) body.email = editMailboxEmail[mailboxId].trim();
      if (editMailboxType[mailboxId] !== undefined) body.mailboxType = editMailboxType[mailboxId];
      await apiFetch(`/api/mail/mailboxes/${mailboxId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setSuccessMessage('该邮箱已更新（改了邮箱时会用该组的授权码先测 IMAP 登录）');
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsEditing(false);
    }
  };

  const handleAddMailbox = async () => {
    if (!editGroup || !addEmail.trim()) {
      setErrorMessage('要添加的邮箱要填');
      return;
    }
    setErrorMessage('');
    setSuccessMessage('');
    setIsEditing(true);
    try {
      await apiFetch(`/api/mail/groups/${editGroup.id}/mailboxes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: addEmail.trim(), mailboxType: addType }),
      });
      setAddEmail('');
      setSuccessMessage('已给该组添加一个邮箱，用组授权码登录测试通过');
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsEditing(false);
    }
  };

  const handleBatchDelete = async (items: { mailboxId: string; uid: number }[]) => {
    if (items.length === 0 || isBatchDeleting) return;
    if (
      !window.confirm(
        `确定要删除选中的 ${items.length} 封邮件吗？删除后它们将从收件箱消失，QQ 邮箱里一般可在已删除里找回，具体以 QQ 邮箱为准。`,
      )
    )
      return;
    setErrorMessage('');
    setSuccessMessage('');
    setIsBatchDeleting(true);
    try {
      const data = await apiFetch<{
        total: number;
        deletedCount: number;
        failedCount: number;
        deleted: { mailboxId: string; email: string; uid: number }[];
        failed: { mailboxId: string; email: string; uid: number; error: string }[];
      }>('/api/mail/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const deletedKeys = new Set(data.deleted.map((d) => `${d.mailboxId}:${d.uid}`));
      if (unifiedMode) {
        setUnifiedItems((prev) => prev.filter((m) => !deletedKeys.has(`${m.mailboxId}:${m.uid}`)));
        setUnifiedTotal((n) => Math.max(0, n - data.deletedCount));
        setUnifiedSelected((prev) => {
          const next = new Set(prev);
          for (const k of deletedKeys) next.delete(k);
          return next;
        });
      } else {
        const deletedUids = new Set(data.deleted.map((d) => d.uid));
        setMessages((prev) => prev.filter((m) => !deletedUids.has(m.uid)));
        setTotal((n) => Math.max(0, n - data.deletedCount));
        if (messages.length > 0 && messages.length <= data.deletedCount && page > 1) setPage(page - 1);
        setSingleSelected((prev) => {
          const next = new Set(prev);
          for (const u of deletedUids) next.delete(u);
          return next;
        });
      }
      if (detail && deletedKeys.has(`${detailMailboxId}:${detail.uid}`)) {
        setDetail(null);
        setDetailMailboxId(null);
      }
      if (data.failedCount > 0) {
        setErrorMessage(
          `已删除 ${data.deletedCount} 封，${data.failedCount} 封删除失败：` +
            data.failed
              .slice(0, 3)
              .map((f) => `${f.email || f.mailboxId}（${f.error}）`)
              .join('；'),
        );
        setSuccessMessage('');
      } else {
        setSuccessMessage(`已删除 ${data.deletedCount} 封邮件`);
      }
    } catch (err) {
      setErrorMessage(errText(err));
    } finally {
      setIsBatchDeleting(false);
    }
  };

  const handleBatchDeleteUnified = () => {
    const items = [...unifiedSelected].map((key) => {
      const idx = key.lastIndexOf(':');
      return { mailboxId: key.slice(0, idx), uid: parseInt(key.slice(idx + 1), 10) };
    });
    handleBatchDelete(items);
  };

  const handleBatchDeleteSingle = () => {
    if (!selectedMailboxId) return;
    handleBatchDelete([...singleSelected].map((uid) => ({ mailboxId: selectedMailboxId, uid })));
  };

  const handleDeleteMessage = async (uid: number, mailboxId?: string) => {
    const targetMailboxId = mailboxId || detailMailboxId || selectedMailboxId;
    if (!targetMailboxId) return;
    if (!window.confirm('确定要删除这封邮件吗？删除后它将从收件箱消失，QQ 邮箱里一般可在已删除里找回，具体以 QQ 邮箱为准。')) return;
    setErrorMessage('');
    setSuccessMessage('');
    try {
      await apiFetch(`/api/mail/accounts/${targetMailboxId}/messages/${uid}`, { method: 'DELETE' });
      if (detail?.uid === uid) {
        setDetail(null);
        setDetailMailboxId(null);
      }
      setSuccessMessage('已删除该邮件');
      if (unifiedMode) {
        setUnifiedItems((prev) => prev.filter((m) => !(m.mailboxId === targetMailboxId && m.uid === uid)));
        setUnifiedTotal((t) => Math.max(0, t - 1));
        return;
      }
      if (messages.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadMessages();
      }
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  const handleDeleteMailbox = async (mailboxId: string, isLast: boolean) => {
    if (!window.confirm(isLast ? '这是该组最后一个邮箱，删除后该组也会一起消失，确定吗？' : '确定要删除这个邮箱吗？只删除后台的配置，不会删除邮箱里的邮件。')) return;
    setErrorMessage('');
    try {
      await apiFetch(`/api/mail/mailboxes/${mailboxId}`, { method: 'DELETE' });
      if (isLast) setEditGroupId('');
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  const handleDeleteGroup = async () => {
    if (!editGroup) return;
    if (!window.confirm('确定要删除该组吗？会同时删除它下面所有邮箱的后台配置，不会删除邮箱里的邮件。')) return;
    setErrorMessage('');
    try {
      await apiFetch(`/api/mail/groups/${editGroup.id}`, { method: 'DELETE' });
      setEditGroupId('');
      await refreshGroups();
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  const downloadAttachment = async (uid: number, index: number, filename: string) => {
    const targetMailboxId = detailMailboxId || selectedMailboxId;
    if (!targetMailboxId) return;
    try {
      const token = localStorage.getItem('xblog_token');
      const res = await fetch(`/api/mail/accounts/${targetMailboxId}/messages/${uid}/attachments/${index}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('下载附件失败');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(errText(err));
    }
  };

  const detailMailboxEmail =
    (detailMailboxId
      ? groups.flatMap((g) => g.mailboxes).find((m) => m.id === detailMailboxId)?.email
      : selectedMailbox?.email) || '';

  const detailPane = (
    <div className="lg:col-span-3 rounded-2xl border border-border bg-card p-6 shadow-sm min-h-[300px]">
      {!detail ? (
        <p className="text-sm text-muted-foreground">点左侧一封邮件查看正文。</p>
      ) : (
        <article>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold">{detail.subject}</h2>
            <button
              onClick={() => handleDeleteMessage(detail.uid)}
              className="shrink-0 rounded-btn border border-red-200 px-3 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              删除这封邮件
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground break-words">发件人：{detail.from}</p>
          <p className="mt-1 text-xs text-muted-foreground break-words">收件人：{detail.to || detailMailboxEmail}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            时间：{detail.date ? new Date(detail.date).toLocaleString('zh-CN') : ''}
          </p>
          {detail.attachments.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <p className="text-sm font-semibold mb-2">附件（{detail.attachments.length} 个，超过 30MB 请去 QQ 邮箱下载）</p>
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
              <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed">{detail.text}</pre>
            ) : (
              <p className="text-sm text-muted-foreground">这封邮件没有可显示的正文。</p>
            )}
          </div>
        </article>
      )}
    </div>
  );

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">邮箱管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          一张卡片一个分组（通常是一个 QQ），卡上是它的数字、字母、Foxmail 邮箱，点哪个看哪个的邮件；上方搜索框输 QQ 号或地址片段即可过滤，不用再滚长列表。“全部新邮件”一次看所有邮箱在选定时间范围内的新邮件。
          一个 QQ 的三个邮箱共用一个总授权码；163 和 yeah.net 分组各只有 1 个邮箱，用它自己的客户端授权密码。授权码只在添加、更新或批量导入时提交给后端加密保存，页面上不回显。邮件可单删也可勾选批量删，删前都会二次确认。
        </p>
      </div>

      {!unifiedMode && view === 'cards' && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={groupSearch}
            onChange={(e) => setGroupSearch(e.target.value)}
            placeholder="搜索 QQ 号或邮箱地址，例如 5675 或 xjchilli"
            className="flex-1 min-w-[220px] rounded-btn border border-border px-3 py-2 text-sm bg-background"
          />
          <span className="text-xs text-muted-foreground">
            {groupSearch.trim()
              ? `匹配 ${filteredGroups.length} / ${groups.length} 个分组`
              : `共 ${groups.length} 个分组`}
          </span>
          <button
            onClick={() => setUnifiedMode(true)}
            className="rounded-btn bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            全部新邮件
          </button>
          <button
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowImport(false);
            }}
            className="rounded-btn border border-border px-4 py-2 text-sm font-semibold"
          >
            添加分组
          </button>
          <button
            onClick={() => {
              setShowImport((v) => !v);
              setShowAddForm(false);
            }}
            className="rounded-btn border border-border px-4 py-2 text-sm font-semibold"
          >
            批量导入
          </button>
        </div>
      )}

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

      {showAddForm && (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h2 className="text-base font-semibold mb-4">添加邮箱分组</h2>
        <form onSubmit={handleAddGroup} className="grid gap-3 sm:grid-cols-5">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={
              newType === '163'
                ? '备注名，例如：163主号'
                : newType === 'yeah'
                  ? '备注名，例如：yeah主号'
                  : 'QQ 备注名，例如：主号'
            }
            maxLength={50}
            className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
          />
          <input
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder={
              newType === '163'
                ? '163 邮箱，例如：example@163.com'
                : newType === 'yeah'
                  ? 'yeah.net 邮箱，例如：example@yeah.net'
                  : '第一个邮箱，例如：123456@qq.com'
            }
            maxLength={100}
            className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value)}
            className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
          >
            <option value="numeric">数字邮箱</option>
            <option value="letter">字母邮箱</option>
            <option value="foxmail">Foxmail 邮箱</option>
            <option value="163">163 邮箱</option>
            <option value="yeah">yeah.net 邮箱</option>
          </select>
          <input
            type="password"
            value={newAuthCode}
            onChange={(e) => setNewAuthCode(e.target.value)}
            placeholder={
              newType === '163'
                ? '163 客户端授权密码（非 163 登录密码）'
                : newType === 'yeah'
                  ? 'yeah.net 客户端授权密码（非登录密码）'
                  : 'QQ 总授权码（非 QQ 密码，三个邮箱共用）'
            }
            maxLength={100}
            autoComplete="off"
            className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
          />
          <button
            type="submit"
            disabled={isAdding}
            className="rounded-btn bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {isAdding ? '测试登录中...' : '添加并测试'}
          </button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">
          添加前请先在对应邮箱设置里开启 IMAP 服务并生成授权码（QQ 在 QQ 邮箱设置里，163 在 163 网页邮箱设置里开启 IMAP 并生成客户端授权密码，yeah.net 在 yeah.net 网页邮箱设置里开启 IMAP 并生成客户端授权密码）；添加时会先测一次 IMAP 登录，通了才保存。一个 QQ 之后最多再加 2 个邮箱（数字、字母、Foxmail 各一），新邮箱共用该 QQ 的总授权码，不用再填授权码；163 分组和 yeah.net 分组各只能有 1 个邮箱。多个 QQ 一起加，用上方“批量导入”粘贴表格行更快。
        </p>
      </div>
      )}

      {showImport && (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-base font-semibold">批量导入邮箱分组</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            在飞书多维表格里选中要添加的行复制，整段粘贴到下面即可：列序不限，一行一个 QQ，自动识别 QQ 号、数字/字母/Foxmail 邮箱和授权码；已存在的分组会自动跳过（缺邮箱的会补上），不会改已有分组的授权码。每行都会先测 IMAP 登录，通了才保存。授权码只提交给后端加密保存，预览里不显示原文，导入后输入框自动清空。
          </p>
          <textarea
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setImportResults(null);
            }}
            rows={6}
            placeholder="把从表格复制的行粘贴到这里，一行一个 QQ"
            className="mt-3 w-full rounded-btn border border-border px-3 py-2 text-sm bg-background font-mono"
          />
          {importRows.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">分组</th>
                    <th className="py-1.5 pr-3 font-medium">邮箱</th>
                    <th className="py-1.5 pr-3 font-medium">授权码</th>
                    <th className="py-1.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {importRows.map((r, i) => {
                    const exists = r.mailboxes.some((m) => existingEmails.has(m.email));
                    return (
                      <tr key={i} className="border-b border-border/60 align-top">
                        <td className="py-1.5 pr-3 font-semibold">{r.label}</td>
                        <td className="py-1.5 pr-3 break-words">
                          {r.mailboxes.map((m) => `${m.email}（${mailboxTypeLabel(m.mailboxType)}）`).join('、') || '—'}
                        </td>
                        <td className="py-1.5 pr-3">{r.authCode ? '已识别（不显示）' : '缺失'}</td>
                        <td className="py-1.5">
                          {r.problem ? (
                            <span className="text-red-500">{r.problem}，不导入</span>
                          ) : exists ? (
                            <span className="text-amber-600 dark:text-amber-400">已存在，跳过或补缺失邮箱</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">待导入</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={handleImport}
              disabled={importSubmittable.length === 0 || isImporting}
              className="rounded-btn bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {isImporting
                ? '逐行测试登录并导入中，请稍等…'
                : `确认导入（${importSubmittable.length} 行）`}
            </button>
            {importText && (
              <button
                onClick={() => {
                  setImportText('');
                  setImportResults(null);
                }}
                className="rounded-btn border border-border px-3 py-2 text-sm"
              >
                清空
              </button>
            )}
          </div>
          {importResults && (
            <ul className="mt-3 space-y-1 text-xs">
              {importResults.map((r, i) => (
                <li key={i} className="break-words">
                  <span
                    className={
                      r.status === 'failed'
                        ? 'text-red-500'
                        : r.status === 'exists'
                          ? 'text-muted-foreground'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    {r.label}：
                  </span>
                  {r.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editGroup && (
        <div id="mail-edit-panel" className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">更新分组：{editGroup.label}</h2>
            <button onClick={() => setEditGroupId('')} className="text-sm text-muted-foreground hover:underline">
              关闭
            </button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            更新动作很少用，所以平时不显示在这里，只有在卡片上点“更新”时才出现。一个分组只有一个授权码，QQ 分组下三个邮箱共用，163 分组和 yeah.net 分组各只有 1 个邮箱；授权码留空表示保留原来的，不会清空。
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <input
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
              placeholder="备注名"
              maxLength={50}
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
            />
            <input
              type="password"
              value={editGroupAuthCode}
              onChange={(e) => setEditGroupAuthCode(e.target.value)}
              placeholder="新授权码，留空保留原授权码"
              autoComplete="off"
              className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
            />
            <button
              onClick={handleSaveGroup}
              disabled={isEditing}
              className="rounded-btn border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              保存分组信息
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {editGroup.mailboxes.map((m) => (
              <div key={m.id} className="grid gap-2 sm:grid-cols-4 rounded-xl border border-border p-3">
                <input
                  value={editMailboxEmail[m.id] ?? m.email}
                  onChange={(e) => setEditMailboxEmail((prev) => ({ ...prev, [m.id]: e.target.value }))}
                  className="rounded-btn border border-border px-3 py-2 text-sm bg-background sm:col-span-2"
                />
                <select
                  value={editMailboxType[m.id] ?? m.mailboxType}
                  onChange={(e) => setEditMailboxType((prev) => ({ ...prev, [m.id]: e.target.value }))}
                  className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
                >
                  {m.mailboxType === '163' ? (
                    <option value="163">163 邮箱</option>
                  ) : m.mailboxType === 'yeah' ? (
                    <option value="yeah">yeah.net 邮箱</option>
                  ) : (
                    <>
                      <option value="numeric">数字邮箱</option>
                      <option value="letter">字母邮箱</option>
                      <option value="foxmail">Foxmail 邮箱</option>
                    </>
                  )}
                </select>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleSaveMailbox(m.id)}
                    disabled={isEditing}
                    className="rounded-btn bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    保存
                  </button>
                  <button
                    onClick={() => handleDeleteMailbox(m.id, editGroup.mailboxes.length === 1)}
                    className="rounded-btn border border-border px-3 py-2 text-xs text-red-500"
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
          {editGroup.mailboxes.length < (editGroup.mailboxes.some((m) => m.mailboxType === '163' || m.mailboxType === 'yeah') ? 1 : 3) ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-4">
              <input
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                placeholder="给该组再加一个邮箱（共用组授权码）"
                className="rounded-btn border border-border px-3 py-2 text-sm bg-background sm:col-span-2"
              />
              <select
                value={addType}
                onChange={(e) => setAddType(e.target.value)}
                className="rounded-btn border border-border px-3 py-2 text-sm bg-background"
              >
                <option value="numeric">数字邮箱</option>
                <option value="letter">字母邮箱</option>
                <option value="foxmail">Foxmail 邮箱</option>
              </select>
              <button
                onClick={handleAddMailbox}
                disabled={isEditing}
                className="rounded-btn bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                添加邮箱
              </button>
            </div>
          ) : (
            <p className="mt-4 text-xs text-muted-foreground">{editGroup.mailboxes.some((m) => m.mailboxType === '163') ? '该 163 分组已有 1 个邮箱，达到上限。' : editGroup.mailboxes.some((m) => m.mailboxType === 'yeah') ? '该 yeah.net 分组已有 1 个邮箱，达到上限。' : '该 QQ 已有 3 个邮箱，达到上限。'}</p>
          )}
          <div className="mt-4 border-t border-border pt-3">
            <button onClick={handleDeleteGroup} className="text-xs text-red-500 hover:underline">
              删除该组（同时删除它下面所有邮箱的后台配置，不删邮箱里的邮件）
            </button>
          </div>
        </div>
      )}

      {unifiedMode ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">全部新邮件</h2>
              <button
                onClick={() => {
                  setUnifiedMode(false);
                  setView('cards');
                }}
                className="text-sm text-muted-foreground hover:underline"
              >
                返回卡片墙
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              一次拉所有邮箱在选定时间范围内的新邮件，按时间倒序；每封下面都标了是哪个邮箱收到的。已读/未读以各邮箱自己的状态为准，点开即标记已读。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(RANGE_LABELS).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => handleUnifiedRange(key)}
                  disabled={unifiedLoading}
                  className={`rounded-btn border px-3 py-1.5 text-xs disabled:opacity-50 ${
                    unifiedRange === key ? 'bg-primary text-primary-foreground border-primary' : 'border-border'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {unifiedLoading
                ? '正在逐个登录各邮箱拉取，请稍等（邮箱多时约十几秒）…'
                : unifiedLoaded
                  ? `范围：${unifiedSince ? new Date(unifiedSince).toLocaleString('zh-CN') : ''} 至今，共 ${unifiedTotal} 封，${unifiedMailboxes.ok}/${unifiedMailboxes.total} 个邮箱拉取成功${unifiedDuplicates > 0 ? `，已合并 ${unifiedDuplicates} 封重复（同一 QQ 的数字/字母/Foxmail 收到的是同一封）` : ''}`
                  : ''}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              上次查看时间：{lastCheck ? new Date(lastCheck).toLocaleString('zh-CN') : '还没有记录，默认按最近 24 小时'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => loadUnified(unifiedRange, unifiedSince || undefined)}
                disabled={unifiedLoading}
                className="rounded-btn border border-border px-3 py-1.5 text-xs disabled:opacity-50"
              >
                刷新（同一范围）
              </button>
              <button
                onClick={handleMarkViewed}
                disabled={!unifiedCheckedAt || unifiedLoading}
                className="rounded-btn bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                已看完，更新上次查看时间
              </button>
            </div>
            {unifiedFailed.length > 0 && (
              <div className="mt-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 p-3 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-700 dark:text-amber-300">
                以下 {unifiedFailed.length} 个邮箱拉取失败（多半是授权码过期），其他邮箱的新邮件不受影响：
                <ul className="mt-1 space-y-1">
                  {unifiedFailed.map((f) => (
                    <li key={f.mailboxId} className="break-words">
                      {f.groupLabel} · {f.email}：{f.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={unifiedItems.length > 0 && unifiedItems.every((m) => unifiedSelected.has(`${m.mailboxId}:${m.uid}`))}
                  onChange={(e) => {
                    if (e.target.checked) setUnifiedSelected(new Set(unifiedItems.map((m) => `${m.mailboxId}:${m.uid}`)));
                    else setUnifiedSelected(new Set());
                  }}
                />
                全选本页
              </label>
              <span className="text-xs text-muted-foreground">已选 {unifiedSelected.size} 封</span>
              <button
                onClick={handleBatchDeleteUnified}
                disabled={unifiedSelected.size === 0 || isBatchDeleting}
                className="rounded-btn border border-red-200 px-3 py-1.5 text-xs text-red-500 disabled:opacity-50"
              >
                {isBatchDeleting ? '删除中…' : `删除选中（${unifiedSelected.size}）`}
              </button>
            </div>
            <ul className="mt-3 divide-y divide-border">
              {unifiedItems.map((m) => (
                <li key={`${m.mailboxId}-${m.uid}`} className="flex items-start gap-1">
                  <input
                    type="checkbox"
                    aria-label="选中这封邮件"
                    checked={unifiedSelected.has(`${m.mailboxId}:${m.uid}`)}
                    onChange={(e) => {
                      const key = `${m.mailboxId}:${m.uid}`;
                      setUnifiedSelected((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(key);
                        else next.delete(key);
                        return next;
                      });
                    }}
                    className="mt-4 shrink-0"
                  />
                  <button
                    onClick={() => openUnifiedMessage(m)}
                    className={`flex-1 min-w-0 text-left px-2 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900 rounded-btn ${
                      detail?.uid === m.uid && detailMailboxId === m.mailboxId ? 'bg-zinc-100 dark:bg-zinc-900' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {!m.seen && <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 shrink-0" />}
                      <span className={`text-sm truncate ${m.seen ? 'font-normal' : 'font-semibold'}`}>{m.subject}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-1">{m.from}</span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      {m.groupLabel} · {m.mailboxEmail}（{mailboxTypeLabel(m.mailboxType)}）
                    </span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      {m.date ? new Date(m.date).toLocaleString('zh-CN') : ''}
                    </span>
                  </button>
                  <button
                    onClick={() => handleDeleteMessage(m.uid, m.mailboxId)}
                    title="删除这封邮件"
                    className="mt-3 shrink-0 rounded px-2 py-1 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    删除
                  </button>
                </li>
              ))}
              {unifiedItems.length === 0 && unifiedLoaded && !unifiedLoading && (
                <li className="px-2 py-6 text-sm text-muted-foreground">这个时间范围内没有新邮件，可以换一个更长的时间范围试试。</li>
              )}
            </ul>
          </div>
          {detailPane}
        </div>
      ) : view === 'mailbox' && selectedMailbox ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setView('cards')}
              className="rounded-btn border border-border px-3 py-1.5 text-xs font-semibold"
            >
              ← 返回卡片墙
            </button>
            <span className="text-sm font-semibold">{selectedGroup?.label}</span>
            {selectedGroup?.mailboxes
              .slice()
              .sort((a, b) => mailboxOrder(a.mailboxType) - mailboxOrder(b.mailboxType))
              .map((m) => (
                <button
                  key={m.id}
                  onClick={() => openMailboxFromCard(m.id)}
                  className={`rounded-btn border px-3 py-1.5 text-xs ${
                    m.id === selectedMailboxId
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border'
                  }`}
                >
                  {mailboxTypeLabel(m.mailboxType)} · {m.email}
                </button>
              ))}
            {selectedGroup && (
              <button
                onClick={() => setEditGroupId(selectedGroup.id)}
                className="rounded-btn border border-border px-3 py-1.5 text-xs"
              >
                更新授权码 / 编辑分组
              </button>
            )}
            <button
              onClick={() => setUnifiedMode(true)}
              className="rounded-btn border border-border px-3 py-1.5 text-xs"
            >
              全部新邮件
            </button>
          </div>
          <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h2 className="text-base font-semibold">
              {selectedGroup?.label} · {mailboxTypeLabel(selectedMailbox.mailboxType)}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground break-words">{selectedMailbox.email}</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setQ(searchInput.trim());
                setPage(1);
              }}
              className="mt-3 flex gap-2"
            >
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="搜索发件人或主题"
                className="flex-1 rounded-btn border border-border px-3 py-2 text-sm bg-background"
              />
              <button className="rounded-btn bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
                搜索
              </button>
            </form>
            <p className="mt-2 text-xs text-muted-foreground">
              {isMsgLoading ? '加载邮件中...' : `共 ${total} 封，第 ${page} / ${totalPages || 1} 页`}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={messages.length > 0 && messages.every((m) => singleSelected.has(m.uid))}
                  onChange={(e) => {
                    if (e.target.checked) setSingleSelected(new Set(messages.map((m) => m.uid)));
                    else setSingleSelected(new Set());
                  }}
                />
                全选本页
              </label>
              <span className="text-xs text-muted-foreground">已选 {singleSelected.size} 封</span>
              <button
                onClick={handleBatchDeleteSingle}
                disabled={singleSelected.size === 0 || isBatchDeleting}
                className="rounded-btn border border-red-200 px-3 py-1.5 text-xs text-red-500 disabled:opacity-50"
              >
                {isBatchDeleting ? '删除中…' : `删除选中（${singleSelected.size}）`}
              </button>
            </div>
            <ul className="mt-3 divide-y divide-border">
              {messages.map((m) => (
                <li key={m.uid} className="flex items-start gap-1">
                  <input
                    type="checkbox"
                    aria-label="选中这封邮件"
                    checked={singleSelected.has(m.uid)}
                    onChange={(e) => {
                      setSingleSelected((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(m.uid);
                        else next.delete(m.uid);
                        return next;
                      });
                    }}
                    className="mt-4 shrink-0"
                  />
                  <button
                    onClick={() => openMessage(m.uid)}
                    className={`flex-1 min-w-0 text-left px-2 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900 rounded-btn ${
                      detail?.uid === m.uid ? 'bg-zinc-100 dark:bg-zinc-900' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {!m.seen && <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 shrink-0" />}
                      <span className={`text-sm truncate ${m.seen ? 'font-normal' : 'font-semibold'}`}>{m.subject}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-1">{m.from}</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      {m.date ? new Date(m.date).toLocaleString('zh-CN') : ''}
                    </span>
                  </button>
                  <button
                    onClick={() => handleDeleteMessage(m.uid)}
                    title="删除这封邮件"
                    className="mt-3 shrink-0 rounded px-2 py-1 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    删除
                  </button>
                </li>
              ))}
              {messages.length === 0 && !isMsgLoading && (
                <li className="px-2 py-6 text-sm text-muted-foreground">没有邮件，或搜索没有命中。</li>
              )}
            </ul>
            <div className="mt-3 flex items-center justify-between">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-btn border border-border px-3 py-1.5 text-xs disabled:opacity-50"
              >
                上一页
              </button>
              <span className="text-xs text-muted-foreground">
                {page} / {totalPages || 1}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-btn border border-border px-3 py-1.5 text-xs disabled:opacity-50"
              >
                下一页
              </button>
            </div>
          </div>

          {detailPane}
          </div>
        </>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          还没有添加任何邮箱分组。点上方“添加分组”单个添加，或用“批量导入”从表格粘贴整行一次加多个。
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          没有匹配“{groupSearch.trim()}”的分组，换个关键词试试。
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredGroups.map((g) => (
            <div key={g.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="min-w-0 truncate text-base font-bold" title={g.label}>
                  {g.label}
                </h2>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                    {groupProviderLabel(g.mailboxes)}
                  </span>
                  <button
                    onClick={() => setEditGroupId(g.id)}
                    className="rounded-btn border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    更新
                  </button>
                </div>
              </div>
              <div className="mt-3 space-y-1.5">
                {g.mailboxes
                  .slice()
                  .sort((a, b) => mailboxOrder(a.mailboxType) - mailboxOrder(b.mailboxType))
                  .map((m) => (
                    <button
                      key={m.id}
                      onClick={() => openMailboxFromCard(m.id)}
                      className={`flex w-full items-center gap-2 rounded-btn border px-3 py-2 text-left text-sm transition-colors ${
                        m.id === selectedMailboxId
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:bg-zinc-50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <span className="shrink-0 rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {mailboxTypeLabel(m.mailboxType)}
                      </span>
                      <span className="min-w-0 truncate">{m.email}</span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
